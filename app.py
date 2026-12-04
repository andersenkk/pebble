from flask import Flask
from config import Config
from models import db
from routes.transactions import transactions_bp
from routes.auth import auth_bp
from routes.dashboard import dashboard_bp
from routes.budget import budget_bp

def create_app(config_class=Config):
    # 1. Initialize the Flask app
    app = Flask(__name__)
    app.config.from_object(config_class)

    # 2. Connect the database to the app
    db.init_app(app)

    # 3. Register your route blueprints
    app.register_blueprint(transactions_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(budget_bp)

    # 4. Create database tables if they don't exist yet
    with app.app_context():
        db.create_all()

    return app

app = create_app()

if __name__ == "__main__":
    app.run(debug=True)