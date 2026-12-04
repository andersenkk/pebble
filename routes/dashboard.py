from flask import Blueprint, render_template, redirect, url_for, session, flash, request
from services import get_db_connection
from domain_services.budget_service import load_budget_view_data

# Create a new blueprint named "dashboard"
dashboard_bp = Blueprint("dashboard", __name__)

@dashboard_bp.route("/dashboard_landing_page")
def index():
    # 1. Check if the user is logged in using the session
    user_id = session.get("user_id")
    if not user_id:
        flash("Please log in to view your dashboard.", "error")
        return redirect(url_for("auth.login")) #I think this syntax will need to change...

    # 2. Fetch user-specific info from your database
    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()

    user_info = dict(row) if row else None
    user_name = user_info["email"].partition("@")[0]

    # 3. Pass the user's variables into your HTML template
    return render_template("dashboard/dashboard_landing_page.html", user=user_name)

@dashboard_bp.route("/budget")
def budget():
    user_id = session.get("user_id")
    selected_month = request.args.get("month") or "2026-12"

    if user_id:
        context = load_budget_view_data(user_id, selected_month)
        return render_template("dashboard/budget.html", **context)

    return render_template("dashboard/budget.html")