import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { trocarSenha, logout } from "../features/auth/auth.api.ts";
import { limparCacheApi } from "../features/auth/auth-offline.ts";
import { useAuth } from "../features/auth/useAuth.ts";
import { tela, card, input, rotulo, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function ContaPage() {
  const nav = useNavigate();
  const limpar = useAuth((s) => s.limpar);
  const usuario = useAuth((s) => s.usuario);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [msg, setMsg] = useState("");

  async function salvar() {
    setMsg("");
    try { await trocarSenha(atual, nova); setMsg("Senha alterada."); setAtual(""); setNova(""); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function sair() { await logout().catch(() => {}); await limparCacheApi(); limpar(); nav("/", { replace: true }); location.reload(); }

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link>
        <h1 className={`${tituloPagina} mt-1`}>Minha conta</h1>
        <p className="mt-1 text-sm text-neutral-400">Logado como <span className="text-acento">{usuario}</span></p>
      </header>
      <section className="px-5 pt-6">
        <div className={`${card} flex flex-col gap-3 p-5`}>
          <label className="block"><span className={rotulo}>Senha atual</span>
            <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} className={`${input} mt-1`} /></label>
          <label className="block"><span className={rotulo}>Nova senha</span>
            <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} className={`${input} mt-1`} /></label>
          <button type="button" onClick={() => void salvar()} className={btnPrimario}>Trocar senha</button>
          {msg && <p className="text-sm text-amber-300">{msg}</p>}
        </div>
        <button type="button" onClick={() => void sair()} className="mt-4 w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300">Sair</button>
      </section>
    </main>
  );
}
