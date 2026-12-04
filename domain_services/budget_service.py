import sqlite3
from datetime import datetime
from services import get_db_connection
from flask import render_template, redirect, url_for, session, flash #do I need this line?


def init_budget_tables():
    conn = get_db_connection()
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS budget_months (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                year_month TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, year_month),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS budget_categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                budget_month_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
                sort_order INTEGER NOT NULL DEFAULT 0,
                is_system_uncategorized INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (budget_month_id) REFERENCES budget_months(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS budget_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                budgeted_amount REAL NOT NULL DEFAULT 0.0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (category_id) REFERENCES budget_categories(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )
        conn.commit()
    finally:
        conn.close()


def format_month_label(year_month: str) -> str:
    try:
        dt = datetime.strptime(year_month, "%Y-%m")
        return dt.strftime("%B %Y")
    except ValueError:
        return year_month


def get_or_create_budget_month(conn: sqlite3.Connection, user_id: int, year_month: str) -> int:
    conn.execute("PRAGMA foreign_keys = ON;")

    row = conn.execute(
        "SELECT id FROM budget_months WHERE user_id = ? AND year_month = ?",
        (user_id, year_month),
    ).fetchone()
    if row:
        return row["id"]

    cur = conn.execute(
        "INSERT INTO budget_months (user_id, year_month) VALUES (?, ?)",
        (user_id, year_month),
    )
    month_id = cur.lastrowid

    # Ensure an Income category exists for this month
    conn.execute(
        """
        INSERT INTO budget_categories (budget_month_id, user_id, name, kind, sort_order, is_system_uncategorized)
        VALUES (?, ?, 'Income', 'income', 0, 0)
        """,
        (month_id, user_id),
    )

    # Ensure a hidden/system Uncategorized category exists for delete reassignments
    uncat = conn.execute(
        """
        INSERT INTO budget_categories (budget_month_id, user_id, name, kind, sort_order, is_system_uncategorized)
        VALUES (?, ?, 'Uncategorized', 'expense', 999, 1)
        """,
        (month_id, user_id),
    )
    conn.execute(
        """
        INSERT INTO budget_items (category_id, user_id, name, budgeted_amount, sort_order)
        VALUES (?, ?, 'Uncategorized', 0.0, 0)
        """,
        (uncat.lastrowid, user_id),
    )

    return month_id


def load_budget_view_data(user_id: int, year_month: str):
    init_budget_tables()
    conn = get_db_connection()
    try:
        month_id = get_or_create_budget_month(conn, user_id, year_month)

        categories = conn.execute(
            """
            SELECT id, name, kind, sort_order, is_system_uncategorized
            FROM budget_categories
            WHERE budget_month_id = ? AND user_id = ? AND is_system_uncategorized = 0
            ORDER BY sort_order ASC, id ASC
            """,
            (month_id, user_id),
        ).fetchall()

        items = conn.execute(
            """
            SELECT id, category_id, name, budgeted_amount, sort_order
            FROM budget_items
            WHERE user_id = ?
            ORDER BY sort_order ASC, id ASC
            """,
            (user_id,),
        ).fetchall()

        items_by_cat = {}
        for item in items:
            items_by_cat.setdefault(item["category_id"], []).append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "budgeted": float(item["budgeted_amount"] or 0.0),
                    "actuals": 0.0,
                }
            )

        income_category = None
        extra_income_categories = []
        expense_categories = []

        for cat in categories:
            cat_items = items_by_cat.get(cat["id"], [])
            total_budget = sum(i["budgeted"] for i in cat_items)
            total_actuals = sum(i["actuals"] for i in cat_items)
            shaped = {
                "id": cat["id"],
                "name": cat["name"],
                "kind": cat["kind"],
                "total_budget": total_budget,
                "total_actuals": total_actuals,
                "total_variance": total_budget - total_actuals,
                "items": cat_items,
            }
            if cat["kind"] == "income":
                if income_category is None:
                    income_category = shaped
                else:
                    extra_income_categories.append(shaped)
            elif cat["kind"] == "expense":
                expense_categories.append(shaped)

        prev_month = shift_year_month(year_month, -1)
        next_month = shift_year_month(year_month, 1)

        conn.commit()
        return {
            "active_month": year_month,
            "active_month_label": format_month_label(year_month),
            "prev_month": prev_month,
            "next_month": next_month,
            "income_category": income_category,
            "extra_income_categories": extra_income_categories,
            "expense_categories": expense_categories,
        }
    finally:
        conn.close()

def shift_year_month(year_month: str, delta_months: int) -> str:
    try:
        dt = datetime.strptime(year_month, "%Y-%m")
    except ValueError:
        dt = datetime.strptime("2026-12", "%Y-%m")

    total_months = (dt.year * 12 + (dt.month - 1)) + delta_months
    target_year = total_months // 12
    target_month = (total_months % 12) + 1
    return f"{target_year:04d}-{target_month:02d}"