from flask import Blueprint, render_template, request, redirect, url_for
from services import add_transaction, get_all_transactions, get_balance

transactions_bp = Blueprint("transactions", __name__)


@transactions_bp.route("/", methods=["GET", "POST"])
def index():
    if request.method == "POST":
        description = request.form.get("description")
        amount = request.form.get("amount")
        trans_type = request.form.get("type")
        add_transaction(description, amount, trans_type)
        return redirect(url_for("transactions.index"))

    transactions = get_all_transactions()
    balance = get_balance()
    return render_template("index.html", transactions=transactions, balance=balance)
