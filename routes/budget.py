from flask import jsonify, request, session
from services import get_db_connection
from flask import Blueprint, render_template, redirect, url_for, session, flash
from domain_services.budget_service import get_or_create_budget_month, init_budget_tables, load_budget_view_data

budget_bp = Blueprint("budget", __name__)




def current_user_id():
    return session.get("user_id")

@budget_bp.get("/api/budget")
def api_get_budget_month():
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    year_month = (request.args.get("month") or "2026-12").strip()
    data = load_budget_view_data(user_id, year_month)
    return jsonify(data)

@budget_bp.post("/api/budget/categories")
def api_create_budget_category():
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip() or "New Category"
    kind = data.get("kind") if data.get("kind") in ("income", "expense") else "expense"
    year_month = (data.get("month") or "2026-12").strip()

    init_budget_tables()
    conn = get_db_connection()
    try:
        month_id = get_or_create_budget_month(conn, user_id, year_month)
        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM budget_categories WHERE budget_month_id = ?",
            (month_id,),
        ).fetchone()["m"]

        cur = conn.execute(
            """
            INSERT INTO budget_categories (budget_month_id, user_id, name, kind, sort_order, is_system_uncategorized)
            VALUES (?, ?, ?, ?, ?, 0)
            """,
            (month_id, user_id, name, kind, max_order + 1),
        )
        conn.commit()
        return jsonify({"id": cur.lastrowid, "name": name, "kind": kind}), 201
    finally:
        conn.close()


@budget_bp.patch("/api/budget/categories/<int:category_id>")
def api_rename_budget_category(category_id: int):
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip() or "Untitled Category"

    conn = get_db_connection()
    try:
        cur = conn.execute(
            "UPDATE budget_categories SET name = ? WHERE id = ? AND user_id = ?",
            (name, category_id, user_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Not found"}), 404
        return jsonify({"id": category_id, "name": name})
    finally:
        conn.close()


@budget_bp.delete("/api/budget/categories/<int:category_id>")
def api_delete_budget_category(category_id: int):
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    conn = get_db_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        cur = conn.execute(
            """
            DELETE FROM budget_categories
            WHERE id = ? AND user_id = ? AND is_system_uncategorized = 0
            """,
            (category_id, user_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Not found"}), 404
        return jsonify({"deleted": True, "id": category_id})
    finally:
        conn.close()


@budget_bp.post("/api/budget/items")
def api_create_budget_item():
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip() or "New Item"
    year_month = (data.get("month") or "2026-12").strip()
    raw_category_id = data.get("categoryId")
    kind = "income" if data.get("isIncome") else "expense"

    try:
        budgeted = float(data.get("budgeted", 0.0) or 0.0)
    except (TypeError, ValueError):
        budgeted = 0.0

    init_budget_tables()
    conn = get_db_connection()
    try:
        month_id = get_or_create_budget_month(conn, user_id, year_month)

        category_id = None
        if raw_category_id is not None and str(raw_category_id).isdigit():
            cat_row = conn.execute(
                "SELECT id FROM budget_categories WHERE id = ? AND user_id = ?",
                (int(raw_category_id), user_id),
            ).fetchone()
            if cat_row:
                category_id = cat_row["id"]

        if category_id is None:
            fallback_cat = conn.execute(
                """
                SELECT id FROM budget_categories
                WHERE budget_month_id = ? AND user_id = ? AND kind = ? AND is_system_uncategorized = 0
                ORDER BY sort_order ASC, id ASC
                LIMIT 1
                """,
                (month_id, user_id, kind),
            ).fetchone()
            if not fallback_cat:
                return jsonify({"error": "Category not found"}), 404
            category_id = fallback_cat["id"]

        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM budget_items WHERE category_id = ?",
            (category_id,),
        ).fetchone()["m"]

        cur = conn.execute(
            """
            INSERT INTO budget_items (category_id, user_id, name, budgeted_amount, sort_order)
            VALUES (?, ?, ?, ?, ?)
            """,
            (category_id, user_id, name, budgeted, max_order + 1),
        )
        conn.commit()
        return jsonify(
            {
                "id": cur.lastrowid,
                "categoryId": category_id,
                "name": name,
                "budgeted": budgeted,
            }
        ), 201
    finally:
        conn.close()


@budget_bp.patch("/api/budget/items/<int:item_id>")
def api_update_budget_item(item_id: int):
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    conn = get_db_connection()
    try:
        existing = conn.execute(
            "SELECT id, name, budgeted_amount FROM budget_items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
        if not existing:
            return jsonify({"error": "Not found"}), 404

        new_name = existing["name"]
        if "name" in data:
            new_name = (data.get("name") or "").strip() or "Untitled"

        new_budget = existing["budgeted_amount"]
        if "budgeted" in data:
            try:
                new_budget = float(data.get("budgeted") or 0.0)
            except (TypeError, ValueError):
                new_budget = 0.0

        conn.execute(
            "UPDATE budget_items SET name = ?, budgeted_amount = ? WHERE id = ? AND user_id = ?",
            (new_name, new_budget, item_id, user_id),
        )
        conn.commit()
        return jsonify({"id": item_id, "name": new_name, "budgeted": new_budget})
    finally:
        conn.close()


@budget_bp.delete("/api/budget/items/<int:item_id>")
def api_delete_budget_item(item_id: int):
    user_id = current_user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    conn = get_db_connection()
    try:
        cur = conn.execute(
            "DELETE FROM budget_items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Not found"}), 404
        return jsonify({"deleted": True, "id": item_id})
    finally:
        conn.close()