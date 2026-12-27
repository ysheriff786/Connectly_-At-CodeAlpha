from django.contrib import admin
from django.urls import path, include, re_path
from accounts import views as account_views
from config.media import serve_media

from django.http import JsonResponse

def health(_request):
    return JsonResponse({'status': 'ok'})

urlpatterns = [
    path('admin/', admin.site.urls),
    path('health', health),
    path('health/', health),
    # Pages
    path('', account_views.home_page, name='home'),
    path('feed/', account_views.feed_page, name='feed'),
    path('reels/', account_views.reels_page, name='reels'),
    path('messages/', account_views.messages_page, name='messages'),
    path('manage/', account_views.admin_dashboard_page, name='admin_dashboard'),
    path('login/', account_views.login_page, name='login'),
    path('register/', account_views.register_page, name='register'),
    path('discover/', account_views.discover_page, name='discover'),
    path('saved/', account_views.saved_page, name='saved'),
    path('notifications/', account_views.notifications_page, name='notifications'),
    path('settings/', account_views.settings_page, name='settings'),
    path('u/<str:username>/', account_views.profile_page, name='profile'),
    path('posts/<int:post_id>/', account_views.post_detail_page, name='post_detail'),
    # APIs
    path('api/', include('accounts.urls')),
    path('api/', include('posts.urls')),
    path('api/', include('social.urls')),
    path('api/', include('stories.urls')),
    path('api/', include('messaging.urls')),
    # Range-aware media serving (works in development and without nginx)
    re_path(r'^media/(?P<path>.*)$', serve_media, name='serve_media'),
]
