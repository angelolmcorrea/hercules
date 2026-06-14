import { useState } from "react";
import { Routes, Route, Link } from "react-router-dom";
import { ativarNotificacoes, testarNotificacao } from "./features/push/push.ts";
import { ExerciciosPage } from "./routes/ExerciciosPage.tsx";
import { ExercicioDetalhePage } from "./routes/ExercicioDetalhePage.tsx";
import { RotinasPage } from "./routes/RotinasPage.tsx";
import { RotinaEditorPage } from "./routes/RotinaEditorPage.tsx";
import { ExercicioNovoPage } from "./routes/ExercicioNovoPage.tsx";
import { SessaoPage } from "./routes/SessaoPage.tsx";
import { BottomNav } from "./components/BottomNav.tsx";
import { tela, cardClicavel, btnSecundario, tituloPagina } from "./lib/ui.ts";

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
    <main className={tela}>
      <div className="px-5 pt-10">
        <h1 className={tituloPagina}>Hércules</h1>
        <p className="mt-1 text-neutral-400">Seu treino, no seu ritmo.</p>
      </div>

      <section className="px-5 pt-6 flex flex-col gap-3">
        <Link
          to="/exercicios"
          className={`${cardClicavel} block px-5 py-6 flex items-center justify-between`}
        >
          <span className="text-lg font-semibold">Exercícios</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 18l6-6-6-6" />
          </svg>
        </Link>
        <Link
          to="/rotinas"
          className={`${cardClicavel} block px-5 py-6 flex items-center justify-between`}
        >
          <span className="text-lg font-semibold">Minhas rotinas</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 18l6-6-6-6" />
          </svg>
        </Link>
      </section>

      <section className="px-5 pt-6 flex flex-col gap-3">
        <p className="text-sm text-neutral-400">Notificações</p>
        <button onClick={onAtivar} className={btnSecundario}>Ativar notificações</button>
        <button onClick={onTestar} className={btnSecundario}>Testar notificação (5s)</button>
        {msg && <p className="text-sm text-amber-300">{msg}</p>}
      </section>

      <BottomNav />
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
      <Route path="/sessao/:id" element={<SessaoPage />} />
    </Routes>
  );
}
