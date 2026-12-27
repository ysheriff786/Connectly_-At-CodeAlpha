import os
import shutil
import tempfile
from datetime import timedelta
from io import BytesIO

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from PIL import Image

from .models import Story, StoryView

PASSWORD = 'StrongPass123'
MP4_BYTES = b'\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2' + (b'\x00' * 64)


def make_image(name='pic.png', color='green', fmt='PNG', content_type='image/png'):
    buf = BytesIO()
    Image.new('RGB', (40, 40), color=color).save(buf, format=fmt)
    return SimpleUploadedFile(name, buf.getvalue(), content_type=content_type)


@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class StoryTestBase(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media_root)
        self.override.enable()
        self.client = Client()
        self.sheriff = User.objects.create_user(username='sheriff', email='s@example.com', password=PASSWORD)
        self.admin = User.objects.create_user(username='admin', email='ad@example.com', password=PASSWORD)
        self.hari = User.objects.create_user(username='hari', email='h@example.com', password=PASSWORD)
        self.zodo = User.objects.create_user(username='zodo', email='z@example.com', password=PASSWORD)

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def login(self, username):
        self.client.login(username=username, password=PASSWORD)

    def create_image_story(self, username='sheriff', caption='hello'):
        self.login(username)
        res = self.client.post('/api/stories/create/', {'media': make_image(), 'caption': caption})
        return res

    def get_json(self, url):
        return self.client.get(url)


class StoryAuthTests(StoryTestBase):
    def test_endpoints_require_authentication(self):
        image = make_image()
        story = Story.objects.create(author=self.sheriff, media=image, media_type=Story.MEDIA_IMAGE)
        self.assertEqual(self.client.get('/api/stories/').status_code, 401)
        self.assertEqual(self.client.get(f'/api/stories/{story.id}/').status_code, 401)
        self.assertEqual(self.client.post('/api/stories/create/', {'media': make_image()}).status_code, 401)
        self.assertEqual(self.client.post(f'/api/stories/{story.id}/view/').status_code, 401)
        self.assertEqual(self.client.get(f'/api/stories/{story.id}/viewers/').status_code, 401)
        self.assertEqual(self.client.delete(f'/api/stories/{story.id}/').status_code, 401)
        self.assertEqual(self.client.delete(f'/api/stories/{story.id}/delete/').status_code, 401)
        self.assertEqual(Story.objects.count(), 1)


class StoryUploadTests(StoryTestBase):
    def test_upload_image_story_and_list_for_other_user(self):
        res = self.create_image_story('sheriff', '  sunset  ')
        self.assertEqual(res.status_code, 201)
        data = res.json()
        story = data['story']
        self.assertEqual(story['media_type'], 'image')
        self.assertEqual(story['caption'], 'sunset')
        self.assertTrue(story['is_owner'])
        self.assertEqual(story['viewers_count'], 0)
        self.assertFalse(story['is_viewed'])
        obj = Story.objects.get(pk=story['id'])
        self.assertTrue(obj.media.name.startswith(f'stories/user_{self.sheriff.id}/'))
        self.assertTrue(os.path.exists(os.path.join(self.media_root, obj.media.name)))
        self.assertAlmostEqual(
            (obj.expires_at - obj.created_at).total_seconds(), 24 * 3600, delta=10
        )

        self.login('hari')
        listing = self.get_json('/api/stories/').json()
        rows = [s for s in listing['stories'] if s['id'] == story['id']]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['author']['username'], 'sheriff')
        self.assertFalse(rows[0]['is_owner'])
        self.assertFalse(rows[0]['is_viewed'])
        self.assertEqual(rows[0]['media_url'], story['media_url'])

    def test_upload_video_story(self):
        self.login('admin')
        video = SimpleUploadedFile('clip.mp4', MP4_BYTES, content_type='video/mp4')
        res = self.client.post('/api/stories/create/', {'media': video, 'caption': 'reel'})
        self.assertEqual(res.status_code, 201)
        story = res.json()['story']
        self.assertEqual(story['media_type'], 'video')
        obj = Story.objects.get(pk=story['id'])
        self.assertTrue(obj.media.name.endswith('.mp4'))
        self.assertTrue(os.path.exists(os.path.join(self.media_root, obj.media.name)))

    def test_rejects_invalid_or_missing_media_and_cleans_nothing(self):
        self.login('sheriff')
        cases = [
            {},
            {'media': SimpleUploadedFile('notes.txt', b'hello', content_type='text/plain')},
            {'media': SimpleUploadedFile('fake.png', b'not an image', content_type='image/png')},
            {'media': SimpleUploadedFile('photo.jpg', b'<script>alert(1)</script>', content_type='image/jpeg')},
            {'media': SimpleUploadedFile('fake.mp4', b'this is not video', content_type='video/mp4')},
            {'media': SimpleUploadedFile('clip.exe', MP4_BYTES, content_type='video/mp4')},
            {'media': SimpleUploadedFile('clip.mp4', MP4_BYTES, content_type='application/octet-stream')},
            {'media': make_image(), 'caption': 'x' * 221},
        ]
        for data in cases:
            res = self.client.post('/api/stories/create/', data)
            self.assertEqual(res.status_code, 400, msg=str(data.keys()))
            self.assertIn('error', res.json())
        self.assertEqual(Story.objects.count(), 0)
        self.assertFalse(os.path.exists(os.path.join(self.media_root, 'stories')) and os.listdir(
            os.path.join(self.media_root, 'stories')
        ))

    def test_uploaded_file_name_is_cleaned(self):
        self.login('sheriff')
        img = make_image(name='../../evil name (1).png')
        res = self.client.post('/api/stories/create/', {'media': img})
        self.assertEqual(res.status_code, 201)
        obj = Story.objects.get(pk=res.json()['story']['id'])
        self.assertNotIn('..', obj.media.name)
        self.assertNotIn(' ', obj.media.name)
        self.assertTrue(obj.media.name.startswith(f'stories/user_{self.sheriff.id}/'))


class StoryExpiryTests(StoryTestBase):
    def test_expired_story_is_hidden_from_listing_detail_view_and_viewers(self):
        res = self.create_image_story('sheriff')
        story_id = res.json()['story']['id']
        Story.objects.filter(pk=story_id).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.login('hari')
        self.assertEqual(self.client.get('/api/stories/').json()['stories'], [])
        self.assertEqual(self.client.get(f'/api/stories/{story_id}/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/stories/{story_id}/view/').status_code, 404)
        self.login('sheriff')
        self.assertEqual(self.client.get(f'/api/stories/{story_id}/viewers/').status_code, 404)
        self.assertEqual(Story.objects.filter(pk=story_id).count(), 1)

    def test_future_story_is_active(self):
        res = self.create_image_story('sheriff')
        story_id = res.json()['story']['id']
        self.login('hari')
        self.assertEqual(len(self.client.get('/api/stories/').json()['stories']), 1)
        self.assertEqual(self.client.get(f'/api/stories/{story_id}/').status_code, 200)


class StoryViewTests(StoryTestBase):
    def test_views_are_unique_per_viewer_and_visible_to_owner_only(self):
        story_id = self.create_image_story('sheriff').json()['story']['id']

        self.login('hari')
        first = self.client.post(f'/api/stories/{story_id}/view/').json()
        second = self.client.post(f'/api/stories/{story_id}/view/').json()
        self.assertEqual(first['viewers_count'], 1)
        self.assertEqual(second['viewers_count'], 1)
        self.assertEqual(StoryView.objects.filter(story_id=story_id).count(), 1)
        self.assertTrue(self.client.get(f'/api/stories/{story_id}/').json()['story']['is_viewed'])
        self.assertEqual(self.client.get(f'/api/stories/{story_id}/viewers/').status_code, 403)

        self.login('zodo')
        self.assertFalse(self.client.get(f'/api/stories/{story_id}/').json()['story']['is_viewed'])
        third = self.client.post(f'/api/stories/{story_id}/view/').json()
        self.assertEqual(third['viewers_count'], 2)
        self.assertEqual(self.client.get(f'/api/stories/{story_id}/viewers/').status_code, 403)

        self.login('sheriff')
        detail = self.client.get(f'/api/stories/{story_id}/').json()['story']
        self.assertEqual(detail['viewers_count'], 2)
        self.assertFalse(detail['is_viewed'])
        viewers = self.client.get(f'/api/stories/{story_id}/viewers/').json()
        self.assertEqual(viewers['viewers_count'], 2)
        self.assertEqual({v['username'] for v in viewers['viewers']}, {'hari', 'zodo'})
        self.assertTrue(all(v['viewed_at'] for v in viewers['viewers']))

    def test_view_does_not_leak_between_stories(self):
        s1 = self.create_image_story('sheriff', 'one').json()['story']['id']
        s2 = self.create_image_story('admin', 'two').json()['story']['id']
        self.login('hari')
        self.client.post(f'/api/stories/{s1}/view/')
        rows = {s['id']: s for s in self.client.get('/api/stories/').json()['stories']}
        self.assertTrue(rows[s1]['is_viewed'])
        self.assertFalse(rows[s2]['is_viewed'])
        self.assertEqual(rows[s2]['viewers_count'], 0)


class StoryDeleteTests(StoryTestBase):
    def test_only_owner_can_delete_and_file_is_removed(self):
        story_id = self.create_image_story('sheriff').json()['story']['id']
        StoryView.objects.create(story_id=story_id, viewer=self.hari)
        obj = Story.objects.get(pk=story_id)
        path = os.path.join(self.media_root, obj.media.name)

        self.login('hari')
        self.assertEqual(self.client.delete(f'/api/stories/{story_id}/').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/stories/{story_id}/delete/').status_code, 403)
        self.assertEqual(Story.objects.filter(pk=story_id).count(), 1)
        self.assertTrue(os.path.exists(path))

        self.login('sheriff')
        self.assertEqual(self.client.delete(f'/api/stories/{story_id}/').status_code, 200)
        self.assertEqual(Story.objects.filter(pk=story_id).count(), 0)
        self.assertEqual(StoryView.objects.filter(story_id=story_id).count(), 0)
        self.assertFalse(os.path.exists(path))
        self.assertEqual(self.client.delete(f'/api/stories/{story_id}/').status_code, 404)

    def test_delete_via_delete_route(self):
        story_id = self.create_image_story('admin').json()['story']['id']
        self.login('admin')
        self.assertEqual(self.client.delete(f'/api/stories/{story_id}/delete/').status_code, 200)
        self.assertFalse(Story.objects.filter(pk=story_id).exists())


class StoryScenarioTests(StoryTestBase):
    def test_four_user_isolation_and_persistence(self):
        self.sheriff_story = self.create_image_story('sheriff', 's').json()['story']['id']
        self.login('admin')
        self.client.post('/api/stories/create/', {'media': make_image('a.png'), 'caption': 'a'})
        self.login('hari')
        self.client.post('/api/stories/create/', {'media': make_image('h.png'), 'caption': 'h'})
        self.login('zodo')
        zodo_res = self.client.post('/api/stories/create/', {'media': make_image('z.png'), 'caption': 'z'})
        zodo_story = zodo_res.json()['story']['id']

        # zodo views sheriff's story only.
        self.client.post(f'/api/stories/{self.sheriff_story}/view/')
        self.login('sheriff')
        rows = self.client.get('/api/stories/').json()['stories']
        by_author = {s['author']['username']: s for s in rows}
        self.assertEqual(set(by_author), {'sheriff', 'admin', 'hari', 'zodo'})
        self.assertEqual(by_author['sheriff']['viewers_count'], 1)
        self.assertEqual(by_author['admin']['viewers_count'], 0)
        self.assertEqual(by_author['hari']['viewers_count'], 0)
        self.assertEqual(by_author['zodo']['viewers_count'], 0)
        self.assertTrue(by_author['sheriff']['is_owner'])
        self.assertFalse(by_author['admin']['is_owner'])

        # zodo deletes own story; sheriff's story and views remain.
        self.login('zodo')
        self.assertEqual(self.client.delete(f'/api/stories/{zodo_story}/').status_code, 200)
        self.login('sheriff')
        remaining = self.client.get('/api/stories/').json()['stories']
        self.assertEqual({s['author']['username'] for s in remaining}, {'sheriff', 'admin', 'hari'})
        detail = self.client.get(f'/api/stories/{self.sheriff_story}/').json()['story']
        self.assertEqual(detail['caption'], 's')
        self.assertEqual(detail['viewers_count'], 1)

    def test_csrf_enforced_for_story_create(self):
        csrf_client = Client(enforce_csrf_checks=True)
        self.assertTrue(csrf_client.login(username='sheriff', password=PASSWORD))
        csrf_client.get('/messages/')  # @ensure_csrf_cookie sets csrftoken
        token = csrf_client.cookies['csrftoken'].value
        denied = csrf_client.post('/api/stories/create/', {'media': make_image()})
        self.assertEqual(denied.status_code, 403)
        allowed = csrf_client.post(
            '/api/stories/create/', {'media': make_image()}, HTTP_X_CSRFTOKEN=token
        )
        self.assertEqual(allowed.status_code, 201)
        self.assertEqual(Story.objects.count(), 1)
