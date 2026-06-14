import { useEffect, useState } from "react";
import { ativarNotificacoes, desativarNotificacoes, estaInscrito } from "../features/push/push.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, card, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function MaisPage() {
  const [notif, setNotif] = useState<boolean | null>(null);
  const [notifMsg, setNotifMsg] = useState("");

  useEffect(() => {
    void estaInscrito().then(setNotif);
  }, []);

  async function alternarNotif() {
    setNotifMsg("");
    try {
      if (notif) {
        await desativarNotificacoes();
        setNotif(false);
      } else {
        await ativarNotificacoes();
        setNotif(true);
      }
    } catch (e) {
      setNotifMsg((e as Error).message);
    }
  }

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <h1 className={tituloPagina}>Mais</h1>
      </header>

      <section className="px-5 pt-6">
        <div className={`${card} p-5`}>
          <h2 className="mb-1 font-bold">Notificações</h2>
          <p className="mb-3 text-sm text-neutral-400">
            Aviso de fim de descanso na tela bloqueada (precisa do app instalado na tela inicial).
          </p>
          <button
            type="button"
            onClick={() => void alternarNotif()}
            className={
              notif
                ? "w-full rounded-full bg-neutral-800 py-3 font-semibold text-neutral-200"
                : btnPrimario
            }
          >
            {notif === null
              ? "Verificando..."
              : notif
                ? "Desativar notificações"
                : "Ativar notificações"}
          </button>
          {notifMsg && <p className="mt-2 text-sm text-amber-300">{notifMsg}</p>}
        </div>
      </section>

      <section className="px-5 pt-4 pb-24">
        <p className="text-sm text-neutral-500">Hércules — app pessoal de treino.</p>
      </section>

      <BottomNav />
    </main>
  );
}
