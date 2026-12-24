import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ExerciciosPage } from "./routes/ExerciciosPage.tsx";
import { ExercicioDetalhePage } from "./routes/ExercicioDetalhePage.tsx";
import { TreinoPage } from "./routes/TreinoPage.tsx";
import { TreinosPage } from "./routes/TreinosPage.tsx";
import { TreinoDetalhePage } from "./routes/TreinoDetalhePage.tsx";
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
import { AssinaturaPage } from "./routes/AssinaturaPage.tsx";
import { EscolherFichaPage } from "./routes/EscolherFichaPage.tsx";
import { SincronizarPlano } from "./features/plano/SincronizarPlano.tsx";
import { BannerAtualizacao } from "./components/BannerAtualizacao.tsx";
import { BannerNotificacao } from "./components/BannerNotificacao.tsx";

// Lazy: tira o Recharts (pesado) do bundle inicial; só baixa ao abrir a evolução.
const ExercicioEvolucaoPage = lazy(() =>
  import("./routes/ExercicioEvolucaoPage.tsx").then((m) => ({ default: m.ExercicioEvolucaoPage })),
);

export default function App() {
  return (
    <>
    <SincronizarPlano />
    <BannerAtualizacao />
    <BannerNotificacao />
    <Suspense fallback={<p className="px-5 pt-6 text-neutral-400">Carregando...</p>}>
    <Routes>
      <Route path="/" element={<TreinoPage />} />
      <Route path="/treinos" element={<TreinosPage />} />
      <Route path="/treinos/:id" element={<TreinoDetalhePage />} />
      <Route path="/exercicios" element={<ExerciciosPage />} />
      <Route path="/exercicios/novo" element={<ExercicioNovoPage />} />
      <Route path="/exercicios/:id" element={<ExercicioDetalhePage />} />
      <Route path="/exercicios/:id/evolucao" element={<ExercicioEvolucaoPage />} />
      <Route path="/rotinas" element={<Navigate to="/treinos" replace />} />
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
      <Route path="/assinatura" element={<AssinaturaPage />} />
      <Route path="/escolher-ficha" element={<EscolherFichaPage />} />
      <Route path="/usuarios" element={<UsuariosPage />} />
    </Routes>
    </Suspense>
    </>
  );
}
