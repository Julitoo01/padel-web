import {
  createBrowserRouter,
  createRoutesFromElements,
  Route,
} from "react-router-dom";

import { App } from "./App";

import { Home } from "./pages/Home";
import { Courts } from "./pages/Courts";
import { Classes } from "./pages/Classes";
import { Tournaments } from "./pages/Tournaments";
import { Ranking } from "./pages/Ranking";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { PaymentSuccess } from "./pages/PaymentSuccess";
import { PaymentCancel } from "./pages/PaymentCancel";
import { ClubPanel } from "./pages/ClubPanel";
import { Profile } from "./pages/Profile";

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route path="/" element={<App />}>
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
    </Route>
  )
);