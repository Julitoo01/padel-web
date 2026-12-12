// Cabecera común de las páginas interiores: banda oscura con antetítulo,
// título, texto corto y acciones a la derecha (mismo estilo que el perfil).
export const PageHeader = ({ eyebrow, title, children, actions }) => (
  <header className="pw-pagehead">
    <div className="container pw-pagehead-inner">
      <div className="pw-pagehead-main">
        {eyebrow && <div className="pw-eyebrow">{eyebrow}</div>}
        <h1 className="pw-pagehead-title">{title}</h1>
        {children && <div className="pw-pagehead-text">{children}</div>}
      </div>
      {actions && <div className="pw-pagehead-actions">{actions}</div>}
    </div>
  </header>
);
