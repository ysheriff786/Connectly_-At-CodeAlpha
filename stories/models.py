import os
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def story_upload_path(instance, filename):
    ext = os.path.splitext(filename or '')[1].lower()
    return f'stories/user_{instance.author_id}/{uuid.uuid4().hex}{ext}'


def default_story_expiry():
    return timezone.now() + timedelta(hours=24)


class Story(models.Model):
    MEDIA_IMAGE = 'image'
    MEDIA_VIDEO = 'video'
    MEDIA_TYPE_CHOICES = [
        (MEDIA_IMAGE, 'Image'),
        (MEDIA_VIDEO, 'Video'),
    ]

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='stories')
    media = models.FileField(upload_to=story_upload_path)
    media_type = models.CharField(max_length=10, choices=MEDIA_TYPE_CHOICES, default=MEDIA_IMAGE)
    caption = models.CharField(max_length=220, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(default=default_story_expiry)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['expires_at']),
            models.Index(fields=['author', '-created_at']),
        ]

    def __str__(self):
        return f'Story {self.pk} by {self.author.username}'


class StoryView(models.Model):
    story = models.ForeignKey(Story, on_delete=models.CASCADE, related_name='views')
    viewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='story_views')
    viewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['story', 'viewer'], name='unique_story_view_per_viewer'),
        ]
        indexes = [
            models.Index(fields=['story', '-viewed_at']),
        ]

    def __str__(self):
        return f'StoryView {self.story_id} by {self.viewer.username}'
