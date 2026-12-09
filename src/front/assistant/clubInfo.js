// Datos del club que usa el asistente. Se pueden sobrescribir con variables VITE_CLUB_*.
const env = (typeof import.meta.env === "object" && import.meta.env) || {};

export const CLUB = {
  name: env.VITE_CLUB_NAME || "el club",
  phone: env.VITE_CLUB_PHONE || "",
  // Misma dirección que el pie de página
  address: env.VITE_CLUB_ADDRESS || "Padel Pals, Abhur Al Junoobiyah, Jeddah 23734, Arabia Saudí",
  locationUrl: env.VITE_CLUB_LOCATION_URL || "",
  courts: 6,
  courtType: "indoor de cristal",
  openTime: "16:00",
  closeTime: "02:30",
  // Precio por duración en euros (24 €/h)
  prices: { 60: 24, 90: 36 },
};

// Franjas del día de club: unidades de 30 minutos desde las 16:00 hasta las 02:00 (inicio).
export const OPEN_MINUTES = 16 * 60;
export const CLOSE_MINUTES = 26 * 60 + 30; // 02:30 del día siguiente
