from django.urls import path

from . import views

urlpatterns = [
    path('stories/', views.api_stories, name='api_stories'),
    path('stories/create/', views.api_story_create, name='api_story_create'),
    path('stories/<int:story_id>/', views.api_story_detail, name='api_story_detail'),
    path('stories/<int:story_id>/delete/', views.api_story_delete, name='api_story_delete'),
    path('stories/<int:story_id>/view/', views.api_story_view, name='api_story_view'),
    path('stories/<int:story_id>/viewers/', views.api_story_viewers, name='api_story_viewers'),
]
