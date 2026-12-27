import os

from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from accounts.views import (
    ALLOWED_IMAGE_EXTS,
    ALLOWED_IMAGE_TYPES,
    _validate_uploaded_image,
    json_error,
)
from posts.views import (
    ALLOWED_VIDEO_EXTS,
    ALLOWED_VIDEO_TYPES,
    _clean_upload_name,
    _validate_uploaded_video,
)
from .models import Story, StoryView

MAX_CAPTION_LENGTH = 220


def _active_stories():
    return Story.objects.filter(expires_at__gt=timezone.now())


def _user_payload(user):
    profile = getattr(user, 'profile', None)
    return {
        'id': user.id,
        'username': user.username,
        'avatar_url': profile.avatar_url if profile else '/static/images/default-avatar.svg',
    }


def _serialize_story(story, request_user, viewers_count=None, is_viewed=None):
    if viewers_count is None:
        viewers_count = getattr(story, 'viewers_count', None)
    if viewers_count is None:
        viewers_count = story.views.count()
    if is_viewed is None:
        is_viewed = bool(getattr(story, 'is_viewed_annotated', False))
    return {
        'id': story.id,
        'author': _user_payload(story.author),
        'media_url': story.media.url if story.media else '',
        'media_type': story.media_type,
        'caption': story.caption,
        'created_at': story.created_at.isoformat(),
        'expires_at': story.expires_at.isoformat(),
        'viewers_count': viewers_count,
        'is_viewed': bool(is_viewed),
        'is_owner': bool(request_user and request_user.is_authenticated and request_user.id == story.author_id),
    }


@require_GET
def api_stories(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    qs = _active_stories().select_related('author', 'author__profile').annotate(
        viewers_count=Count('views', distinct=True),
        is_viewed_annotated=Exists(StoryView.objects.filter(story=OuterRef('pk'), viewer=request.user)),
    ).order_by('author__username', 'created_at', 'id')
    return JsonResponse({'ok': True, 'stories': [_serialize_story(s, request.user) for s in qs[:200]]})


@require_POST
def api_story_create(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)

    media = request.FILES.get('media')
    if not media:
        return json_error('A photo or video is required for your story.')

    caption = (request.POST.get('caption') or '').strip()
    if len(caption) > MAX_CAPTION_LENGTH:
        return json_error(f'Caption must be {MAX_CAPTION_LENGTH} characters or fewer.')

    content_type = (getattr(media, 'content_type', '') or '').lower()
    ext = os.path.splitext((media.name or '').lower())[1]
    if content_type in ALLOWED_VIDEO_TYPES or ext in ALLOWED_VIDEO_EXTS:
        media_type = Story.MEDIA_VIDEO
        error = _validate_uploaded_video(media)
    elif content_type in ALLOWED_IMAGE_TYPES or ext in ALLOWED_IMAGE_EXTS:
        media_type = Story.MEDIA_IMAGE
        error = _validate_uploaded_image(media, 'Story image')
    else:
        return json_error('Story media must be a JPG, PNG, GIF, WEBP, MP4, WEBM, MOV, or M4V file.')
    if error:
        return json_error(error)

    _clean_upload_name(media)
    story = Story(author=request.user, media_type=media_type, caption=caption)
    try:
        with transaction.atomic():
            story.media = media
            story.save()
    except Exception:
        # Do not leave an orphaned upload behind when the DB write fails.
        if story.media and story.media.name:
            try:
                story.media.delete(save=False)
            except Exception:
                pass
        raise
    return JsonResponse({'ok': True, 'story': _serialize_story(story, request.user, viewers_count=0, is_viewed=False)}, status=201)


@require_http_methods(['GET', 'DELETE'])
def api_story_detail(request, story_id):
    if request.method == 'DELETE':
        return api_story_delete(request, story_id)
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    story = _active_stories().select_related('author', 'author__profile').annotate(
        viewers_count=Count('views', distinct=True),
    ).filter(pk=story_id).first()
    if not story:
        return json_error('Story not found or expired.', status=404)
    is_viewed = StoryView.objects.filter(story=story, viewer=request.user).exists()
    return JsonResponse({'ok': True, 'story': _serialize_story(story, request.user, is_viewed=is_viewed)})


@require_POST
def api_story_view(request, story_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    story = _active_stories().filter(pk=story_id).first()
    if not story:
        return json_error('Story not found or expired.', status=404)
    try:
        StoryView.objects.get_or_create(story=story, viewer=request.user)
    except IntegrityError:
        # Two concurrent view requests can race on the unique (story, viewer) constraint.
        pass
    return JsonResponse({
        'ok': True,
        'viewed': True,
        'story_id': story.id,
        'viewers_count': story.views.count(),
    })


@require_GET
def api_story_viewers(request, story_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    story = _active_stories().select_related('author').filter(pk=story_id).first()
    if not story:
        return json_error('Story not found or expired.', status=404)
    if story.author_id != request.user.id:
        return json_error('Only the story owner can see viewers.', status=403)
    rows = StoryView.objects.filter(story=story).select_related('viewer', 'viewer__profile').order_by('-viewed_at', '-id')
    viewers = [{
        **_user_payload(row.viewer),
        'viewed_at': row.viewed_at.isoformat(),
    } for row in rows[:100]]
    return JsonResponse({'ok': True, 'story_id': story.id, 'viewers_count': rows.count(), 'viewers': viewers})


@require_http_methods(['DELETE'])
def api_story_delete(request, story_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    story = Story.objects.select_related('author').filter(pk=story_id).first()
    if not story:
        return json_error('Story not found.', status=404)
    if story.author_id != request.user.id:
        return json_error('You can only delete your own stories.', status=403)
    with transaction.atomic():
        story.delete()
    # Delete the file only after the DB delete commits.
    if story.media and story.media.name:
        try:
            story.media.delete(save=False)
        except Exception:
            pass
    return JsonResponse({'ok': True})
