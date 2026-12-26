from django.urls import path
from . import views

urlpatterns = [
    path('register/', views.api_register, name='api_register'),
    path('login/', views.api_login, name='api_login'),
    path('logout/', views.api_logout, name='api_logout'),
    path('me/', views.api_me, name='api_me'),
    path('users/', views.api_users, name='api_users'),
    path('users/<str:username>/', views.api_profile, name='api_profile'),
    path('users/<str:username>/followers/', views.api_user_followers, name='api_user_followers'),
    path('users/<str:username>/following/', views.api_user_following, name='api_user_following'),
    path('profile/update/', views.api_profile_update, name='api_profile_update'),
]
