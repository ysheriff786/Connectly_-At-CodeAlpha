from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.admin.views.decorators import staff_member_required
from django.db.models import Count, Q, Exists, OuterRef
from django.http import JsonResponse
from django.shortcuts import render, get_object_or_404, redirect
from django.views.decorators.http import require_http_methods, require_GET, require_POST
from django.views.decorators.csrf import ensure_csrf_cookie
from django.contrib import messages
from django.utils import timezone
from .models import Profile
from posts.models import Post, Like, Comment, Bookmark, Notification, Report
from social.models import Follow
import json


def json_error(message, status=400, **extra):
    return JsonResponse({'ok': False, 'error': message, **extra}, status=status)


def parse_json(request):
    try:
        return json.loads(request.body.decode('utf-8') or '{}')
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def user_payload(user, request_user=None):
    profile = getattr(user, 'profile', None)
    avatar = profile.avatar_url if profile else '/static/images/default-avatar.svg'
    data = {
        'id': user.id,
        'username': user.username,
        'bio': profile.bio if profile else '',
        'avatar_url': avatar,
        'posts_count': getattr(user, 'posts_count', None),
        'followers_count': getattr(user, 'followers_count', None),
        'following_count': getattr(user, 'following_count', None),
    }
    if request_user and request_user.is_authenticated:
        data['is_self'] = request_user.id == user.id
        if request_user.id != user.id:
            data['is_following'] = Follow.objects.filter(follower=request_user, following=user).exists()
        else:
            data['is_following'] = False
    else:
        data['is_self'] = False
        data['is_following'] = False
    if data['posts_count'] is None:
        data['posts_count'] = user.posts.count()
    if data['followers_count'] is None:
        data['followers_count'] = user.follower_relations.count()
    if data['following_count'] is None:
        data['following_count'] = user.following_relations.count()
    return data


# ---------- Pages ----------

@ensure_csrf_cookie
def home_page(request):
    if request.user.is_authenticated:
        return redirect('feed')
    return render(request, 'index.html')


@ensure_csrf_cookie
def feed_page(request):
    return render(request, 'feed.html')


@ensure_csrf_cookie
def login_page(request):
    if request.user.is_authenticated:
        return redirect('feed')
    return render(request, 'login.html')


@ensure_csrf_cookie
def register_page(request):
    if request.user.is_authenticated:
        return redirect('feed')
    return render(request, 'register.html')


@ensure_csrf_cookie
def discover_page(request):
    return render(request, 'discover.html')


@ensure_csrf_cookie
def profile_page(request, username):
    return render(request, 'profile.html', {'profile_username': username})


@ensure_csrf_cookie
def post_detail_page(request, post_id):
    return render(request, 'post_detail.html', {'post_id': post_id})


@ensure_csrf_cookie
def saved_page(request):
    return render(request, 'saved.html')


@ensure_csrf_cookie
def notifications_page(request):
    return render(request, 'notifications.html')


@ensure_csrf_cookie
def settings_page(request):
    return render(request, 'settings.html')


@ensure_csrf_cookie
def reels_page(request):
    return render(request, 'reels.html')


@ensure_csrf_cookie
def messages_page(request):
    return render(request, 'messages.html')


# ---------- Auth API ----------

@require_POST
def api_register(request):
    data = parse_json(request)
    if data is None:
        return json_error('Invalid JSON body.')
    username = (data.get('username') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    confirm = data.get('confirm_password') or ''

    errors = {}
    if not username or len(username) < 3 or len(username) > 30:
        errors['username'] = 'Username must be 3-30 characters.'
    elif not username.replace('_', '').replace('.', '').isalnum():
        errors['username'] = 'Use letters, numbers, dots, or underscores.'
    elif User.objects.filter(username__iexact=username).exists():
        errors['username'] = 'This username is already taken.'
    if not email or '@' not in email or '.' not in email.split('@')[-1]:
        errors['email'] = 'Enter a valid email address.'
    elif User.objects.filter(email__iexact=email).exists():
        errors['email'] = 'An account with this email already exists.'
    if len(password) < 8:
        errors['password'] = 'Password must be at least 8 characters.'
    if password != confirm:
        errors['confirm_password'] = 'Passwords do not match.'
    if errors:
        return JsonResponse({'ok': False, 'errors': errors}, status=400)

    user = User.objects.create_user(username=username, email=email, password=password)
    login(request, user)
    return JsonResponse({'ok': True, 'user': user_payload(user, user)}, status=201)


@require_POST
def api_login(request):
    data = parse_json(request)
    if data is None:
        return json_error('Invalid JSON body.')
    identifier = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not identifier or not password:
        return json_error('Username/email and password are required.', status=400)

    username = identifier
    if '@' in identifier:
        match = User.objects.filter(email__iexact=identifier).first()
        if match:
            username = match.username
    user = authenticate(request, username=username, password=password)
    if user is None:
        match = User.objects.filter(username__iexact=identifier).first()
        if match and match.check_password(password):
            user = match
            if not hasattr(user, 'backend'):
                user.backend = 'django.contrib.auth.backends.ModelBackend'
    if user is None:
        return json_error('Invalid credentials.', status=401)
    login(request, user)
    return JsonResponse({'ok': True, 'user': user_payload(user, user)})


@require_POST
def api_logout(request):
    if request.user.is_authenticated:
        logout(request)
    return JsonResponse({'ok': True})


@require_GET
def api_me(request):
    if not request.user.is_authenticated:
        return JsonResponse({'ok': True, 'authenticated': False, 'user': None})
    return JsonResponse({'ok': True, 'authenticated': True, 'user': user_payload(request.user, request.user)})


# ---------- Profiles / Discover ----------

@require_GET
def api_profile(request, username):
    qs = User.objects.select_related('profile').annotate(
        posts_count=Count('posts', distinct=True),
        followers_count=Count('follower_relations', distinct=True),
        following_count=Count('following_relations', distinct=True),
    )
    user = get_object_or_404(qs, username__iexact=username)

    posts_qs = Post.objects.filter(user=user).annotate(
        likes_count=Count('likes', distinct=True),
        comments_count=Count('comments', distinct=True),
    ).order_by('-created_at', '-id')
    if request.user.is_authenticated:
        posts_qs = posts_qs.annotate(is_liked=Exists(Like.objects.filter(post=OuterRef('pk'), user=request.user)))
    else:
        posts_qs = posts_qs.annotate(is_liked=Exists(Like.objects.none()))

    posts = []
    for p in posts_qs[:30]:
        posts.append({
            'id': p.id,
            'image_url': p.image.url if p.image else None,
            'video_url': p.video.url if getattr(p, 'video', None) else None,
            'media_type': getattr(p, 'media_type', None) or ('video' if getattr(p, 'video', None) else ('image' if p.image else 'none')),
            'frame_style': getattr(p, 'frame_style', 'none') or 'none',
            'likes_count': p.likes_count,
            'comments_count': p.comments_count,
            'content_preview': (p.content[:80] + '...') if len(p.content) > 80 else p.content,
        })

    data = user_payload(user, request.user)
    data['posts_count'] = user.posts_count
    data['followers_count'] = user.followers_count
    data['following_count'] = user.following_count
    data['posts'] = posts
    return JsonResponse({'ok': True, 'profile': data})


@require_GET
def api_user_followers(request, username):
    from social.views import follow_user_list
    return follow_user_list(request, username, 'followers')


@require_GET
def api_user_following(request, username):
    from social.views import follow_user_list
    return follow_user_list(request, username, 'following')


ALLOWED_IMAGE_TYPES = {'image/jpeg', 'image/png', 'image/gif', 'image/webp'}
ALLOWED_IMAGE_EXTS = {'.jpg', '.jpeg', '.png', '.gif', '.webp'}
from django.conf import settings as _settings
MAX_AVATAR_SIZE = getattr(_settings, 'MAX_IMAGE_UPLOAD_BYTES', 5 * 1024 * 1024)


def _validate_uploaded_image(file_obj, field_name='Image'):
    import os
    from PIL import Image, UnidentifiedImageError

    if not file_obj:
        return None
    ext = os.path.splitext((file_obj.name or '').lower())[1]
    content_type = (getattr(file_obj, 'content_type', '') or '').lower()
    if content_type not in ALLOWED_IMAGE_TYPES or ext not in ALLOWED_IMAGE_EXTS:
        return f'{field_name} must be a JPG, PNG, GIF, or WEBP image.'
    if file_obj.size > MAX_AVATAR_SIZE:
        return f"{field_name} must be {getattr(_settings, 'MAX_IMAGE_UPLOAD_MB', 5)}MB or smaller."
    pos = file_obj.tell() if hasattr(file_obj, 'tell') else 0
    try:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
        img = Image.open(file_obj)
        img.verify()
    except (UnidentifiedImageError, OSError):
        return f'{field_name} file is not a valid image.'
    finally:
        try:
            if hasattr(file_obj, 'seek'):
                file_obj.seek(pos)
        except Exception:
            pass
    return None


@require_http_methods(["POST", "PUT"])
def api_profile_update(request):
    if not request.user.is_authenticated:
        return json_error('Authentication required.', status=401)
    user = request.user

    # Multipart POST is the supported path for image uploads.
    username = None
    if request.content_type and 'multipart/form-data' in request.content_type:
        bio = (request.POST.get('bio') or '').strip()
        avatar = request.FILES.get('profile_image')
        remove_avatar = (request.POST.get('remove_avatar') or '').lower() in {'1', 'true', 'yes', 'on'}
        if 'username' in request.POST:
            username = (request.POST.get('username') or '').strip()
    else:
        data = parse_json(request)
        if data is None:
            return json_error('Invalid JSON body.')
        bio = (data.get('bio') or '').strip()
        avatar = None
        remove_avatar = bool(data.get('remove_avatar'))
        if 'username' in data:
            username = (data.get('username') or '').strip()

    if len(bio) > 280:
        return json_error('Bio must be 280 characters or less.', status=400)

    new_username = None
    if username is not None and username != user.username:
        if len(username) < 3 or len(username) > 30:
            return json_error('Username must be 3-30 characters.', status=400)
        if not username.replace('_', '').replace('.', '').isalnum():
            return json_error('Use letters, numbers, dots, or underscores in the username.', status=400)
        if User.objects.filter(username__iexact=username).exclude(pk=user.pk).exists():
            return json_error('This username is already taken.', status=400)
        new_username = username

    profile = user.profile
    old_name = profile.profile_image.name if profile.profile_image else None

    if avatar:
        err = _validate_uploaded_image(avatar, 'Profile image')
        if err:
            return json_error(err, status=400)
        import os as _os
        import re as _re
        base = _os.path.basename(avatar.name or 'avatar')
        stem, ext = _os.path.splitext(base)
        stem = _re.sub(r'[^A-Za-z0-9_-]+', '_', stem).strip('_')[:60] or 'avatar'
        avatar.name = f'{stem}{ext.lower()}'

    if new_username:
        user.username = new_username
        user.save(update_fields=['username'])

    profile.bio = bio

    if avatar:
        profile.profile_image = avatar
    elif remove_avatar and profile.profile_image:
        profile.profile_image = None

    profile.save()

    # Clean up old file after successful save when replaced/removed.
    if old_name and old_name != (profile.profile_image.name if profile.profile_image else None):
        try:
            storage = profile.profile_image.storage if profile.profile_image else user.profile.profile_image.storage
            # use default storage from field
            from django.core.files.storage import default_storage
            default_storage.delete(old_name)
        except Exception:
            pass

    user.refresh_from_db()
    profile = user.profile
    profile.refresh_from_db()
    return JsonResponse({'ok': True, 'user': user_payload(user, user)})


@require_GET
def api_users(request):
    query = (request.GET.get('search') or '').strip()
    qs = User.objects.select_related('profile').annotate(
        posts_count=Count('posts', distinct=True),
        followers_count=Count('follower_relations', distinct=True),
        following_count=Count('following_relations', distinct=True),
    ).order_by('username')
    if query:
        qs = qs.filter(Q(username__icontains=query) | Q(profile__bio__icontains=query))
    if request.user.is_authenticated:
        qs = qs.annotate(is_following=Exists(Follow.objects.filter(follower=request.user, following=OuterRef('pk'))))
    users = []
    for u in qs[:30]:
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
    return JsonResponse({'ok': True, 'users': users})


@staff_member_required(login_url='/login/')
@require_http_methods(['GET', 'POST'])
def admin_dashboard_page(request):
    if request.method == 'POST':
        action = (request.POST.get('action') or '').strip()
        try:
            if action == 'toggle_active':
                u = get_object_or_404(User, pk=request.POST.get('user_id'))
                if u.id == request.user.id:
                    messages.error(request, "You can't deactivate your own account.")
                elif u.is_superuser and not request.user.is_superuser:
                    messages.error(request, "You can't modify a superuser account.")
                else:
                    u.is_active = not u.is_active
                    u.save(update_fields=['is_active'])
                    messages.success(request, f"User {'activated' if u.is_active else 'deactivated'}.")
            elif action == 'toggle_staff':
                u = get_object_or_404(User, pk=request.POST.get('user_id'))
                if u.id == request.user.id:
                    messages.error(request, "You can't change your own staff role.")
                elif u.is_superuser and not request.user.is_superuser:
                    messages.error(request, "You can't modify a superuser account.")
                else:
                    u.is_staff = not u.is_staff
                    u.save(update_fields=['is_staff'])
                    messages.success(request, f"Staff {'enabled' if u.is_staff else 'disabled'} for @{u.username}.")
            elif action == 'delete_user':
                u = get_object_or_404(User, pk=request.POST.get('user_id'))
                if u.id == request.user.id:
                    messages.error(request, "You can't delete your own account.")
                elif u.is_superuser and not request.user.is_superuser:
                    messages.error(request, "You can't delete a superuser account.")
                else:
                    name = u.username
                    u.delete()
                    messages.success(request, f"User @{name} deleted.")
            elif action == 'delete_post':
                p = get_object_or_404(Post, pk=request.POST.get('post_id'))
                pid = p.id
                p.delete()
                messages.success(request, f"Post #{pid} deleted.")
            elif action == 'update_post':
                p = get_object_or_404(Post, pk=request.POST.get('post_id'))
                content = (request.POST.get('content') or '').strip()
                if not content:
                    messages.error(request, 'Post content cannot be empty.')
                else:
                    p.content = content[:2200]
                    p.save(update_fields=['content', 'updated_at'])
                    messages.success(request, f"Post #{p.id} updated.")
            elif action == 'delete_comment':
                c = get_object_or_404(Comment, pk=request.POST.get('comment_id'))
                cid = c.id
                c.delete()
                messages.success(request, f"Comment #{cid} deleted.")
            elif action == 'update_report':
                r = get_object_or_404(Report, pk=request.POST.get('report_id'))
                status = (request.POST.get('status') or '').strip()
                allowed = {'open', 'reviewing', 'resolved', 'dismissed'}
                if status not in allowed:
                    messages.error(request, 'Invalid report status.')
                else:
                    r.status = status
                    r.save(update_fields=['status', 'updated_at'])
                    messages.success(request, f"Report #{r.id} marked as {status}.")
            else:
                messages.error(request, 'Unknown action.')
        except Exception as e:
            messages.error(request, f'Action failed: {e}')
        return redirect(request.path + '?' + request.GET.urlencode())

    q = (request.GET.get('q') or '').strip()
    tab = (request.GET.get('tab') or 'users').strip()
    if tab not in {'users', 'posts', 'comments', 'reports'}:
        tab = 'users'

    users = User.objects.select_related('profile').annotate(
        posts_total=Count('posts', distinct=True),
        followers_total=Count('follower_relations', distinct=True),
        following_total=Count('following_relations', distinct=True),
    ).order_by('-date_joined', '-id')
    if q:
        users = users.filter(Q(username__icontains=q) | Q(email__icontains=q) | Q(profile__bio__icontains=q))

    posts = Post.objects.select_related('user', 'user__profile').annotate(
        likes_total=Count('likes', distinct=True),
        comments_total=Count('comments', distinct=True),
    ).order_by('-created_at', '-id')
    if q and tab == 'posts':
        posts = posts.filter(Q(content__icontains=q) | Q(user__username__icontains=q))

    comments = Comment.objects.select_related('user', 'post', 'post__user').order_by('-created_at', '-id')
    if q and tab == 'comments':
        comments = comments.filter(Q(content__icontains=q) | Q(user__username__icontains=q))

    reports = Report.objects.select_related('reporter', 'reported_user', 'post', 'comment').order_by('-created_at', '-id')
    if q and tab == 'reports':
        reports = reports.filter(Q(reason__icontains=q) | Q(description__icontains=q) | Q(reporter__username__icontains=q) | Q(reported_user__username__icontains=q))

    context = {
        'tab': tab,
        'q': q,
        'users': users[:60],
        'posts': posts[:60],
        'comments': comments[:80],
        'reports': reports[:80],
        'stats': {
            'users': User.objects.count(),
            'posts': Post.objects.count(),
            'comments': Comment.objects.count(),
            'reports': Report.objects.count(),
            'open_reports': Report.objects.filter(status='open').count(),
            'active_users': User.objects.filter(is_active=True).count(),
        },
        'report_statuses': ['open', 'reviewing', 'resolved', 'dismissed'],
    }
    return render(request, 'admin_dashboard.html', context)
