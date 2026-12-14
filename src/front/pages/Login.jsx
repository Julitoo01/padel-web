import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, setSession } from "../session";
import { usePageTitle } from "../hooks/usePageTitle";
import { PasswordInput } from "../components/PasswordInput";

export const Login = () => {
  usePageTitle("Entrar");
  const navigate = useNavigate();

  const [formData, setFormData] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleLogin = async (event) => {
    event.preventDefault();

    try {
      setLoading(true);
      setError("");

      const data = await api("/api/login", {
        method: "POST",
        auth: false,
        body: { email: formData.email.trim(), password: formData.password },
      });

      setSession(data.token, data.user);
      navigate(sessionStorage.getItem("pw_return_to") || "/");
    } catch (err) {
      setError(err.message || "No se pudo iniciar sesión");
      setLoading(false);
    }
  };

  return (
    <div className="container pw-auth">
      <div className="card shadow-sm">
        <div className="card-body p-4 p-md-5">
          <h1 className="h3 fw-bold mb-2 text-center">Entrar</h1>
          <p className="text-muted text-center mb-4">
            Accede para reservar pista y apuntarte a torneos.
          </p>

          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="mb-3">
              <label className="form-label" htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="form-control"
                name="email"
                value={formData.email}
                onChange={handleChange}
                autoComplete="email"
                inputMode="email"
                autoFocus
                required
              />
            </div>

            <div className="mb-4">
              <label className="form-label" htmlFor="login-password">Contraseña</label>
              <PasswordInput
                id="login-password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                autoComplete="current-password"
                required
              />
            </div>

            <button className="btn btn-success w-100" type="submit" disabled={loading}>
              {loading ? "Entrando…" : "Entrar"}
            </button>
          </form>

          <p className="text-center mt-4 mb-0">
            ¿No tienes cuenta?{" "}
            <Link to="/register" className="fw-semibold">
              Crear cuenta
            </Link>
          </p>
          <p className="text-center text-muted small mt-2 mb-0">
            ¿Has olvidado la contraseña? Llama al club y te ayudamos.
          </p>
        </div>
      </div>
    </div>
  );
};
