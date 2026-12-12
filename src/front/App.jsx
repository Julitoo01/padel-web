import { Outlet, useLocation } from "react-router-dom";
import { Navbar } from "./components/Navbar";
import { Footer } from "./components/Footer";
import { ClubAssistant } from "./components/ClubAssistant";

export const App = () => {
  // El chat de reservas es para jugadores: no se muestra en el panel del club
  const { pathname } = useLocation();

  return (
    <>
      <Navbar />

      <main>
        <Outlet />
      </main>

      <Footer />

      {!pathname.startsWith("/club") && <ClubAssistant />}
    </>
  );
};