import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { login } from "./auth.api.ts";
import { useAuth } from "./useAuth.ts";
import { ApiError } from "../../services/api.ts";
import { IndicadorOffline } from "../../components/IndicadorOffline.tsx";
import { telaSimples, btnPrimario, btnSecundario, input as inputCls, erro as erroCls } from "../../lib/ui.ts";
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

// Porta de entrada: checa o cookie de auth no boot. Se válido, renderiza o app;
// senão, mostra a tela de login (usuário + senha). O cookie persiste entre
// aberturas do PWA (item 4).
export function AuthGate({ children }: { children: ReactNode }) {
  const usuarioLogado = useAuth((s) => s.usuario);
  const carregando = useAuth((s) => s.carregando);
  const carregar = useAuth((s) => s.carregar);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (carregando) {
    return <main className={`${telaSimples} grid place-items-center`}><p className="text-neutral-500">Carregando…</p></main>;
  }
  if (usuarioLogado !== null) return <><IndicadorOffline />{children}</>;

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErroMsg(null);
    try {
      await login(usuario, senha);
      await carregar();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setErroMsg("Usuário ou senha incorretos");
      else if (err instanceof ApiError && err.status === 429) setErroMsg("Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      else setErroMsg("Erro ao entrar");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className={`${telaSimples} grid place-items-center px-6`}>
      <form onSubmit={entrar} className="w-full max-w-xs">
        <h1 className="mb-8 text-center font-display text-5xl uppercase tracking-wide text-acento">Hércules</h1>
        <input type="text" value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="Usuário" autoFocus autoCapitalize="none" autoCorrect="off" className={inputCls} />
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" className={`${inputCls} mt-3`} />
        {erroMsg && <p className={`${erroCls} mt-3`}>{erroMsg}</p>}
        <button type="submit" disabled={enviando || !usuario || !senha} className={`${btnPrimario} mt-4`}>{enviando ? "Entrando…" : "Entrar"}</button>
        <BotaoInstalar />
      </form>
    </main>
  );
}
