import sqlite3

def get_db_connection():
    conn = sqlite3.connect("chatbot.db")
    conn.row_factory = sqlite3.Row
    return conn


def create_users_table():
    conn = get_db_connection()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        )
    """)

    conn.commit()
    conn.close()


def create_chat_table():
    conn = get_db_connection()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            message TEXT NOT NULL,
            reply TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    conn.commit()
    conn.close()


def create_conversations_table():
    conn = get_db_connection()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    conn.commit()
    conn.close()
def migrate_chat_history():
    conn = get_db_connection()

    columns = [
        row["name"]
        for row in conn.execute(
            "PRAGMA table_info(chat_history)"
        ).fetchall()
    ]

    if "conversation_id" not in columns:
        conn.execute(
            "ALTER TABLE chat_history ADD COLUMN conversation_id INTEGER"
        )

    users = conn.execute("SELECT id FROM users").fetchall()

    for user in users:
        count = conn.execute(
            """SELECT COUNT(*) FROM chat_history
               WHERE user_id = ? AND conversation_id IS NULL""",
            (user["id"],)
        ).fetchone()[0]

        if count > 0:
            conn.execute(
                """INSERT INTO conversations (user_id, title)
                   VALUES (?, ?)""",
                (user["id"], "Previous Chats")
            )

            conversation_id = conn.execute(
                "SELECT last_insert_rowid()"
            ).fetchone()[0]

            conn.execute(
                """UPDATE chat_history
                   SET conversation_id = ?
                   WHERE user_id = ? AND conversation_id IS NULL""",
                (conversation_id, user["id"])
            )

    conn.commit()
    conn.close()


if __name__ == "__main__":
    create_users_table()
    create_chat_table()
    create_conversations_table()
    migrate_chat_history()

    print("Database migration completed successfully!")