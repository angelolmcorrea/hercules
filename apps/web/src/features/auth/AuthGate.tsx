import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { login } from "./auth.api.ts";
import { useAuth } from "./useAuth.ts";
import { ApiError } from "../../services/api.ts";
import { IndicadorOffline } from "../../components/IndicadorOffline.tsx";
import { telaSimples, btnPrimario, input as inputCls, erro as erroCls } from "../../lib/ui.ts";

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
      </form>
    </main>
  );
}
