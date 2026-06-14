import { useState } from "react";
import { ativarNotificacoes, testarNotificacao } from "./features/push/push.ts";

export default function App() {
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
      <p className="text-slate-400 text-sm text-center">Esqueleto v0 — validando o pipeline de notificação.</p>
      <button onClick={onAtivar} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold">
        Ativar notificações
      </button>
      <button onClick={onTestar} className="rounded-lg bg-slate-700 px-5 py-3 font-semibold">
        Testar notificação (5s)
      </button>
      {msg && <p className="text-center text-sm text-amber-300">{msg}</p>}
    </main>
  );
}
