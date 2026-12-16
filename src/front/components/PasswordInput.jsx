import { useState } from "react";

// Campo de contraseña con botón para ver lo que se ha escrito (útil en el móvil)
export const PasswordInput = ({ id, ...props }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="pw-password">
      <input id={id} type={visible ? "text" : "password"} className="form-control" {...props} />
      <button
        type="button"
        className="pw-password-toggle"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-controls={id}
      >
        <i className={`fa-regular ${visible ? "fa-eye-slash" : "fa-eye"}`} aria-hidden="true"></i>
      </button>
    </div>
  );
};
