import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Photo {
  src: string | null;
  title: string;
  text: string;
}

// Fotos de la portada. Para poner las fotos reales del club, cópialas en
// frontend/public/club/ y pon la ruta en `src` (por ejemplo '/club/pistas.jpg').
// Mientras `src` sea null se muestra el dibujo de una pista.
const CLUB_GALLERY: Photo[] = [
  { src: null, title: 'Nuestras instalaciones', text: '6 pistas de cristal cubiertas' },
  { src: null, title: 'Torneos', text: 'Americanos y ligas durante todo el año' },
  { src: null, title: 'Escuela', text: 'Clases para todos los niveles' },
  { src: null, title: 'Vestuarios y cafetería', text: 'Para antes y después del partido' },
  { src: null, title: 'Ambiente', text: 'Una comunidad de jugadores' },
];

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.html',
})
export class Home {
  protected readonly gallery = CLUB_GALLERY;

  protected readonly facts = [
    { value: '6', label: 'Pistas de cristal cubiertas' },
    { value: '16:00 – 02:30', label: 'Abierto todos los días' },
    { value: '24 €/h', label: 'Precio por pista' },
    { value: '1h o 1h 30', label: 'Duración de la reserva' },
  ];

  protected readonly sections = [
    { to: '/courts', icon: 'fa-table-cells-large', title: 'Pistas', text: 'Disponibilidad y reserva online' },
    { to: '/classes', icon: 'fa-graduation-cap', title: 'Clases', text: 'Conoce a los profesores' },
    { to: '/tournaments', icon: 'fa-trophy', title: 'Torneos', text: 'Calendario e inscripciones' },
    { to: '/ranking', icon: 'fa-ranking-star', title: 'Ranking', text: 'Clasificación del club' },
  ];
}
