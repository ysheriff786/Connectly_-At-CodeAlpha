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

## Deploy on Vercel (Django)
You can deploy this Django app to Vercel, but note important limits:

- **SQLite is not suitable for production/serverless** on Vercel (filesystem is ephemeral/read-only behavior can break writes).
- **Uploaded media (`media/`) will not persist** on Vercel serverless.
- For a real production deployment, prefer **Render/Railway/Fly.io** with a persistent DB (Postgres) and media storage (S3/Cloudinary).  
  If you still want Vercel, use it as a demo and switch to Postgres + external media storage.

### 1) Add Vercel files
Create `vercel.json` in project root:

```json
{
  "builds": [
    {
      "src": "config/wsgi.py",
      "use": "@vercel/python"
    }
  ],
  "routes": [
    {
      "src": "/(.*)",
      "dest": "config/wsgi.py"
    }
  ]
}
```

### 2) Update Django settings for Vercel
In `config/settings.py`:
- set `ALLOWED_HOSTS` to include `.vercel.app` and your domain
- set `DEBUG=False` for production
- configure static files with WhiteNoise (recommended)
- use environment variables for `SECRET_KEY` and `DEBUG`

Example env vars on Vercel:
- `SECRET_KEY=your-secret-key`
- `DEBUG=False`
- `ALLOWED_HOSTS=.vercel.app,localhost,127.0.0.1`

### 3) Static files
Make sure static files are collected during build (if using a build command/script):
```bash
python manage.py collectstatic --noinput
```

### 4) Deploy with Vercel
1. Push the repo to GitHub.
2. Go to https://vercel.com/new and import the GitHub repo.
3. Set Framework Preset to **Other**.
4. Add environment variables (`SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`).
5. Deploy.

### Important Vercel Notes for This Project
- Login/register/post/comment/follow may fail if DB is not writable in serverless runtime.
- Existing local `db.sqlite3` data is for local/dev; production should use Postgres.
- User uploads (images/videos) need external storage (S3/Cloudinary/etc.) for production.

## Recommended Production Setup (Best for this Django app)
- **Hosting:** Render / Railway / Fly.io
- **DB:** PostgreSQL
- **Media:** S3 / Cloudinary
- **Static:** WhiteNoise or CDN

## Security Notes
- CSRF enabled
- Django session authentication
- Server-side validation and ownership checks
- Do not expose `.env` or secret keys

