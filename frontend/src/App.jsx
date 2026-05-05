import { useEffect, useMemo, useState } from "react";
import {
  getMe,
  listProjects,
  listTasks,
  signup,
  login,
  createProject,
  createTask,
  listUsers,
  updateTask,
} from "./api";

const initialForm = { name: "", email: "", password: "" };
const initialProject = { name: "", description: "", due_date: "", status: "Active" };
const initialTask = { title: "", description: "", due_date: "", status: "To Do", priority: "Medium", project_id: "", assignee_id: "" };

const STATUS_OPTIONS = ["To Do", "In Progress", "Review", "Done"];
const PRIORITY_OPTIONS = ["Low", "Medium", "High"];
const PROJECT_STATUS_OPTIONS = ["Active", "Completed", "Archived"];

function App() {
  const [token, setToken] = useState(localStorage.getItem("teamtask_token") || "");
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [form, setForm] = useState(initialForm);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [projectForm, setProjectForm] = useState(initialProject);
  const [taskForm, setTaskForm] = useState(initialTask);
  const [error, setError] = useState("");
  const [page, setPage] = useState("projects");
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === "Admin";

  const filteredTasks = useMemo(() => {
    if (!selectedProject) return tasks;
    return tasks.filter((task) => task.project_id === selectedProject.id);
  }, [tasks, selectedProject]);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    getMe(token)
      .then((me) => {
        setUser(me);
        return Promise.all([listProjects(token), listTasks(token), isAdmin ? listUsers(token) : Promise.resolve([])]);
      })
      .then(([projectsRes, tasksRes, usersRes]) => {
        setProjects(projectsRes);
        setTasks(tasksRes);
        setUsers(usersRes || []);
        setError("");
      })
      .catch((err) => {
        console.error(err);
        if (err.status === 401) {
          logout();
        } else {
          setError(err.message || "Unable to load data.");
        }
      })
      .finally(() => setLoading(false));
  }, [token, isAdmin]);

  const setAuthToken = (accessToken) => {
    localStorage.setItem("teamtask_token", accessToken);
    setToken(accessToken);
  };

  const logout = () => {
    localStorage.removeItem("teamtask_token");
    setToken("");
    setUser(null);
    setProjects([]);
    setTasks([]);
    setUsers([]);
    setSelectedProject(null);
    setPage("projects");
  };

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthError("");
    try {
      const payload = {
        name: form.name,
        email: form.email,
        password: form.password,
      };
      const result = authMode === "login" ? await login(payload) : await signup(payload);
      setAuthToken(result.access_token);
      setForm(initialForm);
    } catch (err) {
      setAuthError(err.message || "Login failed.");
    }
  };

  const refreshData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [projectsRes, tasksRes, usersRes] = await Promise.all([
        listProjects(token),
        listTasks(token),
        isAdmin ? listUsers(token) : Promise.resolve([]),
      ]);
      setProjects(projectsRes);
      setTasks(tasksRes);
      setUsers(usersRes || []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to refresh data.");
    } finally {
      setLoading(false);
    }
  };

  const handleProjectSubmit = async (event) => {
  event.preventDefault();
  setError("");

  if (projectForm.name.trim().length < 2) {
    setError("Project name must be at least 2 characters");
    return;
  }

  const payload = {
    name: projectForm.name.trim(),
    description: projectForm.description
      ? projectForm.description.trim()
      : null,
    status: projectForm.status.trim(),
    due_date: projectForm.due_date?.trim() || null,
  };

  console.log("FINAL PAYLOAD:", payload);

  try {
    const created = await createProject(payload, token);
    console.log("CREATED PROJECT:", created);

    setProjects([created, ...projects]);
    setProjectForm(initialProject);

  } catch (err) {
    console.log("FULL ERROR:", err);
    setError(err.message || "Unable to create project.");
  }
};

  const handleTaskSubmit = async (event) => {
    event.preventDefault();
    if (!taskForm.project_id) {
      setError("Please choose a project for the task.");
      return;
    }
    setError("");
    try {
      const payload = {
        title: taskForm.title.trim(),
        description: taskForm.description.trim() || null,
        status: taskForm.status,
        priority: taskForm.priority,
        due_date: taskForm.due_date ? taskForm.due_date : null,
        project_id: Number(taskForm.project_id),
        assignee_id: taskForm.assignee_id ? Number(taskForm.assignee_id) : null,
      };
      const created = await createTask(payload, token);
      setTasks([created, ...tasks]);
      setTaskForm(initialTask);
    } catch (err) {
      setError(err.message || "Unable to create task.");
    }
  };

  const handleTaskStatusChange = async (task, nextStatus) => {
    try {
      const updated = await updateTask(task.id, { status: nextStatus }, token);
      setTasks((current) => current.map((item) => (item.id === task.id ? updated : item)));
    } catch (err) {
      setError(err.message || "Unable to update task status.");
    }
  };

  if (!token) {
    return (
      <div className="app-shell">
        <div className="auth-card">
          <h1>Team Task Manager</h1>
          <div className="toggle-row">
            <button className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Login</button>
            <button className={authMode === "signup" ? "active" : ""} onClick={() => setAuthMode("signup")}>Sign up</button>
          </div>
          <form onSubmit={handleAuthSubmit} className="auth-form">
            {authMode === "signup" && (
              <label>
                Name
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
              </label>
            )}
            <label>
              Email
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </label>
            <label>
              Password
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} />
            </label>
            {authError && <div className="error-message">{authError}</div>}
            <button type="submit" className="primary">{authMode === "login" ? "Login" : "Create account"}</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>Team Task Manager</h1>
          <p>{user?.name} ({user?.role})</p>
        </div>
        <div className="button-row">
          <button onClick={() => setPage("projects")} className={page === "projects" ? "active" : ""}>Projects</button>
          <button onClick={() => setPage("tasks")} className={page === "tasks" ? "active" : ""}>Tasks</button>
          <button onClick={() => setPage("account")} className={page === "account" ? "active" : ""}>Account</button>
          <button className="secondary" onClick={logout}>Logout</button>
        </div>
      </header>

      <main>
        {loading && <div className="loading">Loading...</div>}
        {error && <div className="error-message">{error}</div>}

        {page === "projects" && (
          <section className="panel-grid">
            <div className="panel">
              <h2>Projects</h2>
              <div className="project-list">
                {projects.length === 0 ? <p>No projects yet.</p> : projects.map((project) => (
                  <button
                    key={project.id}
                    className={selectedProject?.id === project.id ? "project-card selected" : "project-card"}
                    onClick={() => setSelectedProject(project)}
                  >
                    <strong>{project.name}</strong>
                    <span>{project.status}</span>
                    <span>{project.due_date || "No due date"}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="panel">
              <h2>{selectedProject ? "Project details" : "Select a project"}</h2>
              {selectedProject ? (
                <div className="project-details">
                  <p>{selectedProject.description || "No description."}</p>
                  <p><strong>Members</strong></p>
                  <ul>
                    {selectedProject.members.map((member) => (
                      <li key={member.id}>{member.user.name} ({member.user.role})</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p>Pick a project to view members.</p>
              )}
              {isAdmin && (
                <form className="card-form" onSubmit={handleProjectSubmit}>
                  <h3>Create Project</h3>
                  <label>
                    Name
                    <input value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} required />
                  </label>
                  <label>
                    Description
                    <textarea value={projectForm.description} onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })} />
                  </label>
                  <label>
                    Due date
                    <input type="date" value={projectForm.due_date} onChange={(e) => setProjectForm({ ...projectForm, due_date: e.target.value })} />
                  </label>
                  <label>
                    Status
                    <select value={projectForm.status} onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}>
                      {PROJECT_STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                  <button type="submit" className="primary">Create Project</button>
                </form>
              )}
            </div>
          </section>
        )}

        {page === "tasks" && (
          <section className="panel-grid">
            <div className="panel">
              <div className="panel-header">
                <h2>Tasks</h2>
                <span>{filteredTasks.length} task{filteredTasks.length === 1 ? "" : "s"}</span>
              </div>
              {filteredTasks.length === 0 ? (
                <p>No tasks found. Create one or select a different project.</p>
              ) : (
                <div className="task-list">
                  {filteredTasks.map((task) => (
                    <div key={task.id} className="task-card">
                      <div className="task-card-header">
                        <h3>{task.title}</h3>
                        <span>{task.priority}</span>
                      </div>
                      <p>{task.description || "No description."}</p>
                      <div className="task-meta">
                        <span>Project: {task.project.name}</span>
                        <span>Assignee: {task.assignee?.name || "Unassigned"}</span>
                        <span>Status: {task.status}</span>
                        <span>Due: {task.due_date || "None"}</span>
                      </div>
                      <div className="task-actions">
                        {STATUS_OPTIONS.map((status) => (
                          <button
                            key={status}
                            disabled={status === task.status}
                            onClick={() => handleTaskStatusChange(task, status)}
                          >
                            {status}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isAdmin && (
              <div className="panel">
                <form className="card-form" onSubmit={handleTaskSubmit}>
                  <h3>Create Task</h3>
                  <label>
                    Title
                    <input value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} required />
                  </label>
                  <label>
                    Description
                    <textarea value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} />
                  </label>
                  <label>
                    Project
                    <select value={taskForm.project_id} onChange={(e) => setTaskForm({ ...taskForm, project_id: e.target.value })} required>
                      <option value="">Choose project</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Assignee
                    <select value={taskForm.assignee_id} onChange={(e) => setTaskForm({ ...taskForm, assignee_id: e.target.value })}>
                      <option value="">Unassigned</option>
                      {users.map((member) => (
                        <option key={member.id} value={member.id}>{member.name} ({member.role})</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status
                    <select value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}>
                      {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                  <label>
                    Priority
                    <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}>
                      {PRIORITY_OPTIONS.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                    </select>
                  </label>
                  <label>
                    Due date
                    <input type="date" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} />
                  </label>
                  <button type="submit" className="primary">Create Task</button>
                </form>
              </div>
            )}
          </section>
        )}

        {page === "account" && (
          <section className="panel-grid">
            <div className="panel">
              <h2>Account</h2>
              <p><strong>Name:</strong> {user.name}</p>
              <p><strong>Email:</strong> {user.email}</p>
              <p><strong>Role:</strong> {user.role}</p>
              <p><strong>Active:</strong> {user.is_active ? "Yes" : "No"}</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
