# Team Task Manager

A full-stack project management app with React on the frontend and FastAPI on the backend.

## Features

- Signup and login with JWT authentication
- Admin and Member role-based access control
- Project creation and team membership management
- Task creation, assignment, priority, due dates, and status tracking
- Dashboard totals for projects, tasks, assigned work, status counts, and overdue tasks
- SQLite database with SQLAlchemy relationships and Pydantic validation

## Project Structure

```text
backend/
  app/
    main.py          FastAPI routes
    models.py        SQLAlchemy models and relationships
    schemas.py       Pydantic request/response validation
    auth.py          Password hashing and JWT helpers
    dependencies.py  Current-user and RBAC dependencies
frontend/
  src/
    App.jsx          React application
    api.js           API client and constants
    styles.css       UI styling
```

## Backend Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000`. Interactive docs are available at `http://localhost:8000/docs`.

The first user who signs up becomes `Admin`. Later signups become `Member`.

## Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The React app runs at `http://localhost:5173`.

To point the frontend at a different API URL, create `frontend/.env`:

```text
VITE_API_URL=http://localhost:8000
```

## Main API Routes

- `POST /auth/signup`
- `POST /auth/login`
- `GET /users/me`
- `GET /users`
- `GET /projects`
- `POST /projects`
- `POST /projects/{project_id}/members`
- `GET /tasks`
- `POST /tasks`
- `PATCH /tasks/{task_id}`
- `GET /dashboard`
