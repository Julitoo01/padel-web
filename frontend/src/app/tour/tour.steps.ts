// Pasos del recorrido guiado: en qué página va cada uno, qué resalta y qué explica.

export interface TourStep {
  route: string;
  /** Valor del atributo data-tour del elemento que se resalta. */
  target?: string;
  title: string;
  text: string;
  final?: boolean;
}

export function buildSteps(loggedIn: boolean, clubPhone = ''): TourStep[] {
  const steps: (TourStep | false)[] = [
    {
      route: '/',
      title: 'Te enseñamos la web en un minuto',
      text: 'Vamos a ver cómo reservar pista, apuntarte a torneos y seguir tu ranking. Puedes salir cuando quieras.',
    },
    {
      route: '/',
      target: 'menu',
      title: 'Todo está en el menú',
      text: 'Reservar pista, Clases, Torneos y Ranking. Lo tienes siempre arriba, en cualquier página.',
    },
    {
      route: '/courts',
      target: 'days',
      title: '1. Elige el día',
      text: 'Puedes ver esta semana y las siguientes con las flechas.',
    },
    {
      route: '/courts',
      target: 'duration',
      title: '2. ¿Una hora o una y media?',
      text: 'El precio cambia según lo que elijas.',
    },
    {
      route: '/courts',
      target: 'grid',
      title: '3. Toca la hora a la que quieres empezar',
      text: 'En verde, las pistas libres; en rojo, las ocupadas. Al tocar una casilla verde, abajo aparece «Pagar y reservar». La pista es tuya en cuanto completas el pago.',
    },
    {
      route: '/courts',
      target: 'chat',
      title: 'O pídelo por el chat',
      text: 'Escribe algo como «mañana a las 20:00, hora y media» y el chat te busca hueco y te deja la reserva lista para pagar. También responde dudas de horarios y precios.',
    },
    {
      route: '/tournaments',
      target: 'tournament',
      title: 'Torneos del club',
      text: 'Aquí ves fecha, nivel, precio y plazas libres. Pulsa «Inscribir pareja» y elige a tu compañero (también necesita cuenta). El cuadro y los resultados salen aquí mismo.',
    },
    {
      route: '/ranking',
      target: loggedIn ? 'ranking-upload' : undefined,
      title: 'Ranking del club',
      text: 'Después de cada partido, uno de los cuatro jugadores sube el resultado. Apareces en la clasificación a partir de 5 partidos. Los torneos también cuentan.',
    },
    {
      route: '/classes',
      target: 'classes-phone',
      title: 'Clases con los profesores',
      text: `Conoce a cada profesor y su nivel. Las clases se reservan llamando al club${clubPhone ? `: ${clubPhone}` : ''}.`,
    },
    loggedIn && {
      route: '/',
      target: 'perfil',
      title: 'Tu perfil',
      text: 'Aquí tienes tus próximas reservas, tu nivel, tus torneos y tu posición en el ranking.',
    },
    {
      route: '/',
      title: '¡Listo para jugar!',
      text: 'Si te queda alguna duda, pregunta al chat o llama al club. Puedes repetir este recorrido desde «Cómo funciona», en el pie de la página.',
      final: true,
    },
  ];
  return steps.filter((step): step is TourStep => step !== false);
}
