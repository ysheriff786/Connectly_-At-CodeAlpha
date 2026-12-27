from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from accounts.views import json_error, parse_json
from .models import Conversation, Message

MAX_MESSAGE_LENGTH = 2000


def _user_payload(user):
    profile = getattr(user, 'profile', None)
    return {
        'id': user.id,
        'username': user.username,
        'avatar_url': profile.avatar_url if profile else '/static/images/default-avatar.svg',
    }


def _message_payload(message, request_user):
    return {
        'id': message.id,
        'conversation_id': message.conversation_id,
        'sender': _user_payload(message.sender),
        'content': message.content,
        'created_at': message.created_at.isoformat(),
        'is_self': message.sender_id == request_user.id,
        'is_read': message.is_read,
        'read_at': message.read_at.isoformat() if message.read_at else None,
    }


def _conversations_for(user):
    return Conversation.objects.filter(Q(participant_a=user) | Q(participant_b=user))


def _unread_messages_for(user):
    return Message.objects.filter(
        conversation__in=_conversations_for(user), is_read=False
    ).exclude(sender=user)


def _serialize_conversation(conversation, request_user):
    other = conversation.other_participant(request_user)
    last = conversation.messages.order_by('-created_at', '-id').first()
    return {
        'id': conversation.id,
        'other_user': _user_payload(other),
        'last_message': _message_payload(last, request_user) if last else None,
        'unread_count': _unread_messages_for(request_user).filter(conversation=conversation).count(),
        'created_at': conversation.created_at.isoformat(),
        'updated_at': conversation.updated_at.isoformat(),
    }


def _conversation_for_member(request, conversation_id):
    conversation = Conversation.objects.select_related(
        'participant_a__profile', 'participant_b__profile'
    ).filter(pk=conversation_id).first()
    if not conversation:
        return None, json_error('Conversation not found.', status=404)
    if not conversation.includes(request.user):
        return None, json_error('You are not a participant in this conversation.', status=403)
    return conversation, None


def _total_unread(user):
    return _unread_messages_for(user).count()


def _conversation_queryset_for_user(user, search=''):
    qs = _conversations_for(user).select_related('participant_a__profile', 'participant_b__profile')
    search = (search or '').strip()
    if search:
        qs = qs.filter(
            (Q(participant_a=user) & Q(participant_b__username__icontains=search)) |
            (Q(participant_b=user) & Q(participant_a__username__icontains=search))
        )
    return qs.order_by('-updated_at', '-id')


@require_http_methods(['GET', 'POST'])
def api_conversations(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)

    if request.method == 'GET':
        search = (request.GET.get('q') or '').strip()
        rows = [_serialize_conversation(c, request.user) for c in _conversation_queryset_for_user(request.user, search)[:100]]
        return JsonResponse({
            'ok': True,
            'conversations': rows,
            'total_unread_count': _total_unread(request.user),
        })

    data = parse_json(request)
    if data is None or not isinstance(data, dict):
        return json_error('Invalid JSON body.')
    username = data.get('username')
    user_id = data.get('user_id')
    target = None
    if isinstance(username, str) and username.strip():
        target = User.objects.select_related('profile').filter(username__iexact=username.strip()).first()
    elif isinstance(user_id, int):
        target = User.objects.select_related('profile').filter(pk=user_id).first()
    else:
        return json_error('A username is required.')
    if not target:
        return json_error('User not found.', status=404)
    if target.id == request.user.id:
        return json_error('You cannot start a conversation with yourself.')

    first, second = sorted((request.user, target), key=lambda u: u.id)
    created = False
    try:
        with transaction.atomic():
            conversation, created = Conversation.objects.get_or_create(participant_a=first, participant_b=second)
    except IntegrityError:
        # Two simultaneous requests can race on the unique pair; return the winner.
        conversation = Conversation.objects.get(participant_a=first, participant_b=second)
    conversation = _conversations_for(request.user).select_related(
        'participant_a__profile', 'participant_b__profile'
    ).get(pk=conversation.pk)
    return JsonResponse({
        'ok': True,
        'created': created,
        'conversation': _serialize_conversation(conversation, request.user),
    })


@require_GET
def api_conversation_detail(request, conversation_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    conversation, error = _conversation_for_member(request, conversation_id)
    if error:
        return error
    return JsonResponse({'ok': True, 'conversation': _serialize_conversation(conversation, request.user)})


@require_GET
def api_conversation_search(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    query = (request.GET.get('q') or '').strip()
    conversations = []
    if query:
        qs = _conversation_queryset_for_user(request.user, query)
        conversations = [_serialize_conversation(c, request.user) for c in qs[:50]]
    return JsonResponse({
        'ok': True,
        'query': query,
        'conversations': conversations,
        'total_unread_count': _total_unread(request.user),
    })


@require_GET
def api_conversation_unread(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    rows = _unread_messages_for(request.user).values('conversation_id').annotate(count=Count('id'))
    counts = {str(row['conversation_id']): row['count'] for row in rows}
    return JsonResponse({
        'ok': True,
        'unread_count': sum(counts.values()),
        'conversations': counts,
    })


@require_GET
def api_message_users(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    query = (request.GET.get('q') or '').strip()
    qs = User.objects.select_related('profile').exclude(pk=request.user.id)
    if query:
        qs = qs.filter(Q(username__icontains=query) | Q(profile__bio__icontains=query))
    qs = qs.order_by('username')[:20]

    existing = {}
    for conversation in _conversations_for(request.user).select_related('participant_a', 'participant_b'):
        other = conversation.other_participant(request.user)
        if other:
            existing[other.id] = conversation.id

    users = []
    for user in qs:
        payload = _user_payload(user)
        profile = getattr(user, 'profile', None)
        payload['bio'] = profile.bio if profile else ''
        payload['conversation_id'] = existing.get(user.id)
        users.append(payload)
    return JsonResponse({'ok': True, 'query': query, 'users': users})


@require_http_methods(['GET', 'POST'])
def api_conversation_messages(request, conversation_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    conversation, error = _conversation_for_member(request, conversation_id)
    if error:
        return error

    if request.method == 'GET':
        qs = conversation.messages.select_related('sender', 'sender__profile').order_by('created_at', 'id')
        after = (request.GET.get('after') or '').strip()
        if after.isdigit():
            qs = qs.filter(pk__gt=int(after))
        rows = list(qs[:500])
        return JsonResponse({
            'ok': True,
            'conversation_id': conversation.id,
            'messages': [_message_payload(m, request.user) for m in rows],
        })

    data = parse_json(request)
    if data is None or not isinstance(data, dict):
        return json_error('Invalid JSON body.')
    content = data.get('content')
    if not isinstance(content, str):
        return json_error('Message content must be text.')
    content = content.strip()
    if not content:
        return json_error('Message cannot be empty.')
    if len(content) > MAX_MESSAGE_LENGTH:
        return json_error(f'Message must be {MAX_MESSAGE_LENGTH} characters or fewer.')

    with transaction.atomic():
        message = Message.objects.create(conversation=conversation, sender=request.user, content=content)
        # Ordering conversations by latest activity is based on updated_at.
        Conversation.objects.filter(pk=conversation.pk).update(updated_at=message.created_at)
    message = conversation.messages.select_related('sender', 'sender__profile').get(pk=message.pk)
    return JsonResponse({'ok': True, 'message': _message_payload(message, request.user)}, status=201)


@require_POST
def api_conversation_read(request, conversation_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    conversation, error = _conversation_for_member(request, conversation_id)
    if error:
        return error
    now = timezone.now()
    marked = conversation.messages.filter(is_read=False).exclude(sender=request.user).update(
        is_read=True, read_at=now
    )
    return JsonResponse({
        'ok': True,
        'conversation_id': conversation.id,
        'marked_read': marked,
        'unread_count': _total_unread(request.user),
    })
