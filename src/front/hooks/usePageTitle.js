import { useEffect } from "react";

const SITE = "PadelWeb";

// Título de la pestaña del navegador para cada página
export const usePageTitle = (title) => {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : `${SITE} · Reserva de pistas de pádel en A Coruña`;
  }, [title]);
};
