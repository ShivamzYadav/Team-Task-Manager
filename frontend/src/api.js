const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const handleResponse = async (response) => {
  const content = await response.json().catch(() => null);
  if (!response.ok) {
    const error = content?.detail || content?.message || response.statusText || "Request failed";
    const err = new Error(error);
    err.status = response.status;
    throw err;
  }
  return content;
};

const fetchJson = async (path, options = {}) => {
  const response = await fetch(`${API_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  return handleResponse(response);
};

const request = async (path, options = {}) => fetchJson(path, options);

export const signup = (payload) => request("/auth/signup", { method: "POST", body: JSON.stringify(payload) });
export const login = (payload) => request("/auth/login", { method: "POST", body: JSON.stringify(payload) });
export const getMe = (token) => request("/users/me", { headers: { Authorization: `Bearer ${token}` } });
export const listProjects = (token) => request("/projects", { headers: { Authorization: `Bearer ${token}` } });
export const createProject = (payload, token) => request("/projects", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
export const listTasks = (token) => request("/tasks", { headers: { Authorization: `Bearer ${token}` } });
export const createTask = (payload, token) => request("/tasks", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
export const updateTask = (taskId, payload, token) => request(`/tasks/${taskId}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
export const listUsers = (token) => request("/users", { headers: { Authorization: `Bearer ${token}` } });
