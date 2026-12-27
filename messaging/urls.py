from django.urls import path

from . import views

urlpatterns = [
    path('conversations/', views.api_conversations, name='api_conversations'),
    path('conversations/search/', views.api_conversation_search, name='api_conversation_search'),
    path('conversations/unread/', views.api_conversation_unread, name='api_conversation_unread'),
    path('conversations/users/', views.api_message_users, name='api_message_users'),
    path('conversations/<int:conversation_id>/', views.api_conversation_detail, name='api_conversation_detail'),
    path('conversations/<int:conversation_id>/messages/', views.api_conversation_messages, name='api_conversation_messages'),
    path('conversations/<int:conversation_id>/read/', views.api_conversation_read, name='api_conversation_read'),
]
