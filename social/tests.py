from django.test import TestCase, Client
from django.contrib.auth.models import User
from social.models import Follow


class FollowApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password='StrongPass123')
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password='StrongPass123')

    def test_follow_toggle(self):
        self.client.login(username='alice', password='StrongPass123')
        r1 = self.client.post('/api/users/bob/follow/')
        self.assertEqual(r1.status_code, 200)
        self.assertTrue(r1.json()['following'])
        self.assertTrue(Follow.objects.filter(follower=self.alice, following=self.bob).exists())

        r2 = self.client.post('/api/users/bob/follow/')
        self.assertEqual(r2.status_code, 200)
        self.assertFalse(r2.json()['following'])
        self.assertFalse(Follow.objects.filter(follower=self.alice, following=self.bob).exists())

    def test_cannot_follow_self(self):
        self.client.login(username='alice', password='StrongPass123')
        res = self.client.post('/api/users/alice/follow/')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Follow.objects.filter(follower=self.alice, following=self.alice).exists())
