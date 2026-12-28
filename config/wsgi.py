"""
WSGI config for config project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/wsgi/
"""

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

application = get_wsgi_application()
app = application

# Vercel serverless: collect static files to /tmp at cold start.
if os.environ.get('VERCEL'):
    try:
        from django.conf import settings
        static_root = str(settings.STATIC_ROOT)
        if not os.path.exists(os.path.join(static_root, 'css', 'app.css')):
            os.makedirs(static_root, exist_ok=True)
            from django.core.management import call_command
            call_command('collectstatic', interactive=False, verbosity=0)
        # Ensure DB schema exists on fresh serverless/Neon deployments.
        if os.environ.get('DATABASE_URL'):
            from django.core.management import call_command
            call_command('migrate', interactive=False, verbosity=0, run_syncdb=True)
    except Exception:
        pass

