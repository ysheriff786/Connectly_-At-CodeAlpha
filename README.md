# Connectly (Mini Insta)

Connectly is a Django-based mini social media application built with templates, Vanilla JS, and SQLite. It implements core social features using the Django framework.

## Project Structure

The project follows a standard Django layout:

```
connectly/
├── manage.py                                        # Django CLI entry point
├── requirements.txt                                # Python dependencies
├── config/                                          # Project configuration
│   ├── settings.py                                 # Settings (DB, static, env vars)
│   ├── urls.py                                     # URL routing
│   ├── wsgi.py                                     # WSGI entry point
│   └── asgi.py                                     # ASGI entry point
├── accounts/                                       # Auth, profiles, admin
│   ├── models.py                                   # User, Profile models
│   ├── views.py                                    # Auth views, admin dashboard
│   └── urls.py                                     # Account URLs
├── posts/                                          # Posts, comments, likes
│   ├── models.py                                   # Post, Comment, Like, Report models
│   ├── views.py                                    # API endpoints for posts
│   └── urls.py                                     # Post URLs
├── social/                                         # Follow system
│   ├── models.py                                   # Follow model
│   └── views.py                                    # Follow/unfollow APIs
├── templates/                                      # Django HTML templates
│   ├── base.html                                   # Global shell/nav/mobile nav
│   ├── index.html                                  # Landing page (authenticated redirect)
│   ├── login.html                                  # Login/registration
│   ├── register.html                               # User registration
│   ├── feed.html                                   # Posts feed
│   ├── profile.html                                # User profile page
│   ├── post_detail.html                            # Individual post view
│   ├── settings.html                               # User settings
│   ├── admin_dashboard.html                        # Staff admin dashboard
│   ├── reels.html                                  # Video posts page
│   ├── messages.html                               # Messages UI shell
│   ├── discover.html                               # Discover page
│   ├── saved.html                                  # Saved posts
│   ├── notifications.html                          # Notifications
│   └── partials/                                   # Template partials
├── static/                                         # Frontend assets
│   ├── css/app.css                                 # Main UI styling (dark mode, video player, mobile, admin/landing fixes)
│   ├── js/app.js                                   # Feed/profile/post rendering and UI behavior
│   ├── js/api.js                                   # API helper functions
│   ├── images/default-avatar.svg                   # Default user avatar
│   └── images/favicon.svg                          # Site favicon
├── media/                                          # User uploaded files (runtime, do not commit)
├── db.sqlite3                                      # Local development database
├── .env                                            # Environment variables (gitignored)
└── .env.example                                    # Example env config
```

## How It Works

**Core Stack:**
- **Backend:** Python 3 + Django (latest LTS) with Django ORM
- **Frontend:** Django templates + HTML + CSS + Vanilla JavaScript (no React/Next)
- **Database:** SQLite 3 (local development); Postgres supported via `DATABASE_URL` env var
- **Auth:** Django session authentication + CSRF protection
- **Media:** Django `MEDIA_ROOT`/`MEDIA_URL` for user uploads (local `media/` folder)

**Key Features:**
1. **Auth:** Register, login, logout with `sheriff`/`pass12345678` local credentials
2. **Profiles:** Avatar, bio editing; profile page at `/u/<username>/`
3. **Posts:** Create text/image/video posts (max 2200 chars); `/feed/` lists posts
4. **Interactions:** Like, comment, bookmark/save; comment/delete ownership checks
5. **Follow:** Follow/unfollow users; follower/following counts
6. **Notifications:** Like/comment/follow notifications; mark-read individually/bulk
7. **Reports:** Flag posts/comments/users; admin moderation dashboard
8. **Admin dashboard** (`/manage/`): Staff can manage users, posts, comments, reports with safety checks (can't deactivate own account, can't modify superusers)
9. **Reels page:** Video posts display
10. **Messages page:** UI shell (no DM backend)

**URLs (key routes):**
- `/` — Landing (redirects to feed if authenticated)
- `/feed/` — Posts feed (latest/following/popular filters)
- `/reels/` — Video posts page
- `/messages/` — Messages UI shell
- `/login/` / `/register/` — Auth
- `/u/<username>/` — Profile page
- `/posts/<int:post_id>/` — Post detail
- `/manage/` — Admin dashboard (staff/superuser only)
- `/health/` — Health check endpoint
- `/api/` — API endpoints (accounts, posts, social)

**Static/CSS/JS:**
- `static/css/app.css` — All UI styling including dark mode (`html[data-theme="dark"]`), mobile responsiveness (video controls wrap/full-width on small screens), video player (.video-player/vp-*), feed/profile/admin/landing fixes
- `static/js/app.js` — Feed/profile rendering, UI behavior, nav/theme handlers
- `static/js/api.js` — API helper functions for frontend calls

**Env configuration:**
- `DJANGO_SECRET_KEY` — Generated secret key
- `DJANGO_DEBUG` — `True` for dev, `False` for production
- `DATABASE_URL` — When set, switches from SQLite to Postgres (e.g., Neon `postgresql://...)
- `DJANGO_ALLOWED_HOSTS` — Comma-separated host list
- `CSRF_TRUSTED_ORIGINS` — trusted origins for CSRF

**Admin (local dev):**
- Staff/superuser: `admin` / `Admin@12345` (username/password)
- Access at `/manage/` after login
- Can toggle active/staff, delete users/posts/comments, update reports

**Tests:** `python manage.py check` and `python manage.py test` available.