import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { StoreProvider, useStore } from "./store/StoreContext";
import { AuthPage } from "./components/AuthPage";
import { AppShell } from "./components/AppShell";
import Dashboard from "./pages/Dashboard";
import Stock from "./pages/Stock";
import Movements from "./pages/Movements";
import Transfers from "./pages/Transfers";
import Lots from "./pages/Lots";
import Inventory from "./pages/Inventory";
import Alerts from "./pages/Alerts";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import "./styles/auth.css";
import "./styles/app.css";

function Gate() {
  const { user } = useStore();
  if (!user) return <AuthPage />;
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="stock" element={<Stock />} />
        <Route path="mouvements" element={<Movements />} />
        <Route path="transferts" element={<Transfers />} />
        <Route path="lots" element={<Lots />} />
        <Route path="inventaires" element={<Inventory />} />
        <Route path="alertes" element={<Alerts />} />
        <Route path="rapports" element={<Reports />} />
        <Route path="parametres" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </StoreProvider>
  );
}
