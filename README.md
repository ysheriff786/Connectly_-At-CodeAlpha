# Connectly_-At-CodeAlpha

# Connectly (Mini Insta)

Connectly is a Django-based mini social media app: register/login, create image/video posts, feed, likes/comments, follow, profiles, notifications, saved posts, messages UI, and an admin dashboard.

## Tech Stack
- **Backend:** Python, Django
- **Frontend:** Django templates, HTML, CSS, Vanilla JavaScript
- **Database:** SQLite (Django ORM)
- **Auth:** Django session auth + CSRF
- **Media:** Django media uploads (local `media/` folder)

## Main Features
- User registration/login/logout
- Profile (avatar, bio, edit profile)
- Create posts (text/image/video)
- Feed (latest/following/popular) + like/comment/save/share
- Follow/unfollow users
- Discover/search users
- Reels page (video posts)
- Notifications
- Saved posts
- Messages page (UI shell)
- Admin dashboard (`/manage/`, staff/superuser only): manage users, posts, comments, reports

## Project Structure
```text
connectly/
  manage.py
  requirements.txt
  config/          # settings, urls, wsgi/asgi
  accounts/        # auth/profile/admin dashboard/views
  posts/           # posts, comments, likes, bookmarks, notifications
  social/          # follows
  templates/       # Django templates
  static/          # css/js/images
  media/           # uploaded files (runtime, do not commit)
  db.sqlite3       # local SQLite DB (local dev)
```

## Local Setup (Windows PowerShell)
```powershell
# 1) Create and activate virtual environment
py -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2) Install dependencies
pip install -r requirements.txt

# 3) (Optional) create .env from example
Copy-Item .env.example .env

# 4) Run migrations
python manage.py migrate

# 5) Create admin user (optional if already exists)
python manage.py createsuperuser

# 6) Start server
python manage.py runserver
```

Open: http://127.0.0.1:8000/

## Admin Access
- Login: `/login/`
- Admin dashboard: `/manage/` (staff/superuser)
- Django admin: `/admin/`

If you already created a local admin, use that account. (For local dev only, you can also create one with `python manage.py createsuperuser`.)

## Tests / Checks
```powershell
python manage.py check
python manage.py test
```

## Upload Project to GitHub
> Do **not** commit secrets, `.venv/`, or large runtime media unnecessarily. `db.sqlite3` can be committed only if you intentionally want to share local demo data.

1. Create a new empty repository on GitHub (no README/license if this project already has one).
2. In the project folder, run:

```powershell
git init
git add .
git commit -m "Initial commit: Connectly Django app"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Recommended `.gitignore` (create before commit)
Create a `.gitignore` file with:

```gitignore
.venv/
__pycache__/
*.pyc
*.pyo
*.pyd
.env
.DS_Store
Thumbs.db
media/
staticfiles/
```

If you want to keep demo DB data, remove `db.sqlite3` from ignore rules (and do not ignore it). If you do **not** want to publish local data, add:
```gitignore
db.sqlite3
```

## Deploy on Render (Recommended)
This repo includes Render-ready files: `build.sh`, `Procfile`, `render.yaml`, and production settings (`DATABASE_URL`, WhiteNoise, static root).

### Option A: Blueprint (easiest)
1. Push this repo to GitHub.
2. In Render, create **New +** -> **Blueprint** and select the repo.
3. Render will create the web service + Postgres DB (from `render.yaml`).
4. Deploy. Build command runs install + `collectstatic` + `migrate`.

### Option B: Manual Web Service
- **Build Command:** `./build.sh`
- **Start Command:** `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`
- **Env vars:**
  - `DJANGO_SECRET_KEY` = (generate a strong secret)
  - `DJANGO_DEBUG` = `False`
  - `DATABASE_URL` = (Render Postgres internal/external URL)
  - `DJANGO_ALLOWED_HOSTS` = `<your-service>.onrender.com,localhost,127.0.0.1`
  - `CSRF_TRUSTED_ORIGINS` = `https://<your-service>.onrender.com`

### Database / Backend Notes (important)
- Backend will work after migrations run (`build.sh` runs `migrate`).
- **Local SQLite data does NOT auto-transfer to Render Postgres.** To restore local data, export from local and import into Postgres:
  ```powershell
  # local (sqlite)
  python manage.py dumpdata --natural-foreign --natural-primary -e contenttypes -e auth.Permission --indent 2 > data.json
  ```
  Then configure `DATABASE_URL` to Postgres locally (or run on Render shell) and:
  ```bash
  python manage.py migrate
  python manage.py loaddata data.json
  ```
- Media uploads (`media/`) are not persistent on Render free disk. For persistent user uploads use S3/Cloudinary (or a persistent disk plan).

## Deploy on Vercel (Demo only)
`vercel.json` is included, but Vercel serverless is not ideal for this Django+SQLite+media app (ephemeral filesystem). Use Render for a working backend/database.

## Security Notes
- CSRF enabled
- Django session authentication
- Server-side validation and ownership checks
- Do not expose `.env` or secret keys

