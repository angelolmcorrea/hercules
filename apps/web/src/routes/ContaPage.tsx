import { useState } from "react";
import { Link } from "react-router-dom";
import type { ExcluirContaInput } from "@hercules/shared";
import { excluirConta, trocarSenha, logout } from "../features/auth/auth.api.ts";
import { BotaoGoogle } from "../features/auth/BotaoGoogle.tsx";
import { limparDadosLocais, temPendencia } from "../features/auth/dados-locais.ts";
import { carregar as carregarFila } from "../features/sessao/fila-salvamento.ts";
import { limparTokenNativo } from "../services/token-nativo.ts";
import { GERENCIAR_PLAY, resumoDoPlano } from "../features/plano/textos.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { useAuth } from "../features/auth/useAuth.ts";
import { tela, card, input, rotulo, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function ContaPage() {
  const limpar = useAuth((s) => s.limpar);
  const usuario = useAuth((s) => s.usuario);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [msg, setMsg] = useState("");
  const metodo = useAuth((s) => s.metodo);
  const email = useAuth((s) => s.email);
  const { plano } = useAcesso();
  // Suspensa, pausada ou em análise ainda pode cobrar; só a encerrada e a já cancelada não.
  const aindaCobra = plano.estado !== null && plano.estado !== "encerrada" && plano.estado !== "cancelada";
  const [excluindo, setExcluindo] = useState(false);
  const [senhaExcluir, setSenhaExcluir] = useState("");
  const [msgExcluir, setMsgExcluir] = useState("");

  async function salvar() {
    setMsg("");
    try { await trocarSenha(atual, nova); setMsg("Senha alterada."); setAtual(""); setNova(""); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function encerrar(): Promise<void> { await limparDadosLocais(); limpar(); location.replace("/"); }
  async function sair(): Promise<void> {
    if (temPendencia(carregarFila(), Object.keys(localStorage)) && !window.confirm("Há treino ou corrida que ainda não foi enviado e será perdido. Sair mesmo assim?")) return;
    await logout().catch(() => {});
    limparTokenNativo(); // sem internet o servidor não responde, mas o aparelho sai
    await encerrar();
  }
  async function excluir(credencial: ExcluirContaInput): Promise<void> {
    setMsgExcluir("");
    try { await excluirConta(credencial); await encerrar(); } catch (e) { setMsgExcluir((e as Error).message); }
  }

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link>
        <h1 className={`${tituloPagina} mt-1`}>Minha conta</h1>
        <p className="mt-1 font-semibold text-acento">{usuario}</p>
        {email && <p className="text-sm text-neutral-300">{email}</p>}
        <p className="text-sm text-neutral-400">{{ google: "Entra com Google", email: "Entra com e-mail", usuario: "Entra com usuário" }[metodo]}</p>
      </header>
      <section className="px-5 pt-6">
        {plano.origem !== "cobranca-desligada" && (
          <div className={`${card} mb-4 p-5`}>
            <h2 className="font-bold">Plano</h2>
            <p className="mt-1 text-sm text-neutral-300">{resumoDoPlano(plano)}</p>
            {plano.origem === "gratis" && <Link to="/assinatura" className="mt-3 inline-block text-sm font-semibold text-acento">Ver assinatura</Link>}
            {plano.estado && plano.estado !== "encerrada" && <a href={GERENCIAR_PLAY} target="_blank" rel="noreferrer" className="mt-3 block text-sm font-semibold text-acento">Gerenciar ou cancelar na Play Store</a>}
          </div>
        )}
        {metodo !== "google" && (
          <div className={`${card} flex flex-col gap-3 p-5`}>
            <label className="block"><span className={rotulo}>Senha atual</span>
              <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} className={`${input} mt-1`} /></label>
            <label className="block"><span className={rotulo}>Nova senha</span>
              <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} className={`${input} mt-1`} /></label>
            <button type="button" onClick={() => void salvar()} className={btnPrimario}>Trocar senha</button>
            {msg && <p className="text-sm text-amber-300">{msg}</p>}
          </div>
        )}
        <button type="button" onClick={() => void sair()} className="mt-4 w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300">Sair</button>
        {!excluindo
          ? <button type="button" onClick={() => setExcluindo(true)} className="mt-6 w-full py-3 text-sm text-red-300 underline">Excluir minha conta</button>
          : <div className={`${card} mt-6 space-y-3 border border-red-900 p-5`}>
              <h2 className="font-bold text-red-300">Excluir minha conta</h2>
              <p className="text-sm text-neutral-300">Apaga agora seu perfil, fichas, treinos, corridas e exercícios criados por você. Não dá para desfazer.</p>
              {aindaCobra && <p role="alert" className="rounded-xl bg-amber-950 p-3 text-sm text-amber-300">Excluir a conta não cancela a cobrança do Google. Cancele antes em <a href={GERENCIAR_PLAY} target="_blank" rel="noreferrer" className="underline">assinaturas da Play Store</a>.</p>}
              {metodo === "google"
                ? <BotaoGoogle texto="Confirmar com Google e excluir" aoReceber={(idToken) => excluir({ idToken })} aoFalhar={setMsgExcluir} />
                : <>
                    <input type="password" value={senhaExcluir} onChange={(e) => setSenhaExcluir(e.target.value)} placeholder="Sua senha" className={input} />
                    <button type="button" disabled={!senhaExcluir} onClick={() => void excluir({ senha: senhaExcluir })} className="w-full rounded-full bg-red-700 py-4 font-bold disabled:opacity-50">Excluir tudo</button>
                  </>}
              {msgExcluir && <p role="alert" className="text-sm text-amber-300">{msgExcluir}</p>}
              <button type="button" onClick={() => setExcluindo(false)} className="w-full py-2 text-sm text-neutral-300 underline">Cancelar</button>
            </div>}
      </section>
    </main>
  );
}
