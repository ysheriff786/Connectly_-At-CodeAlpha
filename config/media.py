"""Range-aware media serving for local development and simple deployments.

Django's static media helper ignores HTTP Range requests and always answers
200 with the whole file. Browsers need 206 Partial Content + Accept-Ranges to
seek reliably inside large videos. This view supports single byte ranges,
HEAD, and safe path resolution under MEDIA_ROOT.
"""
import mimetypes
import os
import re

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.core.files.storage import default_storage
from django.http import Http404, HttpResponse, StreamingHttpResponse
from django.utils._os import safe_join
from django.views.decorators.http import require_http_methods

RANGE_RE = re.compile(r'^bytes=(\d*)-(\d*)$')
CHUNK_SIZE = 64 * 1024
INLINE_TYPES = ('video/', 'image/', 'audio/', 'application/pdf')


def _parse_range(header, size):
    """Return (start, end) inclusive, or None to ignore, or 'invalid'."""
    if not header:
        return None
    match = RANGE_RE.match(header.strip())
    if not match:
        return None  # multi-range or malformed: serve the full file
    first, last = match.groups()
    if first == '' and last == '':
        return 'invalid'
    if first == '':
        suffix = int(last)
        if suffix == 0:
            return 'invalid'
        start = max(size - suffix, 0)
        end = size - 1
    else:
        start = int(first)
        end = int(last) if last != '' else size - 1
        if start >= size:
            return 'invalid'
        end = min(end, size - 1)
        if end < start:
            return 'invalid'
    return start, end


def _local_file(path):
    try:
        fullpath = safe_join(str(settings.MEDIA_ROOT), path)
    except SuspiciousFileOperation:
        return None
    return fullpath if fullpath and os.path.isfile(fullpath) else None


def _open_media(path):
    try:
        return default_storage.open(path, 'rb')
    except (FileNotFoundError, OSError, SuspiciousFileOperation):
        fullpath = _local_file(path)
        if fullpath:
            return open(fullpath, 'rb')
        raise Http404('Media not found')


@require_http_methods(['GET', 'HEAD'])
def serve_media(request, path):
    try:
        size = default_storage.size(path)
    except (FileNotFoundError, OSError, SuspiciousFileOperation):
        fullpath = _local_file(path)
        if not fullpath:
            raise Http404('Media not found')
        size = os.path.getsize(fullpath)
    content_type = mimetypes.guess_type(path)[0] or 'application/octet-stream'
    filename = os.path.basename(path).replace('"', '').replace('\r', '').replace('\n', '')
    disposition = 'inline' if content_type.startswith(INLINE_TYPES) else 'attachment'

    byte_range = _parse_range(request.headers.get('Range'), size)
    if byte_range == 'invalid':
        response = HttpResponse(status=416)
        response['Content-Range'] = f'bytes */{size}'
        response['Accept-Ranges'] = 'bytes'
        return response

    if byte_range:
        start, end = byte_range
        status = 206
    else:
        start, end = 0, size - 1
        status = 200
    length = max(end - start + 1, 0)

    def stream():
        with _open_media(path) as fh:
            fh.seek(start)
            remaining = length
            while remaining > 0:
                chunk = fh.read(min(CHUNK_SIZE, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    response = StreamingHttpResponse(stream(), status=status, content_type=content_type)
    response['Content-Length'] = str(length)
    response['Accept-Ranges'] = 'bytes'
    response['Content-Disposition'] = f'{disposition}; filename="{filename}"'
    response['X-Content-Type-Options'] = 'nosniff'
    if status == 206:
        response['Content-Range'] = f'bytes {start}-{end}/{size}'
    if request.method == 'HEAD':
        # Headers only; do not stream the body.
        response = HttpResponse(status=status, content_type=content_type)
        response['Content-Length'] = str(length)
        response['Accept-Ranges'] = 'bytes'
        response['Content-Disposition'] = f'{disposition}; filename="{filename}"'
        if status == 206:
            response['Content-Range'] = f'bytes {start}-{end}/{size}'
    return response
