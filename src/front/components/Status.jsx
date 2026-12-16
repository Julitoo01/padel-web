// Estados comunes de las páginas: cargando, vacío y error con reintento.

export const Loading = ({ text = "Cargando…", className = "" }) => (
  <div className={`pw-loading ${className}`} role="status" aria-live="polite">
    <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>
    <span>{text}</span>
  </div>
);

export const EmptyState = ({ icon = "fa-circle-info", title, children, action }) => (
  <div className="pw-empty">
    <i className={`fa-solid ${icon} pw-empty-icon`} aria-hidden="true"></i>
    <p className="pw-empty-title">{title}</p>
    {children && <p className="pw-empty-text">{children}</p>}
    {action}
  </div>
);

export const ErrorState = ({ message, onRetry }) => (
  <div className="alert alert-danger d-flex flex-wrap align-items-center gap-2" role="alert">
    <span className="me-auto">
      <i className="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>
      {message}
    </span>
    {onRetry && (
      <button type="button" className="btn btn-sm btn-outline-danger" onClick={onRetry}>
        Reintentar
      </button>
    )}
  </div>
);
