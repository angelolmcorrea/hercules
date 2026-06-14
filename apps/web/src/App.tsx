import { useState } from "react";
import { Routes, Route, Link } from "react-router-dom";
import { ativarNotificacoes, testarNotificacao } from "./features/push/push.ts";
import { ExerciciosPage } from "./routes/ExerciciosPage.tsx";
import { ExercicioDetalhePage } from "./routes/ExercicioDetalhePage.tsx";
import { RotinasPage } from "./routes/RotinasPage.tsx";
import { RotinaEditorPage } from "./routes/RotinaEditorPage.tsx";
import { ExercicioNovoPage } from "./routes/ExercicioNovoPage.tsx";

function HomePage() {
  const [msg, setMsg] = useState("");
  async function onAtivar() {
    try {
      await ativarNotificacoes();
      setMsg("Notificações ativadas neste aparelho.");
    } catch (e) {
      setMsg(`Falhou: ${(e as Error).message}`);
    }
  }
  async function onTestar() {
    try {
      const r = await testarNotificacao(5);
      setMsg(`Teste agendado (${r.agendados} device(s)) — bloqueie a tela; chega em ~5s.`);
    } catch (e) {
      setMsg(`Falhou: ${(e as Error).message}`);
    }
  }
  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Hércules</h1>
      <Link to="/exercicios" className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold">Ver exercícios</Link>
      <Link to="/rotinas" className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold">Minhas rotinas</Link>
      <button onClick={onAtivar} className="rounded-lg bg-slate-700 px-5 py-3 font-semibold">Ativar notificações</button>
      <button onClick={onTestar} className="rounded-lg bg-slate-700 px-5 py-3 font-semibold">Testar notificação (5s)</button>
      {msg && <p className="text-center text-sm text-amber-300">{msg}</p>}
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/exercicios" element={<ExerciciosPage />} />
      <Route path="/exercicios/novo" element={<ExercicioNovoPage />} />
      <Route path="/exercicios/:id" element={<ExercicioDetalhePage />} />
      <Route path="/rotinas" element={<RotinasPage />} />
      <Route path="/rotinas/:id" element={<RotinaEditorPage />} />
    </Routes>
  );
}
