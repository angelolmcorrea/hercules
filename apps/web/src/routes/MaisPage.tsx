import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ativarNotificacoes, desativarNotificacoes, estaInscrito, testarNotificacao } from "../features/push/push.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { Seta } from "../components/Seta.tsx";
import { ehNativo } from "../lib/plataforma.ts";
import { resumoDoPlano } from "../features/plano/textos.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { useAuth } from "../features/auth/useAuth.ts";
import { tela, card, cardClicavel, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function MaisPage() {
  const admin = useAuth((s) => s.admin);
  const { plano } = useAcesso();
  const [notif, setNotif] = useState<boolean | null>(null);
  const [notifMsg, setNotifMsg] = useState("");
  const [testando, setTestando] = useState(false);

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

  // Dispara um push de teste em 5s (tempo de bloquear a tela) pra verificar se a
  // notificação de fim de descanso chega e emite som — sem simular um treino.
  async function testarNotif() {
    setNotifMsg("");
    setTestando(true);
    try {
      const { agendados } = await testarNotificacao(5);
      setNotifMsg(
        agendados > 0
          ? "Teste enviado. Bloqueie a tela — chega em ~5s."
          : "Nenhum device inscrito neste usuário. Reative as notificações.",
      );
    } catch (e) {
      setNotifMsg((e as Error).message);
    } finally {
      setTestando(false);
    }
  }

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <h1 className={tituloPagina}>Mais</h1>
      </header>

      {!ehNativo() && (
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
            {notif && (
              <button
                type="button"
                onClick={() => void testarNotif()}
                disabled={testando}
                className="mt-2 w-full rounded-full bg-neutral-800 py-3 font-semibold text-neutral-200 disabled:opacity-50"
              >
                {testando ? "Enviando..." : "Testar notificação"}
              </button>
            )}
            {notifMsg && <p className="mt-2 text-sm text-amber-300">{notifMsg}</p>}
          </div>
        </section>
      )}

      {(plano.origem === "gratis" || plano.origem === "assinatura") && (
        <section className="px-5 pt-4">
          <Link to="/assinatura" className={`${cardClicavel} flex items-center justify-between gap-3 p-5`}>
            <div>
              <h2 className="font-bold">Assinatura</h2>
              <p className="text-sm text-neutral-400">{resumoDoPlano(plano)}</p>
            </div>
            <Seta />
          </Link>
        </section>
      )}

      <section className="px-5 pt-4">
        <Link to="/exercicios" className={`${cardClicavel} flex items-center justify-between p-5`}>
          <div>
            <h2 className="font-bold">Explorar exercícios</h2>
            <p className="text-sm text-neutral-400">Vídeos e músculos de cada exercício</p>
          </div>
          <Seta />
        </Link>
      </section>

      <section className="px-5 pt-4">
        <Link to="/medidas" className={`${cardClicavel} flex items-center justify-between p-5`}>
          <div>
            <h2 className="font-bold">Medidas</h2>
            <p className="text-sm text-neutral-400">Peso, altura e objetivo</p>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-neutral-600" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
        </Link>
      </section>

      <section className="px-5 pt-4">
        <Link to="/conta" className={`${cardClicavel} flex items-center justify-between p-5`}>
          <div>
            <h2 className="font-bold">Minha conta</h2>
            <p className="text-sm text-neutral-400">Senha, sair e excluir conta</p>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-neutral-600" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
        </Link>
      </section>

      {admin && (
        <section className="px-5 pt-4">
          <Link to="/usuarios" className={`${cardClicavel} flex items-center justify-between p-5`}>
            <div>
              <h2 className="font-bold">Usuários</h2>
              <p className="text-sm text-neutral-400">Gerenciar acessos e permissões</p>
            </div>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-neutral-600" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
          </Link>
        </section>
      )}

      <section className="px-5 pt-4 pb-24">
        <p className="text-sm text-neutral-500">Hércules — app pessoal de treino.</p>
        <p className="flex gap-4 text-sm text-neutral-500">
          <Link to="/privacidade" className="underline">Privacidade</Link>
          <Link to="/termos" className="underline">Termos</Link>
          <Link to="/licencas" className="underline">Licenças</Link>
        </p>
      </section>

      <BottomNav />
    </main>
  );
}
