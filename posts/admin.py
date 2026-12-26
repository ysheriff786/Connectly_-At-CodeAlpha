from django.contrib import admin
from .models import Post, Comment, Like, Bookmark, Notification, Report


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'media_type', 'frame_style', 'created_at', 'updated_at')
    search_fields = ('user__username', 'content')
    list_filter = ('media_type', 'frame_style', 'created_at')
    readonly_fields = ('created_at', 'updated_at')
    list_select_related = ('user',)


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ('id', 'post', 'user', 'content', 'created_at')
    search_fields = ('user__username', 'content')
    list_filter = ('created_at',)
    readonly_fields = ('created_at',)
    list_select_related = ('post', 'user')


@admin.register(Like)
class LikeAdmin(admin.ModelAdmin):
    list_display = ('id', 'post', 'user', 'created_at')
    search_fields = ('user__username',)
    list_filter = ('created_at',)
    readonly_fields = ('created_at',)
    list_select_related = ('post', 'user')


@admin.register(Bookmark)
class BookmarkAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'post', 'created_at')
    search_fields = ('user__username', 'post__content')
    list_filter = ('created_at',)
    readonly_fields = ('created_at',)
    list_select_related = ('user', 'post')


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('id', 'recipient', 'actor', 'notification_type', 'post', 'comment', 'is_read', 'created_at')
    search_fields = ('recipient__username', 'actor__username')
    list_filter = ('notification_type', 'is_read', 'created_at')
    list_editable = ('is_read',)
    readonly_fields = ('created_at',)
    list_select_related = ('recipient', 'actor', 'post', 'comment')


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ('id', 'reporter', 'reported_user', 'post', 'comment', 'reason', 'status', 'created_at')
    search_fields = ('reporter__username', 'reported_user__username', 'description')
    list_filter = ('status', 'reason', 'created_at')
    list_editable = ('status',)
    readonly_fields = ('created_at', 'updated_at')
    list_select_related = ('reporter', 'reported_user', 'post', 'comment')
