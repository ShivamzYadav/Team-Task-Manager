import os
from datetime import date

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from .auth import create_access_token, get_password_hash, verify_password
from .database import Base, engine, get_db
from .dependencies import get_current_user, require_admin, user_can_access_project
from .models import Project, ProjectMember, ProjectStatus, Task, TaskStatus, User, UserRole
from .schemas import (
    DashboardRead,
    DashboardStatus,
    MemberAdd,
    ProjectCreate,
    ProjectRead,
    ProjectUpdate,
    TaskCreate,
    TaskRead,
    TaskUpdate,
    Token,
    UserCreate,
    UserLogin,
    UserRead,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Team Task Manager API", version="1.0.0")

frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin, "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    errors = []
    for error in exc.errors():
        errors.append({
            "field": ".".join(str(x) for x in error["loc"][1:]),
            "message": error["msg"],
            "type": error["type"]
        })
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": errors},
    )


def serialize_task(task: Task) -> TaskRead:
    return TaskRead.model_validate(task)


def get_project_or_404(db: Session, project_id: int) -> Project:
    project = (
        db.query(Project)
        .options(joinedload(Project.members).joinedload(ProjectMember.user))
        .filter(Project.id == project_id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def get_task_or_404(db: Session, task_id: int) -> Task:
    task = (
        db.query(Task)
        .options(
            joinedload(Task.project).joinedload(Project.members).joinedload(ProjectMember.user),
            joinedload(Task.assignee),
        )
        .filter(Task.id == task_id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


def ensure_assignee_is_project_member(db: Session, project_id: int, assignee_id: int | None) -> None:
    if assignee_id is None:
        return
    user = db.get(User, assignee_id)
    if not user:
        raise HTTPException(status_code=400, detail="Assignee does not exist")
    if user.role == UserRole.admin:
        return
    membership = (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id == project_id, ProjectMember.user_id == assignee_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=400, detail="Assignee must be a member of the project")


@app.get("/")
def root():
    return {"message": "Team Task Manager API", "version": "1.0.0", "docs_url": "/docs"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/signup", response_model=Token, status_code=status.HTTP_201_CREATED)
def signup(payload: UserCreate, db: Session = Depends(get_db)):
    email = payload.email.lower()
    existing = db.query(User).filter(func.lower(User.email) == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email is already registered")

    user_count = db.query(User).count()
    role = UserRole.admin if user_count == 0 else UserRole.member
    user = User(
        name=payload.name.strip(),
        email=email,
        hashed_password=get_password_hash(payload.password),
        role=role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return Token(access_token=create_access_token(str(user.id)))


@app.post("/auth/login", response_model=Token)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")
    return Token(access_token=create_access_token(str(user.id)))


@app.get("/users/me", response_model=UserRead)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@app.get("/users", response_model=list[UserRead])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.name.asc()).all()


@app.get("/projects", response_model=list[ProjectRead])
def list_projects(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(Project).options(joinedload(Project.members).joinedload(ProjectMember.user))
    if current_user.role != UserRole.admin:
        query = query.join(ProjectMember).filter(ProjectMember.user_id == current_user.id)
    return query.order_by(Project.created_at.desc()).all()


@app.post("/projects", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, current_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    project = Project(
        name=payload.name.strip(),
        description=payload.description,
        status=payload.status,
        due_date=payload.due_date,
        created_by_id=current_user.id,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    db.add(ProjectMember(project_id=project.id, user_id=current_user.id))
    db.commit()
    return get_project_or_404(db, project.id)


@app.get("/projects/{project_id}", response_model=ProjectRead)
def get_project(project_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = get_project_or_404(db, project_id)
    if not user_can_access_project(db, current_user, project):
        raise HTTPException(status_code=403, detail="You do not have access to this project")
    return project


@app.patch("/projects/{project_id}", response_model=ProjectRead)
def update_project(
    project_id: int,
    payload: ProjectUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, project_id)
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(project, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return get_project_or_404(db, project_id)


@app.delete("/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    project = get_project_or_404(db, project_id)
    db.delete(project)
    db.commit()
    return None


@app.post("/projects/{project_id}/members", response_model=ProjectRead)
def add_project_member(
    project_id: int,
    payload: MemberAdd,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, project_id)
    user = db.get(User, payload.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    exists = (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id == project.id, ProjectMember.user_id == user.id)
        .first()
    )
    if not exists:
        db.add(ProjectMember(project_id=project.id, user_id=user.id))
        db.commit()
    return get_project_or_404(db, project_id)


@app.delete("/projects/{project_id}/members/{user_id}", response_model=ProjectRead)
def remove_project_member(
    project_id: int,
    user_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id == project_id, ProjectMember.user_id == user_id)
        .first()
    )
    if membership:
        db.delete(membership)
        db.commit()
    return get_project_or_404(db, project_id)


@app.get("/tasks", response_model=list[TaskRead])
def list_tasks(
    project_id: int | None = None,
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Task).options(
        joinedload(Task.project).joinedload(Project.members).joinedload(ProjectMember.user),
        joinedload(Task.assignee),
    )
    if project_id:
        query = query.filter(Task.project_id == project_id)
    if status_filter:
        query = query.filter(Task.status == status_filter)
    if current_user.role != UserRole.admin:
        query = query.join(ProjectMember, ProjectMember.project_id == Task.project_id).filter(
            or_(ProjectMember.user_id == current_user.id, Task.assignee_id == current_user.id)
        )
    return query.order_by(Task.due_date.is_(None), Task.due_date.asc(), Task.created_at.desc()).all()


@app.post("/tasks", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, current_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    project = get_project_or_404(db, payload.project_id)
    ensure_assignee_is_project_member(db, project.id, payload.assignee_id)
    task = Task(
        title=payload.title.strip(),
        description=payload.description,
        status=payload.status,
        priority=payload.priority,
        due_date=payload.due_date,
        project_id=project.id,
        assignee_id=payload.assignee_id,
        created_by_id=current_user.id,
    )
    db.add(task)
    db.commit()
    return get_task_or_404(db, task.id)


@app.patch("/tasks/{task_id}", response_model=TaskRead)
def update_task(
    task_id: int,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = get_task_or_404(db, task_id)
    if current_user.role != UserRole.admin and task.assignee_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only admins or assigned members can update this task")

    changes = payload.model_dump(exclude_unset=True)
    if current_user.role != UserRole.admin:
        restricted = set(changes.keys()) - {"status"}
        if restricted:
            raise HTTPException(status_code=403, detail="Members can only update task status")

    new_project_id = changes.get("project_id", task.project_id)
    new_assignee_id = changes.get("assignee_id", task.assignee_id)
    ensure_assignee_is_project_member(db, new_project_id, new_assignee_id)
    for field, value in changes.items():
        setattr(task, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return get_task_or_404(db, task_id)


@app.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    task = get_task_or_404(db, task_id)
    db.delete(task)
    db.commit()
    return None


@app.get("/dashboard", response_model=DashboardRead)
def dashboard(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project_query = db.query(Project)
    task_query = db.query(Task).options(
        joinedload(Task.project).joinedload(Project.members).joinedload(ProjectMember.user),
        joinedload(Task.assignee),
    )

    if current_user.role != UserRole.admin:
        project_query = project_query.join(ProjectMember).filter(ProjectMember.user_id == current_user.id)
        task_query = task_query.join(ProjectMember, ProjectMember.project_id == Task.project_id).filter(
            or_(ProjectMember.user_id == current_user.id, Task.assignee_id == current_user.id)
        )

    tasks = task_query.all()
    status_counts = {status_value: 0 for status_value in TaskStatus}
    for task in tasks:
        status_counts[task.status] += 1

    today = date.today()
    overdue = [
        task
        for task in tasks
        if task.due_date is not None and task.due_date < today and task.status != TaskStatus.done
    ]
    recent_tasks = sorted(tasks, key=lambda item: item.updated_at, reverse=True)[:8]

    return DashboardRead(
        total_projects=project_query.count(),
        total_tasks=len(tasks),
        overdue_tasks=len(overdue),
        assigned_to_me=sum(1 for task in tasks if task.assignee_id == current_user.id),
        tasks_by_status=[DashboardStatus(status=key, count=value) for key, value in status_counts.items()],
        recent_tasks=[serialize_task(task) for task in recent_tasks],
    )
