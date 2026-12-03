from flask import Blueprint, request, redirect, render_template, url_for, flash, session
from services import authenticate_email, authenticate_password, get_db_connection, existing_user, create_user
from werkzeug.security import check_password_hash, generate_password_hash
import sqlite3
from pathlib import Path


auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/login", methods=["POST"])
def login():
    if request.method == "GET":
        return render_template("index.html")

    email = request.form.get("email").strip().lower()
    print(f"Login email: {email}")
    password = request.form.get("password").strip()
    print(f"Login password: {password}")

    # Grabbing info from pebble database
    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1",
            (email,),
        ).fetchone()

    user_dict = dict(row) if row else None

    if user_dict is None:
        flash("Invalid email or password.", "error")
        return render_template("index.html")

    password_hash = user_dict.get("hash")
    user_authenticated = (
        check_password_hash(password_hash, password) if password_hash else False
    )
    print(f"User authenticated: {user_authenticated}")

    if user_authenticated == True:
        session.clear()
        session["user_id"] = user_dict["id"]
        return redirect(url_for("dashboard.index"))

    flash("Invalid email or password.", "error")
    return render_template("index.html")


@auth_bp.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "GET":
        return render_template("register.html")

    #Authenticating email
    email = request.form.get("email").strip()
    password = request.form.get("password").strip()
    confirm_password = request.form.get("confirm_password").strip()
    print(f"Registerants email: {email}")
    print(f"Registerants password: {password}")
    print(f"Registerants confirming password: {confirm_password}")

    #Checking to make sure the email meets requirements of an email. (Does not validate if email exists)
    email_result = authenticate_email(email)
    print(f"The email entered is a {email_result} email")
    if email_result == False:
        #TODO - what do I want to do if the email is invalid?
        print("false email")

    #Authenticating password make sure it meets the requirements; 12 chars, 1 cap, 1 specail char.
    pass_result = authenticate_password(password)
    print(f"The password entered is a {pass_result} password")

    #Checking to see if passwords match each other
    if password != confirm_password:
        print("Passwords do not match")
    elif password == confirm_password:
        print("Passwords match")

    #Checking to see if username/email already exists in the database
    email_existence = existing_user(email)
    if email_existence == False:
        print("Email already exists in the database")
    elif email_existence == True:
        print("Email does not exist in the database, adding to database......")

    #Register the user. 
    if password == confirm_password and email_result == True and pass_result == True and email_existence == True:
        create_user_result = create_user(email, password)
        if create_user_result == True:
            print("User successfully created")
        elif create_user_result == False:
            print("User was not created, something went wrong, look at create_user function in services.py file...")


    #TODO
    return render_template("index.html")

@auth_bp.route("/logout", methods=["POST"])
def logout():
    print("logout is still work in progress")
    #TODO
    return render_template("index.html")