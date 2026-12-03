#Budget Tracker
The purpose of this project is to create a budgeting app that keeps track of personal expenses month to month...
I've explored various apps and there is nothing quite what I need. My spouse and I have seperate credit cards
and even with services like plaid it does not sync up the transactions because they are tied to different social 
security numbers. So the real purpose of this is to use CSVs files that can be uploaded and the app will intuitively
assign transactions to categories, and then display them in a way that makes sense to the user, via pie charts, via graphs,
via matrixes etc... Goal is to use bootstrap to make the formatting and what not very clean...

##How to Run
1. Create a folder named "database" within the database folder create a file called "pebble.db"
    A. Run the following query to create the "users" table
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL,
            hash TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );