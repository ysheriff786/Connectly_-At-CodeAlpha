from django.contrib.auth.models import User
from django.test import Client, TestCase

from posts.models import Notification, Post
from .models import Follow

PASSWORD = 'StrongPass123'


class FollowStudioTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password=PASSWORD)
        self.carol = User.objects.create_user(username='carol', email='c@example.com', password=PASSWORD)

    def login(self, username):
        self.client.login(username=username, password=PASSWORD)

    def test_follow_requires_auth_and_existing_user(self):
        self.assertEqual(self.client.post('/api/users/bob/follow/').status_code, 401)
        self.login('alice')
        self.assertEqual(self.client.post('/api/users/ghost/follow/').status_code, 404)

    def test_follow_creates_notification_and_unfollow_removes_it(self):
        self.login('alice')
        r1 = self.client.post('/api/users/bob/follow/')
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json()['followers_count'], 1)
        self.assertEqual(r1.json()['following_count'], 0)
        notif = Notification.objects.get(recipient=self.bob, actor=self.alice)
        self.assertEqual(notif.notification_type, 'follow')
        self.assertIsNone(notif.post_id)

        # Following again does not create duplicates; it toggles off.
        r2 = self.client.post('/api/users/bob/follow/')
        self.assertFalse(r2.json()['following'])
        self.assertEqual(r2.json()['followers_count'], 0)
        self.assertFalse(Notification.objects.filter(recipient=self.bob, actor=self.alice).exists())
        self.assertEqual(Follow.objects.count(), 0)

    def test_duplicate_follow_rows_are_impossible(self):
        from django.db import IntegrityError, transaction
        Follow.objects.create(follower=self.alice, following=self.bob)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Follow.objects.create(follower=self.alice, following=self.bob)
        self.assertEqual(Follow.objects.filter(follower=self.alice, following=self.bob).count(), 1)

    def test_followers_and_following_lists(self):
        Follow.objects.create(follower=self.alice, following=self.bob)
        Follow.objects.create(follower=self.carol, following=self.bob)
        Follow.objects.create(follower=self.bob, following=self.carol)
        Follow.objects.create(follower=self.alice, following=self.carol)
        Post.objects.create(user=self.alice, content='hello world')

        followers = self.client.get('/api/users/bob/followers/').json()
        self.assertEqual(followers['kind'], 'followers')
        self.assertEqual(followers['username'], 'bob')
        self.assertEqual([u['username'] for u in followers['users']], ['alice', 'carol'])
        alice_row = followers['users'][0]
        self.assertEqual(alice_row['posts_count'], 1)
        self.assertFalse(alice_row['is_self'])
        self.assertFalse(alice_row['is_following'])

        following = self.client.get('/api/users/bob/following/').json()
        self.assertEqual([u['username'] for u in following['users']], ['carol'])

        self.login('alice')
        rows = {u['username']: u for u in self.client.get('/api/users/bob/followers/').json()['users']}
        self.assertTrue(rows['alice']['is_self'])
        self.assertFalse(rows['alice']['is_following'])
        self.assertTrue(rows['carol']['is_following'])
        self.assertEqual(self.client.get('/api/users/ghost/followers/').status_code, 404)

    def test_profile_counts_reflect_follows(self):
        Follow.objects.create(follower=self.alice, following=self.bob)
        Follow.objects.create(follower=self.carol, following=self.bob)
        Follow.objects.create(follower=self.bob, following=self.carol)
        self.login('alice')
        profile = self.client.get('/api/users/bob/').json()['profile']
        self.assertEqual(profile['followers_count'], 2)
        self.assertEqual(profile['following_count'], 1)
        self.assertEqual(profile['is_following'], True)
        own = self.client.get('/api/users/alice/').json()['profile']
        self.assertTrue(own['is_self'])
        self.assertFalse(own['is_following'])
        self.assertEqual(own['following_count'], 1)
