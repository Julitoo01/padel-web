import { TestBed } from '@angular/core/testing';
import { TourService } from './tour.service';
import { buildSteps } from './tour.steps';

describe('recorrido guiado', () => {
  beforeEach(() => sessionStorage.clear());

  it('sin sesión no enseña el perfil ni el botón de subir resultado', () => {
    const targets = buildSteps(false).map((s) => s.target);
    expect(targets).not.toContain('perfil');
    expect(targets).not.toContain('ranking-upload');
    expect(buildSteps(true).map((s) => s.target)).toEqual(expect.arrayContaining(['perfil', 'ranking-upload']));
  });

  it('empieza y termina en la portada, y solo el último paso es el final', () => {
    const steps = buildSteps(true);
    expect([steps[0].route, steps.at(-1)!.route]).toEqual(['/', '/']);
    expect(steps.map((s) => !!s.final).indexOf(true)).toBe(steps.length - 1);
  });

  it('recuerda el paso al recargar y lo olvida al salir', () => {
    const tour = TestBed.inject(TourService);
    tour.start(true);
    tour.goTo(3);
    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(TourService);
    expect(reloaded.state()).toEqual({ step: 3, isNew: true });
    reloaded.close();
    TestBed.resetTestingModule();
    expect(TestBed.inject(TourService).state()).toBeNull();
  });
});
