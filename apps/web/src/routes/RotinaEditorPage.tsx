import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { RotinaExercicio } from "@hercules/shared";
import { buscarRotina, adicionarExercicio, atualizarVinculo, removerVinculo, renomearRotina, excluirRotina } from "../features/rotinas/rotinas.api.ts";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";
import { iniciarSessao } from "../features/sessao/sessao.api.ts";
import { novoId } from "../lib/id.ts";
import { telaSimples, card, input, rotulo, tituloSecao, btnPrimario } from "../lib/ui.ts";

function LinhaExercicio({ ve, aoMudar }: { ve: RotinaExercicio; aoMudar: () => void }) {
  const [series, setSeries] = useState(ve.seriesAlvo?.toString() ?? "");
  const [reps, setReps] = useState(ve.repsAlvo ?? "");
  const [descanso, setDescanso] = useState(ve.descansoSeg?.toString() ?? "");

  const salvar = useMutation({
    mutationFn: () => atualizarVinculo(ve.id, {
      seriesAlvo: series === "" ? null : Number(series),
      repsAlvo: reps === "" ? null : reps,
      descansoSeg: descanso === "" ? null : Number(descanso),
      posicao: ve.posicao,
    }),
    onSuccess: aoMudar,
  });
  const remover = useMutation({ mutationFn: () => removerVinculo(ve.id), onSuccess: aoMudar });

  return (
    <li className={`${card} p-3`}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold">{ve.exercicio.nome}</span>
        <button onClick={() => remover.mutate()} className="text-sm text-red-400">Remover</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className={`${rotulo}`}>Séries
          <input value={series} onChange={(e) => setSeries(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-neutral-100 outline-none focus:border-emerald-500" />
        </label>
        <label className={`${rotulo}`}>Reps
          <input value={reps} onChange={(e) => setReps(e.target.value)} placeholder="8-12" className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-neutral-100 outline-none focus:border-emerald-500" />
        </label>
        <label className={`${rotulo}`}>Descanso (s)
          <input value={descanso} onChange={(e) => setDescanso(e.target.value)} inputMode="numeric" placeholder="90" className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-neutral-100 outline-none focus:border-emerald-500" />
        </label>
      </div>
      <button onClick={() => salvar.mutate()} disabled={salvar.isPending} className="mt-2 rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
        {salvar.isPending ? "Salvando..." : "Salvar"}
      </button>
    </li>
  );
}

export function RotinaEditorPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const [buscaEx, setBuscaEx] = useState("");
  const nav = useNavigate();
  const { data: rotina, isLoading } = useQuery({ queryKey: ["rotina", id], queryFn: () => buscarRotina(id) });
  const invalidar = () => void qc.invalidateQueries({ queryKey: ["rotina", id] });

  const iniciar = useMutation({
    mutationFn: () => iniciarSessao(novoId(), id),
    onSuccess: (s) => nav(`/sessao/${s.id}`),
  });

  const { data: candidatos } = useQuery({
    queryKey: ["exercicios", buscaEx],
    queryFn: () => listarExercicios(buscaEx),
    enabled: buscaEx.length > 0,
  });

  const adicionar = useMutation({
    mutationFn: (exercicioId: string) =>
      adicionarExercicio(id, { id: novoId(), exercicioId, posicao: rotina?.exercicios.length ?? 0, seriesAlvo: 4, repsAlvo: "8-12", descansoSeg: null }),
    onSuccess: () => { setBuscaEx(""); invalidar(); },
  });

  const excluir = useMutation({
    mutationFn: () => excluirRotina(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["rotinas"] }); nav("/rotinas", { replace: true }); },
  });

  return (
    <main className={`${telaSimples} pb-28`}>
      <div className="px-5 pt-6">
        <Link to="/rotinas" className="text-sm text-emerald-400">&larr; Rotinas</Link>
      </div>
      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {rotina && (
        <>
          <div className="px-5 pt-4">
            <input
              defaultValue={rotina.nome}
              onBlur={(e) => { if (e.target.value.trim() && e.target.value !== rotina.nome) void renomearRotina(id, e.target.value.trim()).then(invalidar); }}
              className="w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-xl font-bold text-neutral-100 outline-none focus:border-emerald-500"
            />
          </div>

          {rotina.exercicios.length > 0 && (
            <div className="px-5 pt-4">
              <button type="button" onClick={() => iniciar.mutate()} disabled={iniciar.isPending} className={`${btnPrimario} mb-4`}>
                {iniciar.isPending ? "Iniciando..." : "Iniciar treino"}
              </button>
            </div>
          )}

          <ul className="px-5 pt-4 mb-6 flex flex-col gap-3">
            {rotina.exercicios.map((ve) => <LinhaExercicio key={ve.id} ve={ve} aoMudar={invalidar} />)}
            {rotina.exercicios.length === 0 && (
              <li className="text-neutral-400">Nenhum exercício — adicione abaixo.</li>
            )}
          </ul>

          <div className={`${card} mx-5 p-3`}>
            <h2 className={`${tituloSecao} mb-2`}>Adicionar exercício</h2>
            <input
              value={buscaEx}
              onChange={(e) => setBuscaEx(e.target.value)}
              placeholder="Buscar no catálogo..."
              className={`${input} mb-2`}
            />
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {candidatos?.slice(0, 30).map((ex) => (
                <li key={ex.id}>
                  <button onClick={() => adicionar.mutate(ex.id)} className="flex w-full items-center gap-2 rounded-xl p-1 text-left text-sm hover:bg-neutral-800 active:bg-neutral-800">
                    {ex.thumbUrl && <img src={ex.thumbUrl} alt="" className="h-8 w-8 rounded-lg bg-white object-contain" />}
                    {ex.nome}
                  </button>
                </li>
              ))}
            </ul>
            <Link to="/exercicios/novo" className="mt-2 inline-block text-sm text-emerald-400">+ Criar exercício próprio</Link>
          </div>

          <div className="px-5 pt-6">
            <button
              type="button"
              onClick={() => { if (rotina && window.confirm(`Excluir a rotina "${rotina.nome}"?`)) excluir.mutate(); }}
              disabled={excluir.isPending}
              className="w-full rounded-full border border-red-900 bg-neutral-900 py-3 font-semibold text-red-300 hover:bg-red-950 disabled:opacity-50"
            >
              {excluir.isPending ? "Excluindo..." : "Excluir rotina"}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
