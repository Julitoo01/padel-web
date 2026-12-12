// Sesión del jugador (token JWT + datos básicos) y llamadas a la API con ella.

export const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

const SESSION_EVENT = "pw-session";

export const getToken = () => localStorage.getItem("token");

export const getUser = () => {
  try {
    const stored = localStorage.getItem("user");
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

export const setSession = (token, user) => {
  if (token) localStorage.setItem("token", token);
  if (user) localStorage.setItem("user", JSON.stringify(user));
  window.dispatchEvent(new Event(SESSION_EVENT));
};

export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  window.dispatchEvent(new Event(SESSION_EVENT));
};

// Avisa cuando se entra o se sale (también desde otra pestaña)
export const onSessionChange = (callback) => {
  const onStorage = (event) => {
    if (event.key === "token" || event.key === "user") callback();
  };
  window.addEventListener(SESSION_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
};

export const authHeaders = () => {
  const token = getToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

// fetch a /api con la sesión. Devuelve el JSON o lanza un Error con el mensaje del servidor.
export const api = async (path, { method = "GET", body } = {}) => {
  const response = await fetch(`${backendUrl}${path}`, {
    method,
    headers: authHeaders(),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));

  if (response.status === 401 || response.status === 422) {
    // Token caducado o no válido: se cierra la sesión para poder entrar de nuevo
    if (getToken()) clearSession();
    throw new Error(data.error || "Tu sesión ha caducado. Vuelve a iniciar sesión.");
  }
  if (!response.ok) {
    throw new Error(data.error || data.msg || "No se pudo completar la acción");
  }
  return data;
};
