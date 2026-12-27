"""Database-backed media storage for Vercel's read-only serverless filesystem."""
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import Storage


class DatabaseStorage(Storage):
    def _model(self):
        from accounts.models import StoredMedia
        return StoredMedia

    def _open(self, name, mode='rb'):
        row = self._model().objects.filter(name=name).first()
        if row is None:
            raise FileNotFoundError(name)
        return ContentFile(bytes(row.data), name=row.name)

    def _save(self, name, content):
        if hasattr(content, 'seek'):
            content.seek(0)
        data = b''.join(content.chunks())
        self._model().objects.update_or_create(
            name=name, defaults={'data': data, 'size': len(data)}
        )
        return name

    def delete(self, name):
        self._model().objects.filter(name=name).delete()

    def exists(self, name):
        return self._model().objects.filter(name=name).exists()

    def size(self, name):
        size = self._model().objects.filter(name=name).values_list('size', flat=True).first()
        if size is None:
            raise FileNotFoundError(name)
        return size

    def url(self, name):
        return f'{settings.MEDIA_URL}{name}'
