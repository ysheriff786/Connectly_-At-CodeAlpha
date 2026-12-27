from django.conf import settings
from django.db import models
from django.db.models import F, Q


class Conversation(models.Model):
    participant_a = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversations_as_a'
    )
    participant_b = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversations_as_b'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        constraints = [
            models.UniqueConstraint(fields=['participant_a', 'participant_b'], name='unique_conversation_pair'),
            models.CheckConstraint(
                condition=Q(participant_a__lt=F('participant_b')),
                name='conversation_participants_ordered',
            ),
        ]
        indexes = [
            models.Index(fields=['participant_a', '-updated_at']),
            models.Index(fields=['participant_b', '-updated_at']),
        ]

    def includes(self, user):
        return bool(user and user.is_authenticated and user.id in (self.participant_a_id, self.participant_b_id))

    def other_participant(self, user):
        if user.id == self.participant_a_id:
            return self.participant_b
        if user.id == self.participant_b_id:
            return self.participant_a
        return None

    def __str__(self):
        return f'Conversation {self.pk}: {self.participant_a.username} / {self.participant_b.username}'


class Message(models.Model):
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name='messages')
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='sent_messages')
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [
            models.Index(fields=['conversation', 'created_at']),
            models.Index(fields=['conversation', 'is_read']),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(content=''), name='message_content_not_empty'),
        ]

    def save(self, *args, **kwargs):
        if self.sender_id and self.conversation_id:
            conversation = self.conversation
            if self.sender_id not in (conversation.participant_a_id, conversation.participant_b_id):
                raise ValueError('Message sender must be a participant in the conversation.')
        super().save(*args, **kwargs)

    def __str__(self):
        return f'Message {self.pk} in Conversation {self.conversation_id}'
