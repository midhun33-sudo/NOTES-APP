# ✦ Inkwell Notes

A clean, local markdown notes manager. 3-panel layout — sidebar, editor, index.
Your `.md` files are the source of truth. No database. No cloud.

---

## Setup

```bash
pip install -r requirements.txt
python app.py
```

Open → http://localhost:5000

---

## Folder structure

```
inkwell/
├── app.py              ← Flask backend
├── requirements.txt
├── static/
│   ├── index.html      ← UI
│   ├── style.css       ← Styles
│   └── main.js         ← Frontend logic
└── notes/              ← All your .md files live here
```

---

## Keyboard shortcuts

| Shortcut      | Action         |
|---------------|----------------|
| Ctrl + N      | New note       |
| Ctrl + 1      | Edit mode      |
| Ctrl + 2      | Preview mode   |
| Ctrl + 3      | Split mode     |
| Escape        | Close modal    |

---

## API

| Method | Endpoint                  | Action              |
|--------|---------------------------|---------------------|
| GET    | /api/notes                | List all notes      |
| GET    | /api/notes/:id            | Get single note     |
| POST   | /api/notes/:id            | Save/create note    |
| DELETE | /api/notes/:id            | Delete note         |
| POST   | /api/notes/:id/rename     | Rename note file    |
