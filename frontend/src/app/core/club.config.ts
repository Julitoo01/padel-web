// Datos del club que se muestran en la web (en React venían de variables VITE_CLUB_*).
// En Angular no hay import.meta.env por defecto: los datos fijos viven aquí,
// en un único sitio, y los componentes los importan.
export const CLUB = {
  name: 'el club',
  phone: '',
  city: 'A Coruña',
  address: '',
  locationUrl: 'https://www.google.com/maps/search/?api=1&query=A%20Coru%C3%B1a',
  courts: 6,
  courtType: 'indoor de cristal',
  openTime: '16:00',
  closeTime: '02:30',
  // Precio por duración en euros (24 €/h)
  prices: { 60: 24, 90: 36 } as Record<number, number>,
};

// Franjas del día de club: unidades de 30 minutos desde las 16:00 hasta las 02:00 (inicio).
export const OPEN_MINUTES = 16 * 60;
export const CLOSE_MINUTES = 26 * 60 + 30; // 02:30 del día siguiente

// URL del backend. Vacía = mismo dominio (Flask sirve la web y la API).
// En desarrollo `ng serve` redirige /api a Flask con proxy.conf.json.
export const API_URL = '';

/** Enlace tel: del club (sin espacios). */
export const CLUB_PHONE_HREF = CLUB.phone ? `tel:${CLUB.phone.replace(/\s+/g, '')}` : '';
