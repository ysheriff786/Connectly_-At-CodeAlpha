import os
import shutil
import tempfile
from io import BytesIO

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image

from .models import StoredMedia
from stories.models import Story

DB_STORAGES = {
    'default': {'BACKEND': 'config.storage.DatabaseStorage'},
    'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage'},
}


def make_png():
    buf = BytesIO()
    Image.new('RGB', (20, 20), color='blue').save(buf, format='PNG')
    return buf.getvalue()


@override_settings(
    STORAGES=DB_STORAGES,
    PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'],
)
class DatabaseStorageTests(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media_root)
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def test_story_upload_is_stored_in_db_and_served(self):
        User.objects.create_user(username='dbuser', email='db@example.com', password='StrongPass123')
        self.client.login(username='dbuser', password='StrongPass123')
        image = make_png()
        res = self.client.post(
            '/api/stories/create/',
            {'media': SimpleUploadedFile('pic.png', image, content_type='image/png')},
        )
        self.assertEqual(res.status_code, 201)
        story = Story.objects.get(pk=res.json()['story']['id'])
        self.assertFalse(os.path.exists(os.path.join(self.media_root, story.media.name)))
        self.assertTrue(StoredMedia.objects.filter(name=story.media.name).exists())

        url = res.json()['story']['media_url']
        media = self.client.get(url)
        self.assertEqual(media.status_code, 200)
        self.assertEqual(b''.join(media.streaming_content), image)

        partial = self.client.get(url, HTTP_RANGE='bytes=0-9')
        self.assertEqual(partial.status_code, 206)
        self.assertEqual(b''.join(partial.streaming_content), image[:10])
        self.assertEqual(partial['Content-Range'], f'bytes 0-9/{len(image)}')

        self.assertEqual(self.client.delete(f'/api/stories/{story.id}/').status_code, 200)
        self.assertFalse(StoredMedia.objects.filter(name=story.media.name).exists())
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_bundled_media_files_still_serve_as_fallback(self):
        os.makedirs(os.path.join(self.media_root, 'posts', 'user_1'), exist_ok=True)
        with open(os.path.join(self.media_root, 'posts', 'user_1', 'bundled.jpg'), 'wb') as fh:
            fh.write(b'bundled-bytes')
        res = self.client.get('/media/posts/user_1/bundled.jpg')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(b''.join(res.streaming_content), b'bundled-bytes')
        self.assertEqual(self.client.get('/media/../settings.py').status_code, 404)
