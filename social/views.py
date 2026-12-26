from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Count, Exists, OuterRef
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_GET, require_POST
from .models import Follow
from accounts.views import json_error


@require_POST
def api_follow_toggle(request, username):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    target = get_object_or_404(User, username__iexact=username)
    if target.id == request.user.id:
        return json_error('You cannot follow yourself.', status=400)

    from posts.models import Notification
    with transaction.atomic():
        rel = Follow.objects.filter(follower=request.user, following=target).first()
        if rel:
            rel.delete()
            following = False
            Notification.objects.filter(
                recipient=target, actor=request.user, notification_type='follow'
            ).delete()
        else:
            Follow.objects.get_or_create(follower=request.user, following=target)
            following = True
            Notification.objects.create(recipient=target, actor=request.user, notification_type='follow')

    return JsonResponse({
        'ok': True,
        'following': following,
        'followers_count': Follow.objects.filter(following=target).count(),
        'following_count': Follow.objects.filter(follower=target).count(),
    })


@require_GET
def follow_user_list(request, username, kind):
    """Return followers or following for a profile; kind is 'followers' or 'following'."""
    target = get_object_or_404(User, username__iexact=username)
    if kind == 'followers':
        qs = User.objects.filter(following_relations__following=target)
    else:
        qs = User.objects.filter(follower_relations__follower=target)
    qs = qs.select_related('profile').annotate(
        posts_count=Count('posts', distinct=True),
        followers_count=Count('follower_relations', distinct=True),
        following_count=Count('following_relations', distinct=True),
    ).order_by('username')
    if request.user.is_authenticated:
        qs = qs.annotate(
            is_following=Exists(Follow.objects.filter(follower=request.user, following=OuterRef('pk')))
        )
    users = []
    for u in qs[:100]:
        users.append({
            'id': u.id,
            'username': u.username,
            'bio': u.profile.bio if hasattr(u, 'profile') else '',
            'avatar_url': u.profile.avatar_url if hasattr(u, 'profile') else '/static/images/default-avatar.svg',
            'posts_count': u.posts_count,
            'followers_count': u.followers_count,
            'following_count': u.following_count,
            'is_self': request.user.is_authenticated and request.user.id == u.id,
            'is_following': bool(getattr(u, 'is_following', False)) if request.user.is_authenticated else False,
        })
    return JsonResponse({'ok': True, 'kind': kind, 'username': target.username, 'users': users})
