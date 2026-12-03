from models import db, Transaction
import re
import sqlite3
from pathlib import Path
from werkzeug.security import check_password_hash, generate_password_hash

DB_PATH = Path(__file__).resolve().parent / "database" / "pebble.db"

def add_transaction(description, amount, trans_type):
    new_tx = Transaction(
        description=description,
        amount=float(amount),
        type=trans_type
    )
    db.session.add(new_tx)
    db.session.commit()


def get_all_transactions():
    return Transaction.query.order_by(Transaction.date.desc()).all()


def get_balance():
    transactions = get_all_transactions()
    income = sum(t.amount for t in transactions if t.type == "income")
    expenses = sum(t.amount for t in transactions if t.type == "expense")
    return income - expenses


# Authenticating USER...
def authenticate_email(email: str) -> bool:
    if not email:
        return False

    pattern = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
    return bool(pattern.match(email.strip()))
    


def authenticate_password(password: str) -> bool:
    if not isinstance(password, str):
        return False

    if len(password) < 12:
        return False

    has_capital = any(char.isupper() for char in password)
    special_char_pattern = re.compile(r"[^A-Za-z0-9]")
    has_special = bool(special_char_pattern.search(password))

    return has_capital and has_special

def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def existing_user(email: str) -> bool:
    email = email.strip().lower()

    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1",
            (email,),  # trailing comma makes this a 1-tuple
        ).fetchone()

        existing_user_result = dict(row)["email"] if row else None
        print(f"Existing user result: {existing_user_result}")

    if existing_user_result is None:
        return True
    return False

def create_user(email: str, password: str) -> bool:
    hashed_password = generate_password_hash(password)
    clean_email = email.strip().lower()

    try:
        with get_db_connection() as conn:
            conn.execute(
                "INSERT INTO users (email, hash) VALUES (?, ?)",
                (clean_email, hashed_password),
            )
            conn.commit()
        return True
    except sqlite3.IntegrityError:
        print(f"User with email {clean_email} already exists.")
        return False