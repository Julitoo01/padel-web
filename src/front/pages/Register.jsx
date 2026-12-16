import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, setSession } from "../session";
import { usePageTitle } from "../hooks/usePageTitle";
import { PasswordInput } from "../components/PasswordInput";
import { startTour } from "../components/GuidedTour";

const LEVELS = ["Iniciación", "Intermedio", "Avanzado", "Competición"];

export const Register = () => {
  usePageTitle("Crear cuenta");
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    level: "Intermedio",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleRegister = async (event) => {
    event.preventDefault();

    if (formData.password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres");
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setError("Las contraseñas no coinciden");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const data = await api("/api/register", {
        method: "POST",
        auth: false,
        body: {
          name: formData.name.trim(),
          email: formData.email.trim(),
          password: formData.password,
          level: formData.level,
        },
      });

      setSession(data.token, data.user);
      // La primera vez se le enseña la web con el recorrido guiado
      navigate("/");
      startTour({ isNew: true });
    } catch (err) {
      setError(err.message || "No se pudo crear la cuenta");
      setLoading(false);
    }
  };

  return (
    <div className="container pw-auth">
      <div className="card shadow-sm">
        <div className="card-body p-4 p-md-5">
          <h1 className="h3 fw-bold mb-2 text-center">Crear cuenta</h1>
          <p className="text-muted text-center mb-4">
            Para reservar pista, apuntarte a torneos y salir en el ranking.
          </p>

          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleRegister}>
            <div className="mb-3">
              <label className="form-label" htmlFor="reg-name">Nombre y apellido</label>
              <input
                id="reg-name"
                type="text"
                className="form-control"
                name="name"
                value={formData.name}
                onChange={handleChange}
                autoComplete="name"
                autoFocus
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="reg-email">Email</label>
              <input
                id="reg-email"
                type="email"
                className="form-control"
                name="email"
                value={formData.email}
                onChange={handleChange}
                autoComplete="email"
                inputMode="email"
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="reg-password">Contraseña</label>
              <PasswordInput
                id="reg-password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                autoComplete="new-password"
                minLength={6}
                aria-describedby="reg-password-help"
                required
              />
              <div id="reg-password-help" className="form-text">Mínimo 6 caracteres.</div>
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="reg-confirm">Repite la contraseña</label>
              <PasswordInput
                id="reg-confirm"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>

            <div className="mb-4">
              <label className="form-label" htmlFor="reg-level">Tu nivel de juego</label>
              <select
                id="reg-level"
                className="form-select"
                name="level"
                value={formData.level}
                onChange={handleChange}
              >
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{level}</option>
                ))}
              </select>
            </div>

            <button className="btn btn-success w-100" type="submit" disabled={loading}>
              {loading ? "Creando cuenta…" : "Crear cuenta"}
            </button>
          </form>

          <p className="text-center mt-4 mb-0">
            ¿Ya tienes cuenta?{" "}
            <Link to="/login" className="fw-semibold">
              Entrar
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
