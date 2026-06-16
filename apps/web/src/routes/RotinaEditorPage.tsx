import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { RotinaExercicio } from "@hercules/shared";
import { buscarRotina, adicionarExercicio, atualizarVinculo, removerVinculo, atualizarRotina, excluirRotina } from "../features/rotinas/rotinas.api.ts";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";
import { iniciarSessao, buscarCargasRecentes } from "../features/sessao/sessao.api.ts";
import { iniciarSessaoOffline } from "../features/sessao/sessao-local.ts";
import { novoId } from "../lib/id.ts";
import { telaSimples, card, input } from "../lib/ui.ts";

const inputMini = "mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-center text-neutral-100 outline-none focus:border-acento";

function LinhaExercicio({ ve, aoMudar }: { ve: RotinaExercicio; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [series, setSeries] = useState(ve.seriesAlvo?.toString() ?? "");
  const [reps, setReps] = useState(ve.repsAlvo ?? "");
  const [peso, setPeso] = useState(ve.pesoAlvo?.toString() ?? "");
  const [descanso, setDescanso] = useState(ve.descansoSeg?.toString() ?? "");

  const salvar = useMutation({
    mutationFn: () => atualizarVinculo(ve.id, {
      seriesAlvo: series === "" ? null : Number(series),
      repsAlvo: reps === "" ? null : reps,
      pesoAlvo: peso === "" ? null : Number(peso),
      descansoSeg: descanso === "" ? null : Number(descanso),
      posicao: ve.posicao,
    }),
    onSuccess: () => { setAberto(false); aoMudar(); },
  });
  const remover = useMutation({ mutationFn: () => removerVinculo(ve.id), onSuccess: aoMudar });

  const resumo = [
    ve.seriesAlvo ? `${ve.seriesAlvo} séries` : null,
    ve.repsAlvo ? `${ve.repsAlvo} reps` : null,
    ve.pesoAlvo ? `${ve.pesoAlvo} kg` : null,
  ].filter(Boolean).join(", ");

  const nSeries = Math.min(12, Math.max(0, Number(series) || 0));

  return (
    <li className="border-b border-neutral-800 last:border-0">
      <button type="button" onClick={() => setAberto((e) => !e)} className="flex w-full items-center gap-3 py-3 text-left">
        {ve.exercicio.thumbUrl ? <img src={ve.exercicio.thumbUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain" /> : <div className="h-14 w-14 shrink-0 rounded-xl bg-neutral-800" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{ve.exercicio.nome}</p>
          <p className="text-sm text-neutral-500">{resumo || "toque pra configurar"}</p>
        </div>
      </button>
      {aberto && (
        <div className="pb-3">
          <div className="grid grid-cols-4 gap-2">
            <label className="text-xs text-neutral-400">Séries<input value={series} onChange={(e) => setSeries(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inputMini} /></label>
            <label className="text-xs text-neutral-400">Reps<input value={reps} onChange={(e) => setReps(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="12" className={inputMini} /></label>
            <label className="text-xs text-neutral-400">Peso(kg)<input value={peso} onChange={(e) => setPeso(e.target.value)} inputMode="decimal" className={inputMini} /></label>
            <label className="text-xs text-neutral-400">Desc.(s)<input value={descanso} onChange={(e) => setDescanso(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="90" className={inputMini} /></label>
          </div>

          {nSeries > 0 && (
            <table className="mt-3 w-full">
              <thead>
                <tr className="text-xs text-neutral-500"><th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso</th></tr>
              </thead>
              <tbody>
                {Array.from({ length: nSeries }, (_, i) => (
                  <tr key={i} className="border-t border-neutral-800 text-sm">
                    <td className="py-1.5 text-center text-neutral-400">{i + 1}</td>
                    <td className="py-1.5 text-center">{reps || "–"}</td>
                    <td className="py-1.5 text-center">{peso ? `${peso} kg` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => salvar.mutate()} disabled={salvar.isPending} className="rounded-full bg-acento px-4 py-1.5 text-sm font-semibold text-black hover:bg-acento-escuro disabled:opacity-50">{salvar.isPending ? "..." : "Salvar"}</button>
            <button type="button" onClick={() => remover.mutate()} className="rounded-full px-3 py-1.5 text-sm text-red-400">Remover</button>
          </div>
        </div>
      )}
    </li>
  );
}

export function RotinaEditorPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [buscaEx, setBuscaEx] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [erroInicio, setErroInicio] = useState<string | null>(null);
  const { data: rotina, isLoading } = useQuery({ queryKey: ["rotina", id], queryFn: () => buscarRotina(id) });
  const { data: cargas } = useQuery({
    queryKey: ["cargas-recentes"],
    queryFn: buscarCargasRecentes,
    staleTime: 5 * 60 * 1000,
  });
  const invalidar = () => void qc.invalidateQueries({ queryKey: ["rotina", id] });

  const iniciar = useMutation({
    mutationFn: async (): Promise<{ id: string }> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (!rotina) throw new Error("Abra esta ficha online ao menos uma vez para treinar sem internet.");
        return iniciarSessaoOffline(rotina, cargas ?? {});
      }
      return iniciarSessao(novoId(), id);
    },
    onSuccess: (s) => nav(`/sessao/${s.id}`),
    onError: (e) => setErroInicio((e as Error).message),
  });
  const excluir = useMutation({ mutationFn: () => excluirRotina(id), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["rotinas"] }); nav("/", { replace: true }); } });
  const { data: candidatos } = useQuery({ queryKey: ["exercicios", buscaEx], queryFn: () => listarExercicios(buscaEx), enabled: buscaEx.length > 0 });
  const adicionar = useMutation({
    mutationFn: (exercicioId: string) => adicionarExercicio(id, { id: novoId(), exercicioId, posicao: rotina?.exercicios.length ?? 0, seriesAlvo: 4, repsAlvo: "12", descansoSeg: null }),
    onSuccess: () => { setBuscaEx(""); invalidar(); },
  });

  return (
    <main className={`${telaSimples} pb-28`}>
      <div className="px-5 pt-6"><Link to="/" className="text-sm text-acento">&larr; Fichas</Link></div>
      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {rotina && (
        <>
          <div className="px-5 pt-2"><p className="font-display text-5xl">{String((rotina.posicao ?? 0) + 1).padStart(2, "0")}</p></div>

          <div className={`${card} mx-5 mt-3 p-4`}>
            <label className="block">
              <span className="text-xs text-neutral-400">Objetivo</span>
              <input defaultValue={rotina.nome} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== rotina.nome) void atualizarRotina(id, { nome: e.target.value.trim() }).then(invalidar); }} className="mt-1 w-full bg-transparent text-lg font-bold text-neutral-100 outline-none" />
            </label>
            <div className="mt-2">
              <span className="text-xs text-neutral-400">Dias</span>
              <div className="mt-1 flex gap-1">
                {["D", "S", "T", "Q", "Q", "S", "S"].map((rotulo, dia) => {
                  const ativo = rotina.diasSemana.includes(dia);
                  return (
                    <button key={dia} type="button"
                      onClick={() => {
                        const novo = ativo ? rotina.diasSemana.filter((d) => d !== dia) : [...rotina.diasSemana, dia];
                        void atualizarRotina(id, { diasSemana: novo.sort((a, b) => a - b) }).then(invalidar);
                      }}
                      className={`h-9 w-9 rounded-full text-sm font-semibold ${ativo ? "bg-acento text-black" : "bg-neutral-800 text-neutral-400"}`}>
                      {rotulo}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-5 pt-6">
            <h2 className="text-xl font-bold">Exercícios</h2>
            {rotina.exercicios.length > 0 && (
              <button type="button" onClick={() => iniciar.mutate()} disabled={iniciar.isPending} className="rounded-full bg-acento px-5 py-2 font-bold text-black hover:bg-acento-escuro disabled:opacity-50">{iniciar.isPending ? "..." : "Iniciar treino"}</button>
            )}
          </div>
          {erroInicio && (
            <p className="px-5 pt-2 text-sm text-amber-400">{erroInicio}</p>
          )}

          <ul className={`${card} mx-5 mt-3 px-4`}>
            {rotina.exercicios.map((ve) => <LinhaExercicio key={ve.id} ve={ve} aoMudar={invalidar} />)}
            {rotina.exercicios.length === 0 && <li className="py-4 text-neutral-400">Nenhum exercício ainda.</li>}
          </ul>

          <div className="px-5 pt-4">
            {!addOpen ? (
              <button type="button" onClick={() => setAddOpen(true)} className="w-full rounded-full border border-neutral-700 py-3 font-semibold text-neutral-300 hover:bg-neutral-900">+ Adicionar exercício</button>
            ) : (
              <div className={`${card} p-3`}>
                <input value={buscaEx} onChange={(e) => setBuscaEx(e.target.value)} placeholder="Buscar no catálogo..." className={`${input} mb-2`} autoFocus />
                <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                  {candidatos?.slice(0, 30).map((ex) => (
                    <li key={ex.id}>
                      <button type="button" onClick={() => adicionar.mutate(ex.id)} className="flex w-full items-center gap-2 rounded-xl p-1 text-left text-sm hover:bg-neutral-800">
                        {ex.thumbUrl && <img src={ex.thumbUrl} alt="" className="h-8 w-8 rounded-lg bg-white object-contain" />}{ex.nome}
                      </button>
                    </li>
                  ))}
                </ul>
                <Link to="/exercicios/novo" className="mt-2 inline-block text-sm text-acento">+ Criar exercício próprio</Link>
              </div>
            )}
          </div>

          <div className="px-5 pt-6">
            <button type="button" onClick={() => { if (window.confirm(`Excluir a ficha "${rotina.nome}"?`)) excluir.mutate(); }} disabled={excluir.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-3 font-semibold text-red-300 hover:bg-red-950 disabled:opacity-50">{excluir.isPending ? "Excluindo..." : "Excluir ficha"}</button>
          </div>
        </>
      )}
    </main>
  );
}
