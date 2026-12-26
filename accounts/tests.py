from django.test import TestCase, Client
from django.contrib.auth.models import User
from .models import Profile


class AuthProfileTests(TestCase):
    def setUp(self):
        self.client = Client()

    def test_register_creates_user_and_profile(self):
        res = self.client.post('/api/register/', data={
            'username': 'alice',
            'email': 'alice@example.com',
            'password': 'StrongPass123',
            'confirm_password': 'StrongPass123',
        }, content_type='application/json')
        self.assertEqual(res.status_code, 201)
        self.assertTrue(User.objects.filter(username='alice').exists())
        user = User.objects.get(username='alice')
        self.assertTrue(Profile.objects.filter(user=user).exists())
        data = res.json()
        self.assertTrue(data['ok'])
        self.assertTrue(data['user']['is_self'])

    def test_register_rejects_duplicate_username(self):
        User.objects.create_user(username='alice', email='a@a.com', password='StrongPass123')
        res = self.client.post('/api/register/', data={
            'username': 'Alice',
            'email': 'other@example.com',
            'password': 'StrongPass123',
            'confirm_password': 'StrongPass123',
        }, content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('username', res.json()['errors'])

    def test_login_and_me_and_logout(self):
        User.objects.create_user(username='bob', email='bob@example.com', password='StrongPass123')
        bad = self.client.post('/api/login/', data={'username': 'bob', 'password': 'wrong'}, content_type='application/json')
        self.assertEqual(bad.status_code, 401)

        ok = self.client.post('/api/login/', data={'username': 'bob', 'password': 'StrongPass123'}, content_type='application/json')
        self.assertEqual(ok.status_code, 200)
        me = self.client.get('/api/me/')
        self.assertTrue(me.json()['authenticated'])
        self.assertEqual(me.json()['user']['username'], 'bob')

        out = self.client.post('/api/logout/', content_type='application/json')
        self.assertEqual(out.status_code, 200)
        me2 = self.client.get('/api/me/')
        self.assertFalse(me2.json()['authenticated'])

    def test_profile_update_requires_auth_and_updates_bio(self):
        res = self.client.post('/api/profile/update/', data={'bio': 'hi'}, content_type='application/json')
        self.assertEqual(res.status_code, 401)

        user = User.objects.create_user(username='carol', email='c@example.com', password='StrongPass123')
        self.client.login(username='carol', password='StrongPass123')
        res2 = self.client.post('/api/profile/update/', data={'bio': 'Hello there'}, content_type='application/json')
        self.assertEqual(res2.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.profile.bio, 'Hello there')

    def test_profile_image_upload_persists_and_returns_url(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from io import BytesIO
        from PIL import Image
        import shutil, tempfile
        from django.test import override_settings

        user = User.objects.create_user(username='imguser', email='img@example.com', password='StrongPass123')
        self.client.login(username='imguser', password='StrongPass123')
        buf = BytesIO()
        Image.new('RGB', (100, 100), color='red').save(buf, format='JPEG')
        buf.seek(0)
        upload = SimpleUploadedFile('avatar.jpg', buf.read(), content_type='image/jpeg')
        media_root = tempfile.mkdtemp()
        try:
            with override_settings(MEDIA_ROOT=media_root):
                res = self.client.post('/api/profile/update/', {'bio': 'with photo', 'profile_image': upload})
                self.assertEqual(res.status_code, 200)
                data = res.json()
                self.assertTrue(data['ok'])
                self.assertTrue(data['user']['avatar_url'])
                self.assertIn('/media/', data['user']['avatar_url'])
                user.refresh_from_db()
                self.assertTrue(user.profile.profile_image.name)
                # bio-only update keeps image
                res2 = self.client.post('/api/profile/update/', {'bio': 'updated bio only'})
                self.assertEqual(res2.status_code, 200)
                user.refresh_from_db()
                self.assertEqual(user.profile.bio, 'updated bio only')
                self.assertTrue(user.profile.profile_image.name)
        finally:
            shutil.rmtree(media_root, ignore_errors=True)

    def test_profile_image_rejects_invalid_type_and_large_file(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        user = User.objects.create_user(username='badimg', email='bad@example.com', password='StrongPass123')
        self.client.login(username='badimg', password='StrongPass123')
        bad = SimpleUploadedFile('avatar.txt', b'not-an-image', content_type='text/plain')
        res = self.client.post('/api/profile/update/', {'bio': '', 'profile_image': bad})
        self.assertEqual(res.status_code, 400)

        # oversized
        from io import BytesIO
        from PIL import Image
        buf = BytesIO()
        Image.new('RGB', (100, 100), color='blue').save(buf, format='PNG')
        big = SimpleUploadedFile('big.png', buf.getvalue() + (b'0' * (5 * 1024 * 1024 + 1)), content_type='image/png')
        res2 = self.client.post('/api/profile/update/', {'bio': '', 'profile_image': big})
        self.assertEqual(res2.status_code, 400)

    def test_cannot_update_other_users_profile(self):
        # endpoint updates request.user only; verify ownership by checking another user's profile unchanged
        owner = User.objects.create_user(username='owner', email='o@example.com', password='StrongPass123')
        intruder = User.objects.create_user(username='intruder', email='i@example.com', password='StrongPass123')
        owner.profile.bio = 'original'
        owner.profile.save()
        self.client.login(username='intruder', password='StrongPass123')
        res = self.client.post('/api/profile/update/', data={'bio': 'hacked'}, content_type='application/json')
        self.assertEqual(res.status_code, 200)  # updates own profile only
        owner.refresh_from_db(); intruder.refresh_from_db()
        self.assertEqual(owner.profile.bio, 'original')
        self.assertEqual(intruder.profile.bio, 'hacked')
