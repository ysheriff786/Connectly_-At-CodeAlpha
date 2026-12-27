import shutil
import tempfile
from io import BytesIO

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from PIL import Image

from posts.models import Post
from social.models import Follow

PASSWORD = 'StrongPass123'


class ProfileEditStudioTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password=PASSWORD)
        self.client.login(username='alice', password=PASSWORD)

    def post_json(self, payload):
        return self.client.post('/api/profile/update/', data=payload, content_type='application/json')

    def test_username_can_be_changed_safely(self):
        res = self.post_json({'username': 'alice_new', 'bio': 'renamed'})
        self.assertEqual(res.status_code, 200)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.username, 'alice_new')
        self.assertEqual(self.alice.profile.bio, 'renamed')
        self.assertEqual(self.client.get('/api/users/alice_new/').status_code, 200)
        self.assertEqual(self.client.get('/api/users/alice/').status_code, 404)
        self.assertEqual(res.json()['user']['username'], 'alice_new')

    def test_same_username_is_a_noop(self):
        res = self.post_json({'username': 'alice', 'bio': 'still alice'})
        self.assertEqual(res.status_code, 200)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.username, 'alice')

    def test_invalid_usernames_are_rejected(self):
        for bad in ['ab', 'a' * 31, 'bad name', 'bad!name', '   ']:
            res = self.post_json({'username': bad, 'bio': 'x'})
            self.assertEqual(res.status_code, 400, bad)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.username, 'alice')

    def test_duplicate_username_and_long_bio_rejected(self):
        res = self.post_json({'username': 'BOB', 'bio': 'x'})
        self.assertEqual(res.status_code, 400)
        self.assertIn('taken', res.json()['error'].lower())
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.username, 'alice')

        res2 = self.post_json({'bio': 'x' * 281})
        self.assertEqual(res2.status_code, 400)
        self.alice.profile.refresh_from_db()
        self.assertEqual(self.alice.profile.bio, '')

    def test_multipart_username_and_avatar_edit(self):
        media_root = tempfile.mkdtemp()
        try:
            with override_settings(MEDIA_ROOT=media_root):
                buf = BytesIO()
                Image.new('RGB', (80, 80), color='purple').save(buf, format='PNG')
                upload = SimpleUploadedFile('my avatar (1).png', buf.getvalue(), content_type='image/png')
                res = self.client.post('/api/profile/update/', {
                    'username': 'alice_pic', 'bio': 'new bio', 'profile_image': upload,
                })
                self.assertEqual(res.status_code, 200)
                self.alice.refresh_from_db()
                self.assertEqual(self.alice.username, 'alice_pic')
                self.assertEqual(self.alice.profile.bio, 'new bio')
                self.assertTrue(self.alice.profile.profile_image.name)
                self.assertIn('/media/', res.json()['user']['avatar_url'])
                self.assertNotIn(' ', self.alice.profile.profile_image.name.split('/')[-1])
        finally:
            shutil.rmtree(media_root, ignore_errors=True)

    def test_profile_requires_auth(self):
        self.client.logout()
        self.assertEqual(self.post_json({'bio': 'x'}).status_code, 401)


class PageRouteTests(TestCase):
    def test_public_pages_render(self):
        user = User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        post = Post.objects.create(user=user, content='hello')
        for url in ['/', '/feed/', '/login/', '/register/', '/discover/', '/saved/',
                    '/notifications/', '/settings/', f'/posts/{post.id}/', '/u/alice/']:
            res = self.client.get(url)
            self.assertEqual(res.status_code, 200, url)

    def test_home_redirects_authenticated_user_to_feed(self):
        User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        self.client.login(username='alice', password=PASSWORD)
        res = self.client.get('/')
        self.assertRedirects(res, '/feed/')
        self.assertEqual(self.client.get('/login/').status_code, 302)

    def test_pages_use_theme_tokens_and_studio_assets(self):
        html = self.client.get('/feed/').content.decode('utf-8')
        self.assertIn('connectly-theme', html)
        self.assertIn('redesign27', html)
        self.assertIn('data-notif-badge', html)
        self.assertIn('reportModal', html)


class DiscoveryApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password=PASSWORD)

    def test_users_list_search_and_follow_flags(self):
        self.alice.profile.bio = 'Coffee fan'
        self.alice.profile.save()
        Follow.objects.create(follower=self.bob, following=self.alice)
        self.client.login(username='bob', password=PASSWORD)
        res = self.client.get('/api/users/?search=coffee').json()
        self.assertEqual([u['username'] for u in res['users']], ['alice'])
        row = res['users'][0]
        self.assertTrue(row['is_following'])
        self.assertFalse(row['is_self'])
        self.assertEqual(row['followers_count'], 1)
        all_users = self.client.get('/api/users/').json()['users']
        self.assertEqual({u['username'] for u in all_users}, {'alice', 'bob'})
        self.assertTrue([u for u in all_users if u['username'] == 'bob'][0]['is_self'])








