from django.urls import path
from . import views

urlpatterns = [
    path('posts/', views.api_posts, name='api_posts'),
    path('posts/create/', views.api_post_create, name='api_post_create'),
    path('posts/<int:post_id>/', views.api_post_detail, name='api_post_detail'),
    path('posts/<int:post_id>/update/', views.api_post_update, name='api_post_update'),
    path('posts/<int:post_id>/delete/', views.api_post_delete, name='api_post_delete'),
    path('posts/<int:post_id>/like/', views.api_post_like, name='api_post_like'),
    path('posts/<int:post_id>/bookmark/', views.api_post_bookmark, name='api_post_bookmark'),
    path('posts/<int:post_id>/comments/', views.api_comments, name='api_comments'),
    path('posts/<int:post_id>/comments/create/', views.api_comment_create, name='api_comment_create'),
    path('comments/<int:comment_id>/delete/', views.api_comment_delete, name='api_comment_delete'),
    path('bookmarks/', views.api_bookmarks, name='api_bookmarks'),
    path('notifications/', views.api_notifications, name='api_notifications'),
    path('notifications/unread-count/', views.api_notifications_unread_count, name='api_notifications_unread_count'),
    path('notifications/read-all/', views.api_notifications_read_all, name='api_notifications_read_all'),
    path('notifications/<int:notification_id>/read/', views.api_notification_read, name='api_notification_read'),
    path('reports/', views.api_report_create, name='api_report_create'),
    path('search/', views.api_search, name='api_search'),
]
