import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { checarAuth, login } from "./auth.api.ts";
import { ApiError } from "../../services/api.ts";
import { telaSimples, btnPrimario, input as inputCls, erro as erroCls } from "../../lib/ui.ts";

// Porta de entrada: checa o cookie de auth. Se válido, renderiza o app; senão,
// mostra a tela de login. O cookie persiste entre aberturas do PWA (item 4).
export function AuthGate({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ["auth"], queryFn: checarAuth, retry: false });
  const [senha, setSenha] = useState("");
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (q.isLoading) {
    return <main className={`${telaSimples} grid place-items-center`}><p className="text-neutral-500">Carregando…</p></main>;
  }
  if (!q.isError) return <>{children}</>;

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErroMsg(null);
    try {
      await login(senha);
      await q.refetch();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setErroMsg("Senha incorreta");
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
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" autoFocus className={inputCls} />
        {erroMsg && <p className={`${erroCls} mt-3`}>{erroMsg}</p>}
        <button type="submit" disabled={enviando || !senha} className={`${btnPrimario} mt-4`}>{enviando ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
