import { Suspense, lazy, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Navbar } from "./components/Navbar";
import { Footer } from "./components/Footer";
import { Loading } from "./components/Status";
import { GuidedTour } from "./components/GuidedTour";

// El chat se descarga aparte para que la primera carga sea más ligera
const ClubAssistant = lazy(() =>
  import("./components/ClubAssistant").then((module) => ({ default: module.ClubAssistant }))
);

export const App = () => {
  // El chat de reservas es para jugadores: no se muestra en el panel del club
  const { pathname } = useLocation();

  // Cada página nueva empieza arriba
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a href="#contenido" className="pw-skip">
        Saltar al contenido
      </a>
      <Navbar />

      <main id="contenido" tabIndex={-1}>
        <Suspense fallback={<Loading className="container my-5" />}>
          <Outlet />
        </Suspense>
      </main>

      <Footer />

      <GuidedTour />

      {!pathname.startsWith("/club") && (
        <Suspense fallback={null}>
          <ClubAssistant />
        </Suspense>
      )}
    </>
  );
};
