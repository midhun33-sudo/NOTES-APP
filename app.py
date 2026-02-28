"""
Inkwell Notes — Flask Backend
Serves the frontend and handles all .md file operations.
"""

from flask import Flask, jsonify, request, send_from_directory
import os
import re
from datetime import datetime

app = Flask(__name__, static_folder='static')
NOTES_DIR = os.path.join(os.path.dirname(__file__), 'notes')
os.makedirs(NOTES_DIR, exist_ok=True)


# ── Helpers ──────────────────────────────────────────────────────────────────

def slugify(text):
    """Convert a title to a safe filename slug. e.g. 'My Notes!' → 'my-notes'"""
    text = text.lower().strip()
    text = re.sub(r'[^\w\s-]', '', text)
    text = re.sub(r'[\s_]+', '-', text)
    text = re.sub(r'^-+|-+$', '', text)
    return text or 'untitled'


def extract_title(content, fallback):
    """Read the first # heading from content, else use fallback."""
    for line in content.splitlines():
        line = line.strip()
        if line.startswith('# '):
            return line[2:].strip()
    return fallback.replace('-', ' ').title()


def note_from_file(filename):
    """Build a note dict from a .md filename."""
    note_id = filename[:-3]  # strip .md
    path = os.path.join(NOTES_DIR, filename)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
    except Exception:
        content = ''
    mtime = os.path.getmtime(path)
    return {
        'id':      note_id,
        'title':   extract_title(content, note_id),
        'content': content,
        'updated': mtime,
        'updated_human': datetime.fromtimestamp(mtime).strftime('%d %b %Y, %H:%M'),
    }


# ── Routes ───────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    """Serve the main app."""
    return send_from_directory('static', 'index.html')


@app.route('/static/<path:filename>')
def static_files(filename):
    return send_from_directory('static', filename)


@app.route('/api/notes', methods=['GET'])
def list_notes():
    """Return all notes sorted by last modified (newest first)."""
    files = [f for f in os.listdir(NOTES_DIR) if f.endswith('.md')]
    notes = [note_from_file(f) for f in files]
    notes.sort(key=lambda n: n['updated'], reverse=True)
    return jsonify(notes)


@app.route('/api/notes/<note_id>', methods=['GET'])
def get_note(note_id):
    """Return a single note by id."""
    path = os.path.join(NOTES_DIR, f'{note_id}.md')
    if not os.path.exists(path):
        return jsonify({'error': 'Note not found'}), 404
    return jsonify(note_from_file(f'{note_id}.md'))


@app.route('/api/notes/<note_id>', methods=['POST'])
def save_note(note_id):
    """Create or overwrite a note file."""
    data = request.get_json(force=True)
    content = data.get('content', '')
    path = os.path.join(NOTES_DIR, f'{note_id}.md')
    try:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(content)
        return jsonify({'status': 'saved', 'id': note_id})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/notes/<note_id>', methods=['DELETE'])
def delete_note(note_id):
    """Delete a note file from disk."""
    path = os.path.join(NOTES_DIR, f'{note_id}.md')
    if not os.path.exists(path):
        return jsonify({'error': 'Note not found'}), 404
    try:
        os.remove(path)
        return jsonify({'status': 'deleted', 'id': note_id})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/notes/<old_id>/rename', methods=['POST'])
def rename_note(old_id):
    """Rename a note file (old_id → new slugified title)."""
    data = request.get_json(force=True)
    new_title = data.get('title', '').strip()
    if not new_title:
        return jsonify({'error': 'Title required'}), 400

    new_id = slugify(new_title)
    old_path = os.path.join(NOTES_DIR, f'{old_id}.md')
    new_path = os.path.join(NOTES_DIR, f'{new_id}.md')

    if not os.path.exists(old_path):
        return jsonify({'error': 'Note not found'}), 404

    # If same name, no rename needed
    if old_path == new_path:
        return jsonify({'status': 'unchanged', 'id': new_id})

    # If new name already exists, avoid collision
    if os.path.exists(new_path):
        new_id = f'{new_id}-{int(datetime.now().timestamp())}'
        new_path = os.path.join(NOTES_DIR, f'{new_id}.md')

    try:
        os.rename(old_path, new_path)
        return jsonify({'status': 'renamed', 'old_id': old_id, 'new_id': new_id})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    print('\n  ✦ Inkwell Notes running at http://localhost:5000\n')
    app.run(debug=True, port=5000)
