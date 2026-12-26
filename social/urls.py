from django.urls import path
from . import views

urlpatterns = [
    path('users/<str:username>/follow/', views.api_follow_toggle, name='api_follow_toggle'),
]
