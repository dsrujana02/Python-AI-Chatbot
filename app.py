import os
import hmac
import psycopg

from functools import wraps
from psycopg.errors import UniqueViolation

from flask import (
    Flask, render_template, request, jsonify,
    redirect, url_for, session, flash
)

from dotenv import load_dotenv
from google import genai

from werkzeug.security import (
    generate_password_hash,
    check_password_hash
)

from database import (
    get_db_connection,
    create_users_table,
    create_chat_table,
    create_conversations_table,
    migrate_chat_history
)
from migrate_neon import migrate_database

load_dotenv()

app = Flask(__name__)

app.secret_key = os.getenv(
    "FLASK_SECRET_KEY",
    "development-secret-change-later"
)

api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise ValueError("Gemini API key not found. Check your environment variables.")

client = genai.Client(api_key=api_key)


# Create database tables
create_users_table()
create_conversations_table()
create_chat_table()
migrate_chat_history()
# Temporary protected Neon migration endpoint
@app.route("/admin/migrate-neon", methods=["POST"])
def admin_migrate_neon():

    token = os.getenv("NEON_MIGRATION_TOKEN")
    provided_token = request.headers.get("X-Migration-Token")

    if not token or not provided_token or not hmac.compare_digest(token, provided_token):
        return jsonify({"error": "Unauthorized"}), 401

    try:
        result = migrate_database()

        return jsonify({
            "success": True,
            "message": "Migration completed",
            "counts": result
        })

    except Exception as e:
        print("Neon Migration Error:", str(e))

        return jsonify({
            "success": False,
            "error": "Migration failed. Check Render logs."
        }), 500
def login_required(route):
    @wraps(route)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return route(*args, **kwargs)
    return wrapper


# Home dashboard
@app.route("/")
@login_required
def home():
    return render_template("index.html")


# Study Mode Generate
@app.route("/study-generate", methods=["POST"])
@login_required
def study_generate():

    try:
        data = request.get_json() or {}

        topic = data.get("topic", "").strip()
        mode = data.get("mode", "").strip()
        previous_questions = data.get("previous_questions", [])

        if not topic:
            return jsonify({"error": "Please enter a topic"}), 400

        prompts = {
            "notes": f"""
            Create well-structured study notes about {topic}.
            Use this exact structure:
            # Topic: {topic}
            ## 1. Introduction
            ## 2. Important Concepts
            ## 3. Key Points
            - Use bullet points.
            ## 4. Definitions
            ## 5. Examples
            ## 6. Advantages and Disadvantages
            ## 7. Summary

            IMPORTANT:
            - Use clear headings and subheadings.
            - Use bullet points instead of long paragraphs.
            - Keep explanations simple and beginner-friendly.
            - Highlight important terms using bold text.
            """,

            "quiz": f"""
            Create exactly 5 multiple-choice questions about {topic}.

            Previously asked questions:
            {previous_questions}

            IMPORTANT:
            - Generate 5 completely NEW questions.
            - Do not repeat previously asked questions.
            - Avoid rephrasing old questions.
            - Test different concepts from the same topic.

            Return ONLY valid JSON in this exact structure:
            {{
                "questions": [
                    {{
                        "question": "Question text",
                        "options": ["Option A", "Option B", "Option C", "Option D"],
                        "answer": "Option A",
                        "explanation": "Explain why this answer is correct."
                    }}
                ]
            }}

            IMPORTANT:
            - Create exactly 5 questions.
            - Each question must have exactly 4 options.
            - The answer must exactly match one of the options.
            - Do not include markdown or code fences.
            - Return valid JSON only.
            """,

            "explain": f"""
            Explain {topic} in very simple beginner-friendly
            language with practical examples.
            """,

            "summary": f"""
            Create a concise study summary of {topic},
            highlighting the most important concepts and key points.
            """
        }

        if mode not in prompts:
            return jsonify({"error": "Invalid study mode"}), 400

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompts[mode]
        )

        if mode == "quiz":
            import json
            result = json.loads(response.text)
        else:
            result = response.text or "Unable to generate content."

        return jsonify({"result": result})

    except Exception as e:
        print("Study Mode Error:", str(e))
        return jsonify({
            "error": "Unable to generate study content. Please try again."
        }), 500


# AI Study Mode
@app.route("/study")
@login_required
def study():
    return render_template("study.html")


# Registration
@app.route("/register", methods=["GET", "POST"])
def register():

    if request.method == "POST":

        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not name or not email or not password:
            flash("Please fill all fields.")
            return redirect(url_for("register"))

        if len(password) < 8:
            flash("Password must contain at least 8 characters.")
            return redirect(url_for("register"))

        hashed_password = generate_password_hash(password)

        conn = get_db_connection()

        try:
            conn.execute(
                """
                INSERT INTO users (name, email, password)
                VALUES (%s, %s, %s)
                """,
                (name, email, hashed_password)
            )

            conn.commit()

            flash("Account created successfully. Please login!")
            return redirect(url_for("login"))

        except UniqueViolation:
            conn.rollback()
            flash("Email already exists. Please login.")
            return redirect(url_for("register"))

        finally:
            conn.close()

    return render_template("register.html")


# Login
@app.route("/login", methods=["GET", "POST"])
def login():

    if request.method == "POST":

        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        conn = get_db_connection()

        user = conn.execute(
            "SELECT * FROM users WHERE email = %s",
            (email,)
        ).fetchone()

        conn.close()

        if user and check_password_hash(user["password"], password):

            session.clear()
            session["user_id"] = user["id"]
            session["user_name"] = user["name"]

            return redirect(url_for("home"))

        flash("Invalid email or password.")

    return render_template("login.html")


# Logout
@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


# Create New Conversation
@app.route("/new-chat", methods=["POST"])
@login_required
def new_chat():

    conn = get_db_connection()

    try:
        result = conn.execute(
            """
            INSERT INTO conversations (user_id, title)
            VALUES (%s, %s)
            RETURNING id
            """,
            (session["user_id"], "New Chat")
        ).fetchone()

        conn.commit()

        conversation_id = result["id"]

        return jsonify({
            "conversation_id": conversation_id,
            "title": "New Chat"
        })

    finally:
        conn.close()


# Get User Conversations
@app.route("/conversations")
@login_required
def get_conversations():

    conn = get_db_connection()

    try:
        conversations = conn.execute(
            """
            SELECT id, title, created_at
            FROM conversations
            WHERE user_id = %s
            ORDER BY id DESC
            """,
            (session["user_id"],)
        ).fetchall()

        return jsonify([
            {
                "id": chat["id"],
                "title": chat["title"],
                "created_at": chat["created_at"]
            }
            for chat in conversations
        ])

    finally:
        conn.close()


# Get Messages From One Conversation
@app.route("/chat-history/<int:conversation_id>")
@login_required
def chat_history(conversation_id):

    conn = get_db_connection()

    try:
        conversation = conn.execute(
            """
            SELECT id FROM conversations
            WHERE id = %s AND user_id = %s
            """,
            (conversation_id, session["user_id"])
        ).fetchone()

        if not conversation:
            return jsonify({"error": "Conversation not found"}), 404

        chats = conn.execute(
            """
            SELECT id, message, reply, created_at
            FROM chat_history
            WHERE conversation_id = %s AND user_id = %s
            ORDER BY id ASC
            """,
            (conversation_id, session["user_id"])
        ).fetchall()

        return jsonify([
            {
                "id": chat["id"],
                "message": chat["message"],
                "reply": chat["reply"],
                "created_at": chat["created_at"]
            }
            for chat in chats
        ])

    finally:
        conn.close()


# Rename Chat
@app.route("/rename-chat/<int:conversation_id>", methods=["POST"])
@login_required
def rename_chat(conversation_id):

    conn = None

    try:
        data = request.get_json() or {}
        new_title = data.get("title", "").strip()

        if not new_title:
            return jsonify({"error": "Title cannot be empty"}), 400

        new_title = new_title[:40]

        conn = get_db_connection()

        result = conn.execute(
            """
            UPDATE conversations
            SET title = %s
            WHERE id = %s AND user_id = %s
            """,
            (new_title, conversation_id, session["user_id"])
        )

        if result.rowcount == 0:
            return jsonify({"error": "Chat not found"}), 404

        conn.commit()

        return jsonify({"success": True, "title": new_title})

    except Exception as e:
        print("Rename Chat Error:", str(e))
        return jsonify({"error": "Unable to rename chat"}), 500

    finally:
        if conn:
            conn.close()


# Delete One Conversation
@app.route("/delete-chat/<int:conversation_id>", methods=["DELETE"])
@login_required
def delete_chat(conversation_id):

    conn = get_db_connection()

    try:
        conn.execute(
            """
            DELETE FROM chat_history
            WHERE conversation_id = %s AND user_id = %s
            """,
            (conversation_id, session["user_id"])
        )

        conn.execute(
            """
            DELETE FROM conversations
            WHERE id = %s AND user_id = %s
            """,
            (conversation_id, session["user_id"])
        )

        conn.commit()

        return jsonify({"message": "Chat deleted successfully"})

    finally:
        conn.close()


# Clear All User History
@app.route("/clear-history", methods=["DELETE"])
@login_required
def clear_history():

    conn = get_db_connection()

    try:
        conn.execute(
            "DELETE FROM chat_history WHERE user_id = %s",
            (session["user_id"],)
        )

        conn.execute(
            "DELETE FROM conversations WHERE user_id = %s",
            (session["user_id"],)
        )

        conn.commit()

        return jsonify({"message": "All chat history cleared"})

    finally:
        conn.close()


# AI Chat with Conversation Memory
@app.route("/chat", methods=["POST"])
@login_required
def chat():

    conn = None

    try:
        data = request.get_json() or {}

        language = data.get("language", "English")
        message = data.get("message", "").strip()
        conversation_id = data.get("conversation_id")

        if not message:
            return jsonify({"error": "Please enter a message"}), 400

        if not conversation_id:
            return jsonify({"error": "Please start a new chat"}), 400

        try:
            conversation_id = int(conversation_id)
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid conversation"}), 400

        conn = get_db_connection()

        conversation = conn.execute(
            """
            SELECT id FROM conversations
            WHERE id = %s AND user_id = %s
            """,
            (conversation_id, session["user_id"])
        ).fetchone()

        if not conversation:
            return jsonify({"error": "Conversation not found"}), 404

        # Get previous 10 messages
        previous_chats = conn.execute(
            """
            SELECT message, reply
            FROM chat_history
            WHERE conversation_id = %s AND user_id = %s
            ORDER BY id DESC
            LIMIT 10
            """,
            (conversation_id, session["user_id"])
        ).fetchall()

        previous_chats = list(reversed(previous_chats))

        conversation_context = []

        for chat_item in previous_chats:

            conversation_context.append({
                "role": "user",
                "parts": [{"text": chat_item["message"]}]
            })

            conversation_context.append({
                "role": "model",
                "parts": [{"text": chat_item["reply"]}]
            })

        conversation_context.append({
            "role": "user",
            "parts": [{"text": message}]
        })

        conversation_context.append({
            "role": "user",
            "parts": [{
                "text": (
                    f"IMPORTANT: Reply only in {language}. "
                    f"Use natural and clear {language}. "
                    "Do not switch to another language unless requested."
                )
            }]
        })

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=conversation_context
        )

        reply = response.text or "Sorry, I could not generate a response."

        # Save conversation
        result = conn.execute(
            """
            INSERT INTO chat_history
            (user_id, conversation_id, message, reply)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (
                session["user_id"],
                conversation_id,
                message,
                reply
            )
        ).fetchone()

        history_id = result["id"]

        # Update conversation title for first message
        conn.execute(
            """
            UPDATE conversations
            SET title = %s
            WHERE id = %s
            AND user_id = %s
            AND title = 'New Chat'
            AND NOT EXISTS (
                SELECT 1 FROM chat_history
                WHERE conversation_id = %s
                AND id <> %s
            )
            """,
            (
                message[:40],
                conversation_id,
                session["user_id"],
                conversation_id,
                history_id
            )
        )

        conn.commit()

        return jsonify({
            "reply": reply,
            "history_id": history_id
        })

    except Exception as e:

        print("Gemini Error:", str(e))

        return jsonify({
            "error": "Unable to get AI response. Please try again."
        }), 500

    finally:
        if conn:
            conn.close()


# Regenerate AI Response
@app.route("/regenerate/<int:history_id>", methods=["POST"])
@login_required
def regenerate_response(history_id):

    conn = None

    try:
        conn = get_db_connection()

        chat_item = conn.execute(
            """
            SELECT message, conversation_id
            FROM chat_history
            WHERE id = %s AND user_id = %s
            """,
            (history_id, session["user_id"])
        ).fetchone()

        if not chat_item:
            return jsonify({"error": "Message not found"}), 404

        conversation_id = chat_item["conversation_id"]
        message = chat_item["message"]

        previous_chats = conn.execute(
            """
            SELECT message, reply
            FROM chat_history
            WHERE conversation_id = %s
            AND user_id = %s
            AND id < %s
            ORDER BY id DESC
            LIMIT 10
            """,
            (conversation_id, session["user_id"], history_id)
        ).fetchall()

        previous_chats = list(reversed(previous_chats))

        conversation_context = []

        for item in previous_chats:
            conversation_context.append({
                "role": "user",
                "parts": [{"text": item["message"]}]
            })

            conversation_context.append({
                "role": "model",
                "parts": [{"text": item["reply"]}]
            })

        conversation_context.append({
            "role": "user",
            "parts": [{"text": message}]
        })

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=conversation_context
        )

        reply = response.text or "Sorry, I could not generate a response."

        conn.execute(
            """
            UPDATE chat_history
            SET reply = %s
            WHERE id = %s AND user_id = %s
            """,
            (reply, history_id, session["user_id"])
        )

        conn.commit()

        return jsonify({"reply": reply})

    except Exception as e:
        print("Regenerate Error:", str(e))
        return jsonify({"error": "Unable to regenerate response"}), 500

    finally:
        if conn:
            conn.close()


# Edit Previous Message and Regenerate AI Response
@app.route("/edit-message/<int:history_id>", methods=["POST"])
@login_required
def edit_message(history_id):

    conn = None

    try:
        data = request.get_json() or {}
        new_message = data.get("message", "").strip()

        if not new_message:
            return jsonify({"error": "Message cannot be empty"}), 400

        conn = get_db_connection()

        old_chat = conn.execute(
            """
            SELECT id, conversation_id
            FROM chat_history
            WHERE id = %s AND user_id = %s
            """,
            (history_id, session["user_id"])
        ).fetchone()

        if not old_chat:
            return jsonify({"error": "Message not found"}), 404

        conversation_id = old_chat["conversation_id"]

        previous_chats = conn.execute(
            """
            SELECT message, reply
            FROM chat_history
            WHERE conversation_id = %s
            AND user_id = %s
            AND id < %s
            ORDER BY id DESC
            LIMIT 10
            """,
            (conversation_id, session["user_id"], history_id)
        ).fetchall()

        previous_chats = list(reversed(previous_chats))

        conversation_context = []

        for chat_item in previous_chats:
            conversation_context.append({
                "role": "user",
                "parts": [{"text": chat_item["message"]}]
            })

            conversation_context.append({
                "role": "model",
                "parts": [{"text": chat_item["reply"]}]
            })

        conversation_context.append({
            "role": "user",
            "parts": [{"text": new_message}]
        })

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=conversation_context
        )

        reply = response.text or "Sorry, I could not generate a response."

        # Delete later messages
        conn.execute(
            """
            DELETE FROM chat_history
            WHERE conversation_id = %s
            AND user_id = %s
            AND id > %s
            """,
            (conversation_id, session["user_id"], history_id)
        )

        # Update edited message and reply
        conn.execute(
            """
            UPDATE chat_history
            SET message = %s, reply = %s
            WHERE id =%s AND user_id =  %s
            """,
            (new_message, reply, history_id, session["user_id"])
        )

        conn.commit()

        return jsonify({
            "reply": reply,
            "history_id": history_id
        })

    except Exception as e:
        print("Edit Message Error:", str(e))
        return jsonify({
            "error": "Unable to edit message. Please try again."
        }), 500

    finally:
        if conn:
            conn.close()

@app.route("/service-worker.js")
def service_worker():
    response = app.send_static_file("service-worker.js")
    response.headers["Service-Worker-Allowed"] = "/"
    return response
    
if __name__ == "__main__":
    app.run(debug=True)
        
