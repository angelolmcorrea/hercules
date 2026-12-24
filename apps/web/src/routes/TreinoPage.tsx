import { podeCriarFicha } from "@hercules/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { criarRotina } from "../features/rotinas/rotinas.api.ts";
import { listarTreinos } from "../features/treinos/treinos.api.ts";
import { proximaPosicao, treinoAtivo } from "../features/treinos/treinos.ts";
import { buscarSessaoAtiva, listarSessoesConcluidas } from "../features/sessao/sessao.api.ts";
import { proximasFichas, rotulosDias } from "../lib/proxima-ficha.ts";
import { novoId } from "../lib/id.ts";
import { bloqueada } from "../features/plano/acesso.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { AvisoPlano } from "../components/AvisoPlano.tsx";
import { Cadeado } from "../components/Cadeado.tsx";
import { BottomNav } from "../components/BottomNav.tsx";
import { ListaFichas } from "../components/ListaFichas.tsx";
import { tela, card, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function TreinoPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const acesso = useAcesso();
  const { data: treinos } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const treino = treinoAtivo(treinos);
  const fichas = treino?.fichas ?? [];
  // Sem treino nenhum, a primeira ficha cria o Treino 01. Com treinos e nenhum ativo, falta escolher.
  const faltaEscolher = !!treinos && treinos.length > 0 && !treino;
  const { data: ativa } = useQuery({ queryKey: ["sessao-ativa"], queryFn: buscarSessaoAtiva });
  const { data: concluidas } = useQuery({ queryKey: ["sessoes"], queryFn: listarSessoesConcluidas });

  const criar = useMutation({
    mutationFn: () => criarRotina({ id: novoId(), nome: "Nova ficha", treinoId: treino?.id, posicao: proximaPosicao(fichas) }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["treinos"] }); nav(`/rotinas/${r.id}`, { state: { de: "/" } }); },
  });

  const proximas = proximasFichas(fichas.filter((f) => !bloqueada(acesso, f)), concluidas ?? [], new Date().getDay());

  return (
    <main className={tela}>
      <header className="flex items-center justify-between px-5 pt-10">
        <div className="min-w-0">
          <h1 className={tituloPagina}>Treino</h1>
          {treino && <p className="truncate text-sm font-semibold text-acento">{treino.nome}</p>}
        </div>
        {treinos && !faltaEscolher && <button type="button" onClick={() => (podeCriarFicha(acesso) ? criar.mutate() : nav("/assinatura"))} disabled={criar.isPending} aria-label="Nova ficha" className="flex h-11 w-11 items-center justify-center rounded-full bg-acento text-2xl font-bold text-black hover:bg-acento-escuro disabled:opacity-50">{podeCriarFicha(acesso) ? "+" : <Cadeado cor="text-black" />}</button>}
      </header>
      {acesso.plano.faltaEscolher && <section className="px-5 pt-5"><AvisoPlano titulo="Escolha sua ficha" texto="Sua assinatura terminou. Escolha qual ficha sua continua livre." para="/escolher-ficha" botao="Escolher" /></section>}

      <section className="px-5 pt-5">
        {ativa ? (
          <Link to={`/sessao/${ativa.id}`} className="block rounded-3xl bg-acento p-5 text-black shadow-lg shadow-black/50">
            <p className="text-2xl font-bold">Continuar treino</p>
            <p className="mt-1 text-sm text-black/70">{ativa.rotinaNome} — em andamento</p>
          </Link>
        ) : (
          <button type="button" onClick={() => { const p = proximas[0]; if (p) nav(`/rotinas/${p.id}`, { state: { de: "/" } }); }} disabled={proximas.length === 0} className="block w-full rounded-3xl bg-acento p-5 text-left text-black shadow-lg shadow-black/50 disabled:opacity-50">
            <p className="text-2xl font-bold">Iniciar Treino</p>
            <p className="mt-1 text-sm text-black/70">Acompanhe a duração, registre séries e muito mais.</p>
          </button>
        )}
      </section>

      {proximas.length === 1 && !ativa && (
        <section className="px-5 pt-5">
          <Link to={`/rotinas/${proximas[0]!.id}`} state={{ de: "/" }} className={`${card} block p-5`}>
            <p className="text-sm font-semibold text-acento">PROXIMA FICHA</p>
            <p className="mt-2 font-display text-4xl">{String((proximas[0]!.posicao ?? 0) + 1).padStart(2, "0")}</p>
            <p className="mt-1 text-neutral-300">{proximas[0]!.nome}</p>
            {proximas[0]!.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(proximas[0]!.diasSemana)}</p>}
          </Link>
        </section>
      )}

      {proximas.length > 1 && !ativa && (
        <section className="px-5 pt-5">
          <div className={`${card} p-5`}>
            <p className="text-sm font-semibold text-acento">PROXIMAS FICHAS</p>
            <ul className="mt-3 flex flex-col divide-y divide-neutral-800">
              {proximas.map((p) => (
                <li key={p.id}>
                  <Link to={`/rotinas/${p.id}`} state={{ de: "/" }} className="flex items-center gap-4 py-3 hover:text-acento">
                    <span className="font-display text-3xl text-neutral-600">{String((p.posicao ?? 0) + 1).padStart(2, "0")}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-acento">{p.nome}</p>
                      {p.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(p.diasSemana)}</p>}
                    </div>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-neutral-600" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {faltaEscolher ? (
        <section className="px-5 pt-6">
          <div className={`${card} p-5`}>
            <h2 className="text-lg font-bold">Escolha seu treino</h2>
            <p className="mt-1 text-sm text-neutral-400">Nenhum treino está ativo. Ative um na aba Fichas para ver as fichas da semana aqui.</p>
            <Link to="/treinos" className={`${btnPrimario} mt-4 block`}>Ver treinos</Link>
          </div>
        </section>
      ) : (
        <section className="px-5 pt-6">
          <h2 className="mb-3 text-sm font-semibold text-neutral-400">FICHAS DESTE TREINO</h2>
          <ListaFichas fichas={fichas} de="/" />
          {treinos && fichas.length === 0 && <p className="text-neutral-400">Nenhuma ficha. Toque no + para criar.</p>}
        </section>
      )}

      <BottomNav />
    </main>
  );
}
