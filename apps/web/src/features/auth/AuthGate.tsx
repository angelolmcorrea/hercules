import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "./useAuth.ts";
import { Entrada } from "./Entrada.tsx";
import { BoasVindas } from "./BoasVindas.tsx";
import { IndicadorOffline } from "../../components/IndicadorOffline.tsx";
import { ehNativo } from "../../lib/plataforma.ts";
import { telaSimples, btnSecundario } from "../../lib/ui.ts";
import { clearPwaPrompt, getPwaPrompt, isIOS, isStandalone } from "../../lib/pwa.ts";

function BotaoInstalar() {
  const [temPrompt, setTemPrompt] = useState(false);
  const [ios, setIos] = useState(false);
  const [instrucoes, setInstrucoes] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (isIOS()) { setIos(true); return; }
    if (getPwaPrompt()) setTemPrompt(true);

    const handler = () => setTemPrompt(true);
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  async function instalar() {
    if (ios) { setInstrucoes((v) => !v); return; }
    const prompt = getPwaPrompt();
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") clearPwaPrompt();
    setTemPrompt(false);
  }

  if (!temPrompt && !ios) return null;

  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        onClick={() => void instalar()}
        className={`${btnSecundario} flex w-full items-center justify-center gap-2 text-sm`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect width="14" height="20" x="5" y="2" rx="2" />
          <path d="M12 18h.01" />
        </svg>
        Instalar aplicativo
      </button>
      {instrucoes && (
        <div className="rounded-xl bg-neutral-800 px-4 py-3 text-sm text-neutral-200 space-y-1">
          <p className="font-semibold">Adicionar à Tela de Início:</p>
          <p>1. Toque em <strong>Compartilhar</strong> <span aria-hidden>⎋</span> na barra do Safari</p>
          <p>2. Role e toque em <strong>Adicionar à Tela de Início</strong></p>
          <button type="button" onClick={() => setInstrucoes(false)} className="mt-1 text-xs text-neutral-400 hover:text-neutral-200">
            Fechar
          </button>
        </div>
      )}
    </div>
  );
}

// Porta de entrada: confere a sessão ao abrir. Sem ela, mostra a entrada; conta nova
// passa pela escolha das fichas antes do app.
export function AuthGate({ children }: { children: ReactNode }) {
  const usuarioLogado = useAuth((s) => s.usuario);
  const carregando = useAuth((s) => s.carregando);
  const boasVindas = useAuth((s) => s.boasVindas);
  const carregar = useAuth((s) => s.carregar);
  useEffect(() => { void carregar(); }, [carregar]);

  if (carregando) return <main className={`${telaSimples} grid place-items-center`}><p className="text-neutral-500">Carregando…</p></main>;
  if (usuarioLogado === null) return <Entrada aoEntrar={carregar} extra={ehNativo() ? null : <BotaoInstalar />} />;
  if (boasVindas) return <BoasVindas aoConcluir={carregar} />;
  return <><IndicadorOffline />{children}</>;
}
