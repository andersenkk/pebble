import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key")
    # Uses Render's PostgreSQL URL in production, or your local SQLite file on your laptop
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{os.path.join(BASE_DIR, 'database', 'pebble.db')}"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
