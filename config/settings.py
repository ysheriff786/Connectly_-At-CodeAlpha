"""
Django settings for Connectly.
"""
from pathlib import Path
import os
import sys

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY', 'django-insecure-dev-only-change-me')
DEBUG = os.environ.get('DJANGO_DEBUG', 'True').lower() == 'true'
ALLOWED_HOSTS = [h.strip() for h in os.environ.get('DJANGO_ALLOWED_HOSTS', '127.0.0.1,localhost').split(',') if h.strip()]
RENDER_EXTERNAL_HOSTNAME = os.environ.get('RENDER_EXTERNAL_HOSTNAME', '').strip()
if RENDER_EXTERNAL_HOSTNAME and RENDER_EXTERNAL_HOSTNAME not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)
# Render subdomains (safe default; explicit DJANGO_ALLOWED_HOSTS still recommended)
if os.environ.get('RENDER'):
    for h in ['.onrender.com']:
        if h not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(h)
if DEBUG:
    for h in ['testserver','127.0.0.1','localhost']:
        if h not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(h)

CSRF_TRUSTED_ORIGINS = [o.strip() for o in os.environ.get('DJANGO_CSRF_TRUSTED_ORIGINS', '').split(',') if o.strip()]
if RENDER_EXTERNAL_HOSTNAME:
    origin = f'https://{RENDER_EXTERNAL_HOSTNAME}'
    if origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(origin)
# Optional explicit extra origin for custom domains / Render URL
_extra_origin = os.environ.get('RENDER_EXTERNAL_URL', '').strip()
if _extra_origin and _extra_origin not in CSRF_TRUSTED_ORIGINS:
    CSRF_TRUSTED_ORIGINS.append(_extra_origin)
_vercel_url = os.environ.get('VERCEL_URL', '').strip()
if _vercel_url:
    _v_origin = f'https://{_vercel_url}'
    if _v_origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(_v_origin)
_vercel_prod = os.environ.get('VERCEL_PROJECT_PRODUCTION_URL', '').strip()
if _vercel_prod:
    _vp_origin = f'https://{_vercel_prod}'
    if _vp_origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(_vp_origin)

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'accounts',
    'posts',
    'social',
    'stories',
    'messaging',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    }
}

DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
if DATABASE_URL:
    import dj_database_url
    DATABASES['default'] = dj_database_url.config(default=DATABASE_URL, conn_max_age=600, ssl_require=not DEBUG)

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATICFILES_DIRS = [BASE_DIR / 'static']
_default_static_root = '/tmp/staticfiles' if os.environ.get('VERCEL') else str(BASE_DIR / 'staticfiles')
STATIC_ROOT = Path(os.environ.get('STATIC_ROOT', _default_static_root))

# Media/storage:
# - Local dev (default): filesystem + /media/ served by config.media.serve_media
# - Vercel: DB-backed storage (existing, preserved)
# - Render/prod with R2: S3-compatible Cloudflare R2 for uploaded media only
USE_R2_MEDIA = bool(os.environ.get('R2_BUCKET_NAME', '').strip())
R2_ACCESS_KEY_ID = os.environ.get('R2_ACCESS_KEY_ID', '').strip()
R2_SECRET_ACCESS_KEY = os.environ.get('R2_SECRET_ACCESS_KEY', '').strip()
R2_ENDPOINT_URL = os.environ.get('R2_ENDPOINT_URL', '').strip()  # e.g. https://<accountid>.r2.cloudflarestorage.com
R2_PUBLIC_MEDIA_URL = os.environ.get('R2_PUBLIC_MEDIA_URL', '').strip().rstrip('/')  # e.g. https://pub-xxx.r2.dev or https://media.example.com

if USE_R2_MEDIA:
    _default_backend = 'storages.backends.s3.S3Storage'
    _default_options = {
        'access_key': R2_ACCESS_KEY_ID,
        'secret_key': R2_SECRET_ACCESS_KEY,
        'bucket_name': os.environ.get('R2_BUCKET_NAME', '').strip(),
        'endpoint_url': R2_ENDPOINT_URL,
        'region_name': os.environ.get('R2_REGION_NAME', 'auto'),
        'signature_version': 's3v4',
        'default_acl': None,  # R2 uses bucket/public config; do not force ACLs
        'file_overwrite': False,
        'querystring_auth': False,
    }
    STORAGES = {
        'default': {'BACKEND': _default_backend, 'OPTIONS': _default_options},
        'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage'},
    }
    MEDIA_URL = (R2_PUBLIC_MEDIA_URL + '/') if R2_PUBLIC_MEDIA_URL else '/media/'
    MEDIA_ROOT = BASE_DIR / 'media'  # unused by R2, kept for local fallback/tools
elif os.environ.get('VERCEL'):
    STORAGES = {
        'default': {'BACKEND': 'config.storage.DatabaseStorage'},
        'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage'},
    }
    MEDIA_URL = '/media/'
    MEDIA_ROOT = BASE_DIR / 'media'
else:
    STORAGES = {
        'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
        'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage'},
    }
    MEDIA_URL = '/media/'
    MEDIA_ROOT = BASE_DIR / 'media'

# On Vercel serverless there is no collectstatic build step; serve from app static dirs.
if os.environ.get('VERCEL'):
    WHITENOISE_USE_FINDERS = True
    WHITENOISE_AUTOREFRESH = False

LOGIN_URL = '/login/'
LOGIN_REDIRECT_URL = '/'
LOGOUT_REDIRECT_URL = '/login/'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Upload limits (keep free-tier safe; override via env if needed)
MAX_IMAGE_UPLOAD_MB = int(os.environ.get('MAX_IMAGE_UPLOAD_MB', '5'))
MAX_VIDEO_UPLOAD_MB = int(os.environ.get('MAX_VIDEO_UPLOAD_MB', '25'))
MAX_IMAGE_UPLOAD_BYTES = MAX_IMAGE_UPLOAD_MB * 1024 * 1024
MAX_VIDEO_UPLOAD_BYTES = MAX_VIDEO_UPLOAD_MB * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = MAX_VIDEO_UPLOAD_BYTES
FILE_UPLOAD_MAX_MEMORY_SIZE = MAX_VIDEO_UPLOAD_BYTES

# Production hardening (Render HTTPS). Safe defaults for local dev (DEBUG=True).
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = os.environ.get('DJANGO_SECURE_SSL_REDIRECT', 'True').lower() == 'true'
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = 'same-origin'
    X_FRAME_OPTIONS = 'DENY'
    SECURE_HSTS_SECONDS = int(os.environ.get('DJANGO_SECURE_HSTS_SECONDS', '0'))  # set >0 only after HTTPS is confirmed
    SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_HSTS_SECONDS > 0
    SECURE_HSTS_PRELOAD = False

SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = False
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'
CSRF_TRUSTED_ORIGINS = [o.strip() for o in os.environ.get('CSRF_TRUSTED_ORIGINS', '').split(',') if o.strip()]
if RENDER_EXTERNAL_HOSTNAME:
    CSRF_TRUSTED_ORIGINS.append(f'https://{RENDER_EXTERNAL_HOSTNAME}')

if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = 'DENY'
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')

# Keep the test suite fast; real password hashing stays untouched elsewhere.
if len(sys.argv) > 1 and sys.argv[1] == 'test':
    PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
