import { podeCriarFicha } from "@hercules/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apagarTreino, ativarTreino, comInternet, listarTreinos, renomearTreino } from "../features/treinos/treinos.api.ts";
import { contarFichas, proximaPosicao } from "../features/treinos/treinos.ts";
import { criarRotina } from "../features/rotinas/rotinas.api.ts";
import { novoId } from "../lib/id.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { Cadeado } from "../components/Cadeado.tsx";
import { BottomNav } from "../components/BottomNav.tsx";
import { ListaFichas } from "../components/ListaFichas.tsx";
import { tela, card, btnPrimario, erro as erroCls } from "../lib/ui.ts";

export function TreinoDetalhePage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const podeCriar = podeCriarFicha(useAcesso());
  const { data: treinos, isLoading } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const treino = treinos?.find((t) => t.id === id);
  const aqui = `/treinos/${id}`;
  const recarregar = (): Promise<void> => qc.invalidateQueries({ queryKey: ["treinos"] });

  const criar = useMutation({
    networkMode: "always",
    mutationFn: () => comInternet(() => criarRotina({ id: novoId(), nome: "Nova ficha", treinoId: id, posicao: proximaPosicao(treino?.fichas ?? []) })),
    onSuccess: (r) => { void recarregar(); nav(`/rotinas/${r.id}`, { state: { de: aqui } }); },
  });
  const renomear = useMutation({ networkMode: "always", mutationFn: (nome: string) => renomearTreino(id, nome), onSettled: recarregar });
  const ativar = useMutation({ networkMode: "always", mutationFn: () => ativarTreino(id), onSuccess: recarregar });
  const apagar = useMutation({ networkMode: "always", mutationFn: () => apagarTreino(id), onSuccess: async () => { nav("/treinos", { replace: true }); await recarregar(); } });
  const falha = criar.error ?? renomear.error ?? ativar.error ?? apagar.error;

  function confirmarApagar(): void {
    if (!treino) return;
    const n = treino.fichas.length;
    const junto = n === 0 ? "" : ` ${contarFichas(n)} ${n === 1 ? "será apagada" : "serão apagadas"} junto.`;
    if (window.confirm(`Apagar "${treino.nome}"?${junto} O histórico continua.`)) apagar.mutate();
  }

  return (
    <main className={tela}>
      <div className="px-5 pt-6"><Link to="/treinos" className="text-sm text-acento">&larr; Fichas</Link></div>
      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {!isLoading && !treino && <p className="px-5 pt-4 text-neutral-400">Treino não encontrado.</p>}
      {treino && (
        <>
          <div className={`${card} mx-5 mt-4 flex items-center gap-3 p-4`}>
            <label className="min-w-0 flex-1">
              <span className="text-xs text-neutral-400">Nome do treino</span>
              <input
                key={treino.nome}
                defaultValue={treino.nome}
                maxLength={60}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                onBlur={(e) => {
                  const nome = e.target.value.trim();
                  if (!nome) e.target.value = treino.nome;
                  else if (nome !== treino.nome) renomear.mutate(nome);
                }}
                className="mt-1 w-full bg-transparent text-lg font-bold outline-none"
              />
            </label>
            {treino.ativo && <span className="shrink-0 rounded-full bg-acento px-3 py-1 text-xs font-bold text-black">Ativo</span>}
          </div>
          {!treino.ativo && (
            <div className="px-5 pt-4">
              <button type="button" onClick={() => ativar.mutate()} disabled={ativar.isPending} className={btnPrimario}>Ativar este treino</button>
            </div>
          )}
          {falha && <p role="alert" className={`${erroCls} mx-5 mt-4`}>{falha.message}</p>}

          <section className="px-5 pt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-bold">Fichas</h2>
              <button type="button" onClick={() => (podeCriar ? criar.mutate() : nav("/assinatura"))} disabled={criar.isPending} aria-label="Nova ficha" className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-800 text-2xl font-bold text-acento disabled:opacity-50">{podeCriar ? "+" : <Cadeado />}</button>
            </div>
            <ListaFichas fichas={treino.fichas} de={aqui} />
            {treino.fichas.length === 0 && <p className="text-neutral-400">Nenhuma ficha. Toque no + para criar.</p>}
          </section>

          <section className="px-5 pt-8">
            {treino.ativo ? (
              <p className="text-center text-sm text-neutral-500">Para apagar este treino, ative outro antes.</p>
            ) : (
              <button type="button" onClick={confirmarApagar} disabled={apagar.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-3 font-semibold text-red-300 disabled:opacity-50">{apagar.isPending ? "Apagando..." : "Apagar treino"}</button>
            )}
          </section>
        </>
      )}
      <BottomNav />
    </main>
  );
}
