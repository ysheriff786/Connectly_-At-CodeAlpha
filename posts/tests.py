from django.test import TestCase, Client
from django.contrib.auth.models import User
from posts.models import Post, Comment, Like


class PostApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password='StrongPass123')
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password='StrongPass123')

    def test_create_post_requires_auth(self):
        res = self.client.post('/api/posts/create/', {'content': 'hello'})
        self.assertEqual(res.status_code, 401)

    def test_create_list_and_detail_post(self):
        self.client.login(username='alice', password='StrongPass123')
        res = self.client.post('/api/posts/create/', {'content': 'Hello world'})
        self.assertEqual(res.status_code, 201)
        post_id = res.json()['post']['id']
        self.assertTrue(Post.objects.filter(id=post_id, user=self.alice).exists())

        feed = self.client.get('/api/posts/')
        self.assertEqual(feed.status_code, 200)
        self.assertEqual(feed.json()['posts'][0]['content'], 'Hello world')

        detail = self.client.get(f'/api/posts/{post_id}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()['post']['id'], post_id)

    def test_create_post_with_image(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from io import BytesIO
        from PIL import Image
        import shutil, tempfile
        from django.test import override_settings

        self.client.login(username='alice', password='StrongPass123')
        buf = BytesIO()
        Image.new('RGB', (120, 120), color='green').save(buf, format='PNG')
        buf.seek(0)
        upload = SimpleUploadedFile('pic.png', buf.read(), content_type='image/png')
        media_root = tempfile.mkdtemp()
        try:
            with override_settings(MEDIA_ROOT=media_root):
                res = self.client.post('/api/posts/create/', {'content': 'photo post', 'image': upload})
                self.assertEqual(res.status_code, 201)
                post = Post.objects.get(id=res.json()['post']['id'])
                self.assertTrue(post.image.name)
                self.assertIn('/media/', res.json()['post']['image_url'])
        finally:
            shutil.rmtree(media_root, ignore_errors=True)

    def test_owner_only_delete(self):
        post = Post.objects.create(user=self.alice, content='secret')
        self.client.login(username='bob', password='StrongPass123')
        res = self.client.delete(f'/api/posts/{post.id}/delete/')
        self.assertEqual(res.status_code, 403)
        self.assertTrue(Post.objects.filter(id=post.id).exists())

        self.client.login(username='alice', password='StrongPass123')
        res2 = self.client.delete(f'/api/posts/{post.id}/delete/')
        self.assertEqual(res2.status_code, 200)
        self.assertFalse(Post.objects.filter(id=post.id).exists())

    def test_like_toggle_and_uniqueness(self):
        post = Post.objects.create(user=self.alice, content='like me')
        self.client.login(username='bob', password='StrongPass123')
        r1 = self.client.post(f'/api/posts/{post.id}/like/')
        self.assertEqual(r1.status_code, 200)
        self.assertTrue(r1.json()['liked'])
        self.assertEqual(Like.objects.filter(post=post, user=self.bob).count(), 1)

        r2 = self.client.post(f'/api/posts/{post.id}/like/')
        self.assertEqual(r2.status_code, 200)
        self.assertFalse(r2.json()['liked'])
        self.assertEqual(Like.objects.filter(post=post, user=self.bob).count(), 0)

    def test_comment_create_and_delete_owner_only(self):
        post = Post.objects.create(user=self.alice, content='commentable')
        self.client.login(username='bob', password='StrongPass123')
        res = self.client.post(f'/api/posts/{post.id}/comments/create/', data={'content': 'Nice!'}, content_type='application/json')
        self.assertEqual(res.status_code, 201)
        comment_id = res.json()['comment']['id']
        self.assertTrue(Comment.objects.filter(id=comment_id, post=post).exists())

        # alice cannot delete bob's comment
        self.client.login(username='alice', password='StrongPass123')
        bad = self.client.delete(f'/api/comments/{comment_id}/delete/')
        self.assertEqual(bad.status_code, 403)

        # bob can delete
        self.client.login(username='bob', password='StrongPass123')
        ok = self.client.delete(f'/api/comments/{comment_id}/delete/')
        self.assertEqual(ok.status_code, 200)
        self.assertFalse(Comment.objects.filter(id=comment_id).exists())
