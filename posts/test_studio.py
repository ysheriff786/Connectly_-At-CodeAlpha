import shutil
import tempfile
from io import BytesIO

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from PIL import Image

from .models import Bookmark, Comment, Like, Notification, Post, Report

PASSWORD = 'StrongPass123'
MP4_BYTES = b'\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2' + (b'\x00' * 64)


def make_image(name='pic.png', color='green', fmt='PNG', content_type='image/png'):
    buf = BytesIO()
    Image.new('RGB', (40, 40), color=color).save(buf, format=fmt)
    return SimpleUploadedFile(name, buf.getvalue(), content_type=content_type)


class StudioTestBase(TestCase):
    def setUp(self):
        self.client = Client()
        self.alice = User.objects.create_user(username='alice', email='a@example.com', password=PASSWORD)
        self.bob = User.objects.create_user(username='bob', email='b@example.com', password=PASSWORD)
        self.carol = User.objects.create_user(username='carol', email='c@example.com', password=PASSWORD)

    def login(self, username):
        self.client.login(username=username, password=PASSWORD)


class UploadValidationTests(StudioTestBase):
    def setUp(self):
        super().setUp()
        self.media_root = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media_root)
        self.override.enable()
        self.login('alice')

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def test_valid_video_upload_is_accepted_and_sanitized(self):
        video = SimpleUploadedFile('My Clip (final).mp4', MP4_BYTES, content_type='video/mp4')
        res = self.client.post('/api/posts/create/', {'content': 'video post', 'video': video})
        self.assertEqual(res.status_code, 201)
        post = Post.objects.get(id=res.json()['post']['id'])
        self.assertEqual(post.media_type, 'video')
        self.assertTrue(post.video.name.endswith('.mp4'))
        self.assertNotIn(' ', post.video.name)
        self.assertNotIn('(', post.video.name)
        self.assertIn('/media/', res.json()['post']['video_url'])

    def test_video_rejects_bad_extension_type_and_magic_bytes(self):
        bad_ext = SimpleUploadedFile('clip.exe', MP4_BYTES, content_type='video/mp4')
        self.assertEqual(self.client.post('/api/posts/create/', {'video': bad_ext}).status_code, 400)

        bad_mime = SimpleUploadedFile('clip.mp4', MP4_BYTES, content_type='application/octet-stream')
        self.assertEqual(self.client.post('/api/posts/create/', {'video': bad_mime}).status_code, 400)

        fake = SimpleUploadedFile('clip.mp4', b'this is not a video at all', content_type='video/mp4')
        self.assertEqual(self.client.post('/api/posts/create/', {'video': fake}).status_code, 400)
        self.assertEqual(Post.objects.count(), 0)

    def test_video_rejects_oversized_file(self):
        big = SimpleUploadedFile('big.mp4', MP4_BYTES + (b'\x00' * (25 * 1024 * 1024)), content_type='video/mp4')
        res = self.client.post('/api/posts/create/', {'video': big})
        self.assertEqual(res.status_code, 400)

    def test_image_content_is_sniffed_not_just_named(self):
        spoof = SimpleUploadedFile('photo.jpg', b'<script>alert(1)</script>', content_type='image/jpeg')
        res = self.client.post('/api/posts/create/', {'image': spoof})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Post.objects.count(), 0)

    def test_cannot_attach_image_and_video_together(self):
        res = self.client.post('/api/posts/create/', {
            'content': 'both',
            'image': make_image(),
            'video': SimpleUploadedFile('clip.mp4', MP4_BYTES, content_type='video/mp4'),
        })
        self.assertEqual(res.status_code, 400)

    def test_post_requires_some_content(self):
        self.assertEqual(self.client.post('/api/posts/create/', {'content': '   '}).status_code, 400)


class MediaRangeTests(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media_root)
        self.override.enable()
        self.data = bytes(range(256)) * 4  # 1024 bytes
        import os
        os.makedirs(os.path.join(self.media_root, 'posts'), exist_ok=True)
        with open(os.path.join(self.media_root, 'posts', 'demo.bin'), 'wb') as fh:
            fh.write(self.data)
        with open(os.path.join(os.path.dirname(self.media_root), 'outside-secret.txt'), 'wb') as fh:
            fh.write(b'secret')
        self.client = Client()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def body(self, res):
        return b''.join(res.streaming_content) if getattr(res, 'streaming', False) else res.content

    def test_full_get_advertises_range_support(self):
        res = self.client.get('/media/posts/demo.bin')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res['Accept-Ranges'], 'bytes')
        self.assertEqual(res['Content-Length'], '1024')
        self.assertEqual(self.body(res), self.data)

    def test_partial_range_returns_206_exact_bytes(self):
        res = self.client.get('/media/posts/demo.bin', HTTP_RANGE='bytes=0-99')
        self.assertEqual(res.status_code, 206)
        self.assertEqual(res['Content-Range'], 'bytes 0-99/1024')
        self.assertEqual(res['Accept-Ranges'], 'bytes')
        self.assertEqual(res['Content-Length'], '100')
        self.assertEqual(self.body(res), self.data[:100])

    def test_open_ended_and_suffix_ranges(self):
        res = self.client.get('/media/posts/demo.bin', HTTP_RANGE='bytes=1000-')
        self.assertEqual(res.status_code, 206)
        self.assertEqual(res['Content-Range'], 'bytes 1000-1023/1024')
        self.assertEqual(self.body(res), self.data[1000:])

        res2 = self.client.get('/media/posts/demo.bin', HTTP_RANGE='bytes=-50')
        self.assertEqual(res2.status_code, 206)
        self.assertEqual(res2['Content-Range'], 'bytes 974-1023/1024')
        self.assertEqual(self.body(res2), self.data[-50:])

    def test_range_beyond_end_and_empty_range_return_416(self):
        res = self.client.get('/media/posts/demo.bin', HTTP_RANGE='bytes=5000-6000')
        self.assertEqual(res.status_code, 416)
        self.assertEqual(res['Content-Range'], 'bytes */1024')
        res2 = self.client.get('/media/posts/demo.bin', HTTP_RANGE='bytes=-0')
        self.assertEqual(res2.status_code, 416)

    def test_head_request_has_headers_no_body(self):
        res = self.client.head('/media/posts/demo.bin')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res['Content-Length'], '1024')
        self.assertEqual(self.body(res), b'')

    def test_missing_file_and_traversal_are_404(self):
        self.assertEqual(self.client.get('/media/posts/missing.mp4').status_code, 404)
        res = self.client.get('/media/%2e%2e/outside-secret.txt')
        self.assertEqual(res.status_code, 404)


class FeedFilterPaginationTests(StudioTestBase):
    def test_filters_latest_following_popular(self):
        from social.models import Follow
        p_bob = Post.objects.create(user=self.bob, content='bob post')
        p_alice = Post.objects.create(user=self.alice, content='alice post')
        p_carol = Post.objects.create(user=self.carol, content='carol post')
        Like.objects.create(user=self.alice, post=p_carol)
        Like.objects.create(user=self.bob, post=p_carol)
        Like.objects.create(user=self.alice, post=p_bob)
        Follow.objects.create(follower=self.alice, following=self.bob)
        self.login('alice')

        latest = self.client.get('/api/posts/?filter=latest').json()['posts']
        self.assertEqual([p['id'] for p in latest], [p_carol.id, p_alice.id, p_bob.id])

        following = self.client.get('/api/posts/?filter=following').json()['posts']
        self.assertEqual([p['id'] for p in following], [p_bob.id])

        popular = self.client.get('/api/posts/?filter=popular').json()['posts']
        self.assertEqual(popular[0]['id'], p_carol.id)
        self.assertEqual(popular[0]['likes_count'], 2)
        self.assertEqual(popular[1]['id'], p_bob.id)

        # Unknown filter falls back to latest without crashing.
        fallback = self.client.get('/api/posts/?filter=nope').json()
        self.assertEqual(len(fallback['posts']), 3)

    def test_following_requires_auth_and_excludes_own_posts(self):
        from social.models import Follow
        Post.objects.create(user=self.alice, content='mine')
        Post.objects.create(user=self.bob, content='bobs')
        Follow.objects.create(follower=self.alice, following=self.bob)
        anon = self.client.get('/api/posts/?filter=following').json()
        self.assertEqual(anon['posts'], [])
        self.assertFalse(anon['has_next'])
        self.login('alice')
        ids = [p['id'] for p in self.client.get('/api/posts/?filter=following').json()['posts']]
        self.assertEqual(ids, [Post.objects.get(user=self.bob).id])

    def test_pagination_has_no_duplicates_and_ends_cleanly(self):
        posts = [Post.objects.create(user=self.alice, content=f'post {i}') for i in range(5)]
        page1 = self.client.get('/api/posts/?limit=2&page=1').json()
        page2 = self.client.get('/api/posts/?limit=2&page=2').json()
        page3 = self.client.get('/api/posts/?limit=2&page=3').json()
        page4 = self.client.get('/api/posts/?limit=2&page=4').json()
        self.assertTrue(page1['has_next'])
        self.assertTrue(page2['has_next'])
        self.assertFalse(page3['has_next'])
        self.assertEqual(page4['posts'], [])
        self.assertFalse(page4['has_next'])
        ids = [p['id'] for p in page1['posts'] + page2['posts'] + page3['posts']]
        self.assertEqual(len(ids), 5)
        self.assertEqual(len(set(ids)), 5)
        self.assertEqual(ids, [p.id for p in reversed(posts)])

    def test_limit_is_clamped_and_garbage_input_is_tolerated(self):
        for i in range(25):
            Post.objects.create(user=self.alice, content=f'p{i}')
        res = self.client.get('/api/posts/?limit=999').json()
        self.assertEqual(len(res['posts']), 20)
        self.assertTrue(res['has_next'])
        bad = self.client.get('/api/posts/?limit=abc&page=xyz')
        self.assertEqual(bad.status_code, 200)
        self.assertEqual(bad.json()['page'], 1)


class BookmarkTests(StudioTestBase):
    def test_bookmark_toggle_and_saved_list(self):
        post = Post.objects.create(user=self.alice, content='save me')
        self.assertEqual(self.client.post(f'/api/posts/{post.id}/bookmark/').status_code, 401)
        self.assertEqual(self.client.get('/api/bookmarks/').status_code, 401)

        self.login('bob')
        r1 = self.client.post(f'/api/posts/{post.id}/bookmark/')
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json(), {'ok': True, 'bookmarked': True, 'post_id': post.id})
        self.assertEqual(Bookmark.objects.filter(user=self.bob, post=post).count(), 1)

        saved = self.client.get('/api/bookmarks/').json()
        self.assertEqual([p['id'] for p in saved['posts']], [post.id])
        self.assertTrue(saved['posts'][0]['is_bookmarked'])
        detail = self.client.get(f'/api/posts/{post.id}/').json()
        self.assertTrue(detail['post']['is_bookmarked'])

        # Other users do not see bob's saved posts.
        self.login('carol')
        self.assertEqual(self.client.get('/api/bookmarks/').json()['posts'], [])
        self.assertFalse(self.client.get(f'/api/posts/{post.id}/').json()['post']['is_bookmarked'])

        self.login('bob')
        r2 = self.client.post(f'/api/posts/{post.id}/bookmark/')
        self.assertFalse(r2.json()['bookmarked'])
        self.assertEqual(Bookmark.objects.filter(user=self.bob).count(), 0)
        self.assertEqual(self.client.get('/api/bookmarks/').json()['posts'], [])
        self.assertEqual(self.client.post('/api/posts/99999/bookmark/').status_code, 404)


class NotificationTests(StudioTestBase):
    def test_like_and_unlike_create_and_remove_notification(self):
        post = Post.objects.create(user=self.alice, content='like me')
        self.login('bob')
        self.client.post(f'/api/posts/{post.id}/like/')
        notif = Notification.objects.get(recipient=self.alice, actor=self.bob)
        self.assertEqual(notif.notification_type, 'like')
        self.assertEqual(notif.post_id, post.id)
        self.assertFalse(notif.is_read)

        self.client.post(f'/api/posts/{post.id}/like/')
        self.assertFalse(Notification.objects.filter(recipient=self.alice).exists())

    def test_self_like_and_self_comment_do_not_notify(self):
        post = Post.objects.create(user=self.alice, content='mine')
        self.login('alice')
        self.client.post(f'/api/posts/{post.id}/like/')
        self.client.post(f'/api/posts/{post.id}/comments/create/', data={'content': 'self comment'}, content_type='application/json')
        self.assertEqual(Notification.objects.count(), 0)

    def test_comment_creates_notification_with_preview(self):
        post = Post.objects.create(user=self.alice, content='comment me')
        self.login('bob')
        res = self.client.post(f'/api/posts/{post.id}/comments/create/', data={'content': 'Great shot!'}, content_type='application/json')
        self.assertEqual(res.status_code, 201)
        notif = Notification.objects.get(recipient=self.alice, notification_type='comment')
        self.assertEqual(notif.actor, self.bob)
        self.assertEqual(notif.comment_id, res.json()['comment']['id'])

        self.login('alice')
        data = self.client.get('/api/notifications/').json()
        self.assertEqual(data['unread_count'], 1)
        self.assertEqual(len(data['notifications']), 1)
        n = data['notifications'][0]
        self.assertEqual(n['type'], 'comment')
        self.assertEqual(n['actor']['username'], 'bob')
        self.assertEqual(n['comment_preview'], 'Great shot!')
        self.assertEqual(n['post_id'], post.id)
        self.assertFalse(n['is_read'])

    def test_notifications_are_private_and_read_flow_works(self):
        post = Post.objects.create(user=self.alice, content='p')
        post2 = Post.objects.create(user=self.alice, content='p2')
        Like.objects.create(user=self.bob, post=post)
        Like.objects.create(user=self.carol, post=post2)
        n1 = Notification.objects.create(recipient=self.alice, actor=self.bob, post=post, notification_type='like')
        n2 = Notification.objects.create(recipient=self.alice, actor=self.carol, post=post2, notification_type='like')

        self.assertEqual(self.client.get('/api/notifications/').status_code, 401)
        self.assertEqual(self.client.get('/api/notifications/unread-count/').status_code, 401)
        self.assertEqual(self.client.post(f'/api/notifications/{n1.id}/read/').status_code, 401)

        self.login('bob')
        self.assertEqual(self.client.get('/api/notifications/').json()['notifications'], [])
        # Bob cannot mark Alice's notification as read.
        self.assertEqual(self.client.post(f'/api/notifications/{n1.id}/read/').status_code, 404)

        self.login('alice')
        self.assertEqual(self.client.get('/api/notifications/unread-count/').json()['unread_count'], 2)
        self.assertEqual(self.client.post(f'/api/notifications/{n1.id}/read/').json()['unread_count'], 1)
        n1.refresh_from_db()
        self.assertTrue(n1.is_read)
        self.assertEqual(self.client.get('/api/notifications/').json()['unread_count'], 1)

        all_read = self.client.post('/api/notifications/read-all/').json()
        self.assertEqual(all_read['unread_count'], 0)
        n2.refresh_from_db()
        self.assertTrue(n2.is_read)
        self.assertEqual(self.client.get('/api/notifications/unread-count/').json()['unread_count'], 0)


class SearchTests(StudioTestBase):
    def test_search_matches_username_bio_and_caption(self):
        self.alice.profile.bio = 'Coffee lover and photographer'
        self.alice.profile.save()
        post = Post.objects.create(user=self.bob, content='Best coffee in town')
        self.login('carol')
        res = self.client.get('/api/search/?q=coffee').json()
        self.assertTrue(res['ok'])
        self.assertEqual([u['username'] for u in res['users']], ['alice'])
        self.assertEqual([p['id'] for p in res['posts']], [post.id])
        self.assertIn('is_liked', res['posts'][0])
        self.assertEqual(res['q'], 'coffee')

    def test_search_by_username_empty_query_and_no_match(self):
        Post.objects.create(user=self.alice, content='sunset')
        res = self.client.get('/api/search/?q=ali').json()
        self.assertEqual([u['username'] for u in res['users']], ['alice'])
        self.assertEqual(res['posts'], [])
        self.assertEqual(self.client.get('/api/search/?q=').json(), {'ok': True, 'q': '', 'users': [], 'posts': []})
        none = self.client.get('/api/search/?q=zzzznotfound').json()
        self.assertEqual(none['users'], [])
        self.assertEqual(none['posts'], [])


class ReportTests(StudioTestBase):
    def test_report_requires_auth(self):
        post = Post.objects.create(user=self.alice, content='x')
        res = self.client.post('/api/reports/', data={'target_type': 'post', 'target_id': post.id, 'reason': 'spam'}, content_type='application/json')
        self.assertEqual(res.status_code, 401)
        self.assertEqual(Report.objects.count(), 0)

    def test_reports_for_post_comment_and_user(self):
        post = Post.objects.create(user=self.alice, content='reported')
        comment = Comment.objects.create(user=self.alice, post=post, content='rude')
        self.login('bob')
        r1 = self.client.post('/api/reports/', data={'target_type': 'post', 'target_id': post.id, 'reason': 'spam', 'description': 'Looks like spam'}, content_type='application/json')
        self.assertEqual(r1.status_code, 201)
        rep1 = Report.objects.get(pk=r1.json()['report_id'])
        self.assertEqual(rep1.reporter, self.bob)
        self.assertEqual(rep1.post, post)
        self.assertEqual(rep1.reported_user, self.alice)
        self.assertEqual(rep1.status, 'open')

        r2 = self.client.post('/api/reports/', data={'target_type': 'comment', 'target_id': comment.id, 'reason': 'harassment'}, content_type='application/json')
        self.assertEqual(r2.status_code, 201)
        self.assertEqual(Report.objects.get(pk=r2.json()['report_id']).comment, comment)

        r3 = self.client.post('/api/reports/', data={'target_type': 'user', 'target_id': 'ALICE', 'reason': 'other'}, content_type='application/json')
        self.assertEqual(r3.status_code, 201)
        self.assertEqual(Report.objects.get(pk=r3.json()['report_id']).reported_user, self.alice)
        self.assertEqual(Report.objects.count(), 3)

    def test_report_validation_and_private_payload(self):
        post = Post.objects.create(user=self.alice, content='reported')
        self.login('bob')
        bad_reason = self.client.post('/api/reports/', data={'target_type': 'post', 'target_id': post.id, 'reason': 'boring'}, content_type='application/json')
        self.assertEqual(bad_reason.status_code, 400)
        bad_type = self.client.post('/api/reports/', data={'target_type': 'planet', 'target_id': 1, 'reason': 'spam'}, content_type='application/json')
        self.assertEqual(bad_type.status_code, 400)
        missing = self.client.post('/api/reports/', data={'target_type': 'post', 'target_id': 99999, 'reason': 'spam'}, content_type='application/json')
        self.assertEqual(missing.status_code, 404)
        long_desc = self.client.post('/api/reports/', data={'target_type': 'user', 'target_id': 'alice', 'reason': 'spam', 'description': 'x' * 501}, content_type='application/json')
        self.assertEqual(long_desc.status_code, 400)
        self.assertEqual(Report.objects.count(), 0)

        ok = self.client.post('/api/reports/', data={'target_type': 'post', 'target_id': post.id, 'reason': 'spam', 'description': 'private note'}, content_type='application/json')
        self.assertEqual(ok.status_code, 201)
        self.assertNotIn('description', ok.json())
        self.assertNotIn('reports', self.client.get(f'/api/posts/{post.id}/').json())
        self.assertNotIn('reports', self.client.get('/api/notifications/').json())


class PostPermissionAndCleanupTests(StudioTestBase):
    def setUp(self):
        super().setUp()
        self.media_root = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media_root)
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def test_update_permissions_and_cleanup_on_delete(self):
        post = Post.objects.create(user=self.alice, content='original')
        self.assertEqual(self.client.post(f'/api/posts/{post.id}/update/', {'content': 'x'}).status_code, 401)
        self.login('bob')
        res = self.client.post(f'/api/posts/{post.id}/update/', {'content': 'hacked'})
        self.assertEqual(res.status_code, 403)
        post.refresh_from_db()
        self.assertEqual(post.content, 'original')

        self.login('alice')
        img = make_image()
        r = self.client.post('/api/posts/create/', {'content': 'with img', 'image': img})
        self.assertEqual(r.status_code, 201)
        pid = r.json()['post']['id']
        post = Post.objects.get(pk=pid)
        first_file = post.image.path
        import os
        self.assertTrue(os.path.isfile(first_file))

        # Replace the image: old file is removed, new one kept, row never points to a missing file.
        r2 = self.client.post(f'/api/posts/{pid}/update/', {'content': 'edited', 'image': make_image('second.png', color='blue')})
        self.assertEqual(r2.status_code, 200)
        post.refresh_from_db()
        self.assertEqual(post.content, 'edited')
        self.assertFalse(os.path.exists(first_file))
        second_file = post.image.path
        self.assertTrue(os.path.isfile(second_file))

        # Deleting the post removes its media too.
        r3 = self.client.delete(f'/api/posts/{pid}/delete/')
        self.assertEqual(r3.status_code, 200)
        self.assertFalse(os.path.exists(second_file))
        self.assertEqual(Bookmark.objects.filter(post_id=pid).count(), 0)

    def test_update_validation_and_remove_media(self):
        post = Post.objects.create(user=self.alice, content='keep')
        self.login('alice')
        self.assertEqual(self.client.post(f'/api/posts/{post.id}/update/', {'content': ''}).status_code, 400)
        self.assertEqual(self.client.post(f'/api/posts/{post.id}/update/', {'content': 'x' * 2201}).status_code, 400)
        r = self.client.post('/api/posts/create/', {'content': 'only image', 'image': make_image()})
        pid = r.json()['post']['id']
        post = Post.objects.get(pk=pid)
        import os
        path = post.image.path
        r2 = self.client.post(f'/api/posts/{pid}/update/', {'content': '', 'remove_image': '1'})
        self.assertEqual(r2.status_code, 400)  # no text and no media left -> rejected
        r3 = self.client.post(f'/api/posts/{pid}/update/', {'content': 'text now', 'remove_image': '1'})
        self.assertEqual(r3.status_code, 200)
        post.refresh_from_db()
        self.assertEqual(post.media_type, 'none')
        self.assertFalse(os.path.exists(path))
