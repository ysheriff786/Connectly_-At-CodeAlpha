from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.conf import settings
from django.views.decorators.http import require_GET, require_POST, require_http_methods
from .models import Post, Comment, Like, Bookmark, Notification, Report
from accounts.views import json_error, parse_json, _validate_uploaded_image
from social.models import Follow
import json
import os
import re

ALLOWED_VIDEO_TYPES = {'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'}
ALLOWED_VIDEO_EXTS = {'.mp4', '.webm', '.mov', '.m4v'}
MAX_VIDEO_SIZE = getattr(settings, 'MAX_VIDEO_UPLOAD_BYTES', 25 * 1024 * 1024)
ALLOWED_FRAME_STYLES = {'none', 'soft', 'outline', 'film'}
MOV_ATOMS = {b'ftyp', b'wide', b'mdat', b'free', b'moov', b'pnot', b'skip'}


def _sniff_video(file_obj, ext):
    """Confirm the magic bytes match the claimed container."""
    try:
        pos = file_obj.tell()
        file_obj.seek(0)
        head = file_obj.read(16)
        file_obj.seek(pos)
    except Exception:
        return False
    if len(head) < 12:
        return False
    if ext == '.webm':
        return head[:4] == b'\x1a\x45\xdf\xa3'
    if head[4:8] == b'ftyp':
        return True
    if ext == '.mov' and head[4:8] in MOV_ATOMS:
        return True
    return False


def _validate_uploaded_video(file_obj):
    if not file_obj:
        return None
    ext = os.path.splitext((file_obj.name or '').lower())[1]
    content_type = (getattr(file_obj, 'content_type', '') or '').lower()
    if content_type not in ALLOWED_VIDEO_TYPES or ext not in ALLOWED_VIDEO_EXTS:
        return 'Video must be an MP4, WEBM, or MOV file.'
    if file_obj.size > MAX_VIDEO_SIZE:
        return f'Video must be {getattr(settings, "MAX_VIDEO_UPLOAD_MB", 25)}MB or smaller.'
    if not _sniff_video(file_obj, ext):
        return 'Video file does not look like a valid MP4, WEBM, or MOV.'
    return None


def _clean_upload_name(file_obj):
    """Strip path components and unusual characters before storage names the file."""
    base = os.path.basename(file_obj.name or 'upload')
    stem, ext = os.path.splitext(base)
    stem = re.sub(r'[^A-Za-z0-9_-]+', '_', stem).strip('_')[:60] or 'upload'
    file_obj.name = f'{stem}{ext.lower()}'


def _clean_frame_style(value):
    value = (value or 'none').strip().lower()
    return value if value in ALLOWED_FRAME_STYLES else 'none'


def serialize_post(post, request_user=None):
    user = post.user
    profile = getattr(user, 'profile', None)
    image_url = post.image.url if post.image else None
    video_url = post.video.url if getattr(post, 'video', None) else None
    media_type = getattr(post, 'media_type', None) or ('video' if video_url else ('image' if image_url else 'none'))
    return {
        'id': post.id,
        'user': {
            'username': user.username,
            'avatar_url': profile.avatar_url if profile else '/static/images/default-avatar.svg',
        },
        'content': post.content,
        'image_url': image_url,
        'video_url': video_url,
        'media_type': media_type,
        'frame_style': getattr(post, 'frame_style', 'none') or 'none',
        'created_at': post.created_at.isoformat(),
        'updated_at': post.updated_at.isoformat(),
        'likes_count': getattr(post, 'likes_count', 0),
        'comments_count': getattr(post, 'comments_count', 0),
        'is_liked': bool(getattr(post, 'is_liked', False)),
        'is_bookmarked': bool(getattr(post, 'is_bookmarked', False)),
        'is_owner': bool(request_user and request_user.is_authenticated and request_user.id == post.user_id),
    }


def serialize_comment(comment, request_user=None):
    profile = getattr(comment.user, 'profile', None)
    return {
        'id': comment.id,
        'post_id': comment.post_id,
        'user': {
            'username': comment.user.username,
            'avatar_url': profile.avatar_url if profile else '/static/images/default-avatar.svg',
        },
        'content': comment.content,
        'created_at': comment.created_at.isoformat(),
        'is_owner': bool(request_user and request_user.is_authenticated and request_user.id == comment.user_id),
    }


def annotated_posts(request):
    qs = Post.objects.select_related('user', 'user__profile').annotate(
        likes_count=Count('likes', distinct=True),
        comments_count=Count('comments', distinct=True),
    )
    if request.user.is_authenticated:
        qs = qs.annotate(
            is_liked=Exists(Like.objects.filter(post=OuterRef('pk'), user=request.user)),
            is_bookmarked=Exists(Bookmark.objects.filter(post=OuterRef('pk'), user=request.user)),
            author_is_following=Exists(Follow.objects.filter(follower=request.user, following=OuterRef('user_id'))),
        )
    else:
        qs = qs.annotate(
            is_liked=Exists(Like.objects.none()),
            is_bookmarked=Exists(Bookmark.objects.none()),
            author_is_following=Exists(Follow.objects.none()),
        )
    return qs


def _parse_page(request):
    try:
        page = max(int(request.GET.get('page', 1) or 1), 1)
    except (TypeError, ValueError):
        page = 1
    try:
        limit = min(max(int(request.GET.get('limit', 10) or 10), 1), 20)
    except (TypeError, ValueError):
        limit = 10
    return page, limit


def _paginated_posts_response(qs, request):
    """Slice-based pagination: page past the end returns an empty list, never repeats."""
    page, limit = _parse_page(request)
    start = (page - 1) * limit
    items = list(qs[start:start + limit + 1])
    has_next = len(items) > limit
    return JsonResponse({
        'ok': True,
        'posts': [serialize_post(p, request.user) for p in items[:limit]],
        'page': page,
        'has_next': has_next,
    })


@require_GET
def api_posts(request):
    filter_name = (request.GET.get('filter') or 'latest').strip().lower()
    if filter_name not in {'latest', 'following', 'popular'}:
        filter_name = 'latest'
    qs = annotated_posts(request)
    if filter_name == 'following':
        if not request.user.is_authenticated:
            return JsonResponse({'ok': True, 'posts': [], 'page': 1, 'has_next': False, 'filter': filter_name})
        # Posts from people the current user follows (own posts are excluded).
        qs = qs.filter(author_is_following=True).order_by('-created_at', '-id')
    elif filter_name == 'popular':
        qs = qs.order_by('-likes_count', '-comments_count', '-created_at', '-id')
    else:
        qs = qs.order_by('-created_at', '-id')
    response = _paginated_posts_response(qs, request)
    return response


@require_POST
def api_post_create(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    content = (request.POST.get('content') or '').strip()
    image = request.FILES.get('image')
    video = request.FILES.get('video')
    frame_style = _clean_frame_style(request.POST.get('frame_style'))
    if image and video:
        return json_error('Choose either an image or a video (not both).', status=400)
    if not content and not image and not video:
        return json_error('Post must include text, an image, or a video.', status=400)
    if len(content) > 2200:
        return json_error('Post content is too long (max 2200 characters).', status=400)
    if image:
        err = _validate_uploaded_image(image, 'Image')
        if err:
            return json_error(err, status=400)
        _clean_upload_name(image)
    if video:
        err = _validate_uploaded_video(video)
        if err:
            return json_error(err, status=400)
        _clean_upload_name(video)
    post = Post.objects.create(user=request.user, content=content, image=image, video=video, frame_style=frame_style)
    post = annotated_posts(request).get(pk=post.pk)
    return JsonResponse({'ok': True, 'post': serialize_post(post, request.user)}, status=201)


@require_GET
def api_post_detail(request, post_id):
    post = get_object_or_404(annotated_posts(request), pk=post_id)
    comments = Comment.objects.filter(post=post).select_related('user', 'user__profile').order_by('created_at', 'id')
    return JsonResponse({
        'ok': True,
        'post': serialize_post(post, request.user),
        'comments': [serialize_comment(c, request.user) for c in comments[:100]],
    })


@require_http_methods(['PUT', 'POST'])
def api_post_update(request, post_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    post = get_object_or_404(Post, pk=post_id)
    if post.user_id != request.user.id:
        return json_error('You can only edit your own posts.', status=403)

    if request.content_type and 'multipart/form-data' in request.content_type:
        content = (request.POST.get('content') or '').strip()
        remove_image = (request.POST.get('remove_image') or '') == '1'
        remove_video = (request.POST.get('remove_video') or '') == '1'
        image = request.FILES.get('image')
        video = request.FILES.get('video')
        frame_style = _clean_frame_style(request.POST.get('frame_style') or post.frame_style)
    else:
        data = parse_json(request)
        if data is None:
            return json_error('Invalid JSON body.')
        content = (data.get('content') or '').strip()
        remove_image = bool(data.get('remove_image'))
        remove_video = bool(data.get('remove_video'))
        image = None
        video = None
        frame_style = _clean_frame_style(data.get('frame_style') or post.frame_style)

    if image and video:
        return json_error('Choose either an image or a video (not both).', status=400)

    has_image = bool(post.image) and not remove_image
    has_video = bool(post.video) and not remove_video
    if image:
        has_image = True; has_video = False
    if video:
        has_video = True; has_image = False
    if not content and not has_image and not has_video:
        return json_error('Post must include text, an image, or a video.', status=400)
    if len(content) > 2200:
        return json_error('Post content is too long (max 2200 characters).', status=400)

    if image:
        err = _validate_uploaded_image(image, 'Image')
        if err:
            return json_error(err, status=400)
        _clean_upload_name(image)
    if video:
        err = _validate_uploaded_video(video)
        if err:
            return json_error(err, status=400)
        _clean_upload_name(video)

    old_image = post.image
    old_video = post.video
    with transaction.atomic():
        if image:
            post.image = image
            post.video = None
        if video:
            post.video = video
            post.image = None
        if remove_image and not image and not video:
            post.image = None
        if remove_video and not video and not image:
            post.video = None
        post.frame_style = frame_style
        post.content = content
        post.save()
    # cleanup replaced/removed files only after the DB row points at the new file
    if old_image and old_image.name != (post.image.name if post.image else None):
        old_image.delete(save=False)
    if old_video and old_video.name != (post.video.name if post.video else None):
        old_video.delete(save=False)
    post = annotated_posts(request).get(pk=post.pk)
    return JsonResponse({'ok': True, 'post': serialize_post(post, request.user)})


@require_http_methods(['DELETE', 'POST'])
def api_post_delete(request, post_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    post = get_object_or_404(Post, pk=post_id)
    if post.user_id != request.user.id:
        return json_error('You can only delete your own posts.', status=403)
    image = post.image
    video = post.video
    with transaction.atomic():
        post.delete()
    # Files are deleted only after the DB delete succeeds, so rows never point at missing files.
    if image and image.name:
        image.delete(save=False)
    if video and video.name:
        video.delete(save=False)
    return JsonResponse({'ok': True})


@require_POST
def api_post_like(request, post_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    post = get_object_or_404(Post.objects.select_related('user'), pk=post_id)
    with transaction.atomic():
        like, created = Like.objects.get_or_create(user=request.user, post=post)
        if not created:
            like.delete()
            liked = False
            Notification.objects.filter(
                recipient=post.user, actor=request.user, post=post, notification_type='like'
            ).delete()
        else:
            liked = True
            if post.user_id != request.user.id:
                Notification.objects.create(
                    recipient=post.user, actor=request.user, post=post, notification_type='like'
                )
    likes_count = Like.objects.filter(post=post).count()
    return JsonResponse({'ok': True, 'liked': liked, 'likes_count': likes_count})


@require_POST
def api_post_bookmark(request, post_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    post = get_object_or_404(Post, pk=post_id)
    with transaction.atomic():
        bookmark, created = Bookmark.objects.get_or_create(user=request.user, post=post)
        if not created:
            bookmark.delete()
            bookmarked = False
        else:
            bookmarked = True
    return JsonResponse({'ok': True, 'bookmarked': bookmarked, 'post_id': post.id})


@require_GET
def api_bookmarks(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    qs = annotated_posts(request).filter(bookmarks__user=request.user).order_by('-bookmarks__created_at')
    return _paginated_posts_response(qs, request)


@require_GET
def api_comments(request, post_id):
    post = get_object_or_404(Post, pk=post_id)
    comments = Comment.objects.filter(post=post).select_related('user', 'user__profile').order_by('created_at', 'id')
    return JsonResponse({'ok': True, 'comments': [serialize_comment(c, request.user) for c in comments[:200]]})


@require_POST
def api_comment_create(request, post_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    post = get_object_or_404(Post.objects.select_related('user'), pk=post_id)
    data = parse_json(request)
    if data is None:
        return json_error('Invalid JSON body.')
    content = (data.get('content') or '').strip()
    if not content:
        return json_error('Comment cannot be empty.', status=400)
    if len(content) > 500:
        return json_error('Comment is too long (max 500 characters).', status=400)
    with transaction.atomic():
        comment = Comment.objects.create(user=request.user, post=post, content=content)
        if post.user_id != request.user.id:
            Notification.objects.create(
                recipient=post.user, actor=request.user, post=post, comment=comment, notification_type='comment'
            )
    comment = Comment.objects.select_related('user', 'user__profile').get(pk=comment.pk)
    return JsonResponse({
        'ok': True,
        'comment': serialize_comment(comment, request.user),
        'comments_count': Comment.objects.filter(post=post).count(),
    }, status=201)


@require_http_methods(['DELETE', 'POST'])
def api_comment_delete(request, comment_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    comment = get_object_or_404(Comment.objects.select_related('post'), pk=comment_id)
    if comment.user_id != request.user.id:
        return json_error('You can only delete your own comments.', status=403)
    post_id = comment.post_id
    comment.delete()
    return JsonResponse({'ok': True, 'post_id': post_id, 'comments_count': Comment.objects.filter(post_id=post_id).count()})


# ---------- Notifications ----------

def serialize_notification(notification):
    actor = notification.actor
    profile = getattr(actor, 'profile', None)
    post = notification.post
    thumb = None
    if post:
        if post.image:
            thumb = post.image.url
        elif post.video:
            thumb = post.video.url
    return {
        'id': notification.id,
        'type': notification.notification_type,
        'actor': {
            'username': actor.username,
            'avatar_url': profile.avatar_url if profile else '/static/images/default-avatar.svg',
        },
        'post_id': notification.post_id,
        'comment_id': notification.comment_id,
        'comment_preview': (notification.comment.content[:90] if notification.comment_id and notification.comment else ''),
        'post_thumb': thumb,
        'is_read': notification.is_read,
        'created_at': notification.created_at.isoformat(),
    }


@require_GET
def api_notifications(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    qs = Notification.objects.filter(recipient=request.user).select_related(
        'actor', 'actor__profile', 'post', 'comment'
    )
    unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
    return JsonResponse({
        'ok': True,
        'notifications': [serialize_notification(n) for n in qs[:50]],
        'unread_count': unread_count,
    })


@require_GET
def api_notifications_unread_count(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    count = Notification.objects.filter(recipient=request.user, is_read=False).count()
    return JsonResponse({'ok': True, 'unread_count': count})


@require_POST
def api_notification_read(request, notification_id):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    notification = get_object_or_404(Notification, pk=notification_id, recipient=request.user)
    if not notification.is_read:
        notification.is_read = True
        notification.save(update_fields=['is_read'])
    unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
    return JsonResponse({'ok': True, 'unread_count': unread_count})


@require_POST
def api_notifications_read_all(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    updated = Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True)
    return JsonResponse({'ok': True, 'updated': updated, 'unread_count': 0})


# ---------- Reports ----------

@require_POST
def api_report_create(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    data = parse_json(request)
    if data is None:
        return json_error('Invalid JSON body.')
    target_type = (data.get('target_type') or '').strip().lower()
    reason = (data.get('reason') or '').strip().lower()
    description = (data.get('description') or '').strip()
    if reason not in dict(Report.REASON_CHOICES):
        return json_error('Choose a valid reason for the report.', status=400)
    if len(description) > 500:
        return json_error('Report details are too long (max 500 characters).', status=400)

    post = comment = reported_user = None
    target_id = data.get('target_id')
    if target_type == 'post':
        try:
            post = Post.objects.select_related('user').get(pk=int(target_id))
        except (TypeError, ValueError, Post.DoesNotExist):
            return json_error('Post not found.', status=404)
        reported_user = post.user
    elif target_type == 'comment':
        try:
            comment = Comment.objects.select_related('user').get(pk=int(target_id))
        except (TypeError, ValueError, Comment.DoesNotExist):
            return json_error('Comment not found.', status=404)
        reported_user = comment.user
    elif target_type == 'user':
        if not isinstance(target_id, str) or not target_id.strip():
            return json_error('User not found.', status=404)
        reported_user = User.objects.filter(username__iexact=target_id.strip()).first()
        if not reported_user:
            return json_error('User not found.', status=404)
    else:
        return json_error('Invalid report target.', status=400)

    report = Report.objects.create(
        reporter=request.user,
        post=post,
        comment=comment,
        reported_user=reported_user,
        reason=reason,
        description=description,
    )
    # Reports are private moderation data: never expose them through public APIs.
    return JsonResponse({'ok': True, 'report_id': report.id, 'message': 'Thanks. Your report was sent for review.'}, status=201)


# ---------- Search ----------

@require_GET
def api_search(request):
    query = (request.GET.get('q') or '').strip()[:100]
    if not query:
        return JsonResponse({'ok': True, 'q': '', 'users': [], 'posts': []})

    users_qs = User.objects.select_related('profile').filter(
        Q(username__icontains=query) | Q(profile__bio__icontains=query)
    ).annotate(
        posts_count=Count('posts', distinct=True),
        followers_count=Count('follower_relations', distinct=True),
        following_count=Count('following_relations', distinct=True),
    ).order_by('username')
    if request.user.is_authenticated:
        users_qs = users_qs.annotate(
            is_following=Exists(Follow.objects.filter(follower=request.user, following=OuterRef('pk')))
        )
    users = []
    for u in users_qs[:8]:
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

    posts_qs = annotated_posts(request).filter(content__icontains=query).order_by('-created_at', '-id')[:12]
    return JsonResponse({
        'ok': True,
        'q': query,
        'users': users,
        'posts': [serialize_post(p, request.user) for p in posts_qs],
    })
