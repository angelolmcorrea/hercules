import { Routes, Route, Navigate } from "react-router-dom";
import { ExerciciosPage } from "./routes/ExerciciosPage.tsx";
import { ExercicioDetalhePage } from "./routes/ExercicioDetalhePage.tsx";
import { FichasPage } from "./routes/FichasPage.tsx";
import { RotinaEditorPage } from "./routes/RotinaEditorPage.tsx";
import { ExercicioNovoPage } from "./routes/ExercicioNovoPage.tsx";
import { SessaoPage } from "./routes/SessaoPage.tsx";
import { HistoricoPage } from "./routes/HistoricoPage.tsx";
import { SessaoDetalhePage } from "./routes/SessaoDetalhePage.tsx";
import { MedidasPage } from "./routes/MedidasPage.tsx";
import { MaisPage } from "./routes/MaisPage.tsx";
import { ContaPage } from "./routes/ContaPage.tsx";
import { UsuariosPage } from "./routes/UsuariosPage.tsx";
import { CorridaPage } from "./routes/CorridaPage.tsx";
import { CorridaAtivaPage } from "./routes/CorridaAtivaPage.tsx";
import { CorridaDetalhePage } from "./routes/CorridaDetalhePage.tsx";
import { ExercicioEvolucaoPage } from "./routes/ExercicioEvolucaoPage.tsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<FichasPage />} />
      <Route path="/exercicios" element={<ExerciciosPage />} />
      <Route path="/exercicios/novo" element={<ExercicioNovoPage />} />
      <Route path="/exercicios/:id" element={<ExercicioDetalhePage />} />
      <Route path="/exercicios/:id/evolucao" element={<ExercicioEvolucaoPage />} />
      <Route path="/rotinas" element={<Navigate to="/" replace />} />
      <Route path="/rotinas/:id" element={<RotinaEditorPage />} />
      <Route path="/sessao/:id" element={<SessaoPage />} />
      <Route path="/historico" element={<HistoricoPage />} />
      <Route path="/historico/:id" element={<SessaoDetalhePage />} />
      <Route path="/medidas" element={<MedidasPage />} />
      <Route path="/corrida" element={<CorridaPage />} />
      <Route path="/corrida/ativa" element={<CorridaAtivaPage />} />
      <Route path="/corrida/:id" element={<CorridaDetalhePage />} />
      <Route path="/mais" element={<MaisPage />} />
      <Route path="/conta" element={<ContaPage />} />
      <Route path="/usuarios" element={<UsuariosPage />} />
    </Routes>
  );
}
