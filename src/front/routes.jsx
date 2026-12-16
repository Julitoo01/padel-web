import { lazy } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Route,
} from "react-router-dom";

import { App } from "./App";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import { RouteError } from "./components/RouteError";

// La portada va en el paquete principal; el resto de páginas se descargan al abrirlas
const page = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })));

const Courts = page(() => import("./pages/Courts"), "Courts");
const Classes = page(() => import("./pages/Classes"), "Classes");
const Tournaments = page(() => import("./pages/Tournaments"), "Tournaments");
const Ranking = page(() => import("./pages/Ranking"), "Ranking");
const Login = page(() => import("./pages/Login"), "Login");
const Register = page(() => import("./pages/Register"), "Register");
const Profile = page(() => import("./pages/Profile"), "Profile");
const PaymentSuccess = page(() => import("./pages/PaymentSuccess"), "PaymentSuccess");
const PaymentCancel = page(() => import("./pages/PaymentCancel"), "PaymentCancel");
const ClubPanel = page(() => import("./pages/ClubPanel"), "ClubPanel");

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route path="/" element={<App />} errorElement={<RouteError />}>
      <Route errorElement={<RouteError />}>
        <Route index element={<Home />} />

        <Route path="courts" element={<Courts />} />
        <Route path="classes" element={<Classes />} />
        <Route path="tournaments" element={<Tournaments />} />
        <Route path="ranking" element={<Ranking />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="perfil" element={<Profile />} />
        <Route path="payment-success" element={<PaymentSuccess />} />
        <Route path="payment-cancel" element={<PaymentCancel />} />
        <Route path="club" element={<ClubPanel />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Route>
  )
);
