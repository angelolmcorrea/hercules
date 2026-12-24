import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { RotinaDetalhe, RotinaExercicio } from "@hercules/shared";
import { buscarRotina, adicionarExercicio, atualizarVinculo, removerVinculo, atualizarRotina, excluirRotina, reordenarRotina } from "../features/rotinas/rotinas.api.ts";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";
import { urlMidia } from "../services/api.ts";
import { iniciarSessao, buscarCargasRecentes } from "../features/sessao/sessao.api.ts";
import { iniciarSessaoOffline } from "../features/sessao/sessao-local.ts";
import { bloqueada, comCadeados, editavel, paraTreinar } from "../features/plano/acesso.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { AvisoPlano } from "../components/AvisoPlano.tsx";
import { Cadeado } from "../components/Cadeado.tsx";
import { novoId } from "../lib/id.ts";
import { telaSimples, card, input } from "../lib/ui.ts";
import { aplicarCamposAbaixo, type SerieEdit } from "../features/rotinas/series-edit.ts";

const inputMini = "mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-center text-neutral-100 outline-none focus:border-acento";

function Foto({ ve }: { ve: RotinaExercicio }) {
  return ve.exercicio.thumbUrl ? <img src={urlMidia(ve.exercicio.thumbUrl)} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain" /> : <div className="h-14 w-14 shrink-0 rounded-xl bg-neutral-800" />;
}
const resumoSeries = (ve: RotinaExercicio): string => `${ve.series.length} série${ve.series.length === 1 ? "" : "s"}` +
  (ve.series.some((s) => s.repsAlvo) ? ` · ${ve.series.map((s) => s.repsAlvo ?? "–").join(",")} reps` : "");

// Ficha que o plano deixa ver, mas não mudar.
function LinhaLeitura({ ve }: { ve: RotinaExercicio }) {
  return (
    <li className="border-b border-neutral-800 last:border-0">
      <Link to={ve.bloqueado ? "/assinatura" : `/exercicios/${ve.exercicioId}`} className="flex items-center gap-3 py-3">
        <span className={ve.bloqueado ? "opacity-40" : ""}><Foto ve={ve} /></span>
        <div className="min-w-0 flex-1">
          <p className={`font-semibold ${ve.bloqueado ? "text-neutral-500" : ""}`}>{ve.exercicio.nome}</p>
          <p className="text-sm text-neutral-500">{resumoSeries(ve)}</p>
        </div>
        {ve.bloqueado && <Cadeado />}
      </Link>
    </li>
  );
}

function LinhaExercicio({ ve, aoMudar, onMover, podeSubir, podeDescer }: { ve: RotinaExercicio; aoMudar: () => void; onMover: (dir: -1 | 1) => void; podeSubir: boolean; podeDescer: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [series, setSeries] = useState<SerieEdit[]>(
    ve.series.length > 0
      ? ve.series.map((s) => ({ id: novoId(), reps: s.repsAlvo ?? "", peso: s.pesoAlvo?.toString() ?? "" }))
      : [{ id: novoId(), reps: "12", peso: "" }],
  );
  const [descanso, setDescanso] = useState(ve.descansoSeg?.toString() ?? "");
  // Séries que o usuário acabou de editar; controla o link "Aplicar para as próximas séries".
  const [edicao, setEdicao] = useState<{ i: number; reps: boolean; peso: boolean } | null>(null);

  const salvar = useMutation({
    mutationFn: () => atualizarVinculo(ve.id, {
      posicao: ve.posicao,
      descansoSeg: descanso === "" ? null : Number(descanso),
      series: series.map((s) => {
        const p = Number(s.peso);
        return { repsAlvo: s.reps === "" ? null : s.reps, pesoAlvo: s.peso === "" || !Number.isFinite(p) ? null : p };
      }),
    }),
    onSuccess: () => { setAberto(false); setEdicao(null); aoMudar(); },
  });
  const remover = useMutation({ mutationFn: () => removerVinculo(ve.id), onSuccess: aoMudar });

  const setSerie = (i: number, campo: "reps" | "peso", valor: string) => {
    setSeries((arr) => arr.map((s, j) => (j === i ? { ...s, [campo]: valor } : s)));
    setEdicao((e) => (e && e.i === i ? { ...e, [campo]: true } : { i, reps: campo === "reps", peso: campo === "peso" }));
  };
  const addSerie = () => { setEdicao(null); setSeries((arr) => (arr.length >= 12 ? arr : [...arr, { ...arr[arr.length - 1]!, id: novoId() }])); };
  const removeSerie = (i: number) => { setEdicao(null); setSeries((arr) => (arr.length <= 1 ? arr : arr.filter((_, j) => j !== i))); };
  // Aplica os campos que o usuário editou nessa série às séries de baixo.
  const aplicarProximas = () => {
    if (!edicao) return;
    const campos = ([edicao.reps && "reps", edicao.peso && "peso"] as const).filter(Boolean) as Array<"reps" | "peso">;
    setSeries((arr) => aplicarCamposAbaixo(arr, edicao.i, campos));
    setEdicao(null);
  };

  return (
    <li className="border-b border-neutral-800 last:border-0">
      <div className="flex items-center gap-3 py-3">
        <button type="button" onClick={() => setAberto((e) => !e)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <Foto ve={ve} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{ve.exercicio.nome}</p>
            <p className="text-sm text-neutral-500">{ve.series.length ? resumoSeries(ve) : "toque pra configurar"}</p>
          </div>
        </button>
        <Link to={`/exercicios/${ve.exercicioId}/evolucao`} aria-label="Ver evolução" title="Ver evolução"
          className="shrink-0 rounded-full p-2 text-neutral-400 hover:bg-neutral-800 hover:text-acento">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" /></svg>
        </Link>
        <div className="flex shrink-0 flex-col">
          <button type="button" onClick={() => onMover(-1)} disabled={!podeSubir} aria-label="subir" className="px-2 text-neutral-400 disabled:opacity-20">▲</button>
          <button type="button" onClick={() => onMover(1)} disabled={!podeDescer} aria-label="descer" className="px-2 text-neutral-400 disabled:opacity-20">▼</button>
        </div>
      </div>
      {aberto && (
        <div className="pb-3">
          <table className="w-full">
            <thead>
              <tr className="text-xs text-neutral-500"><th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso (kg)</th><th /></tr>
            </thead>
            <tbody>
              {series.map((s, i) => (
                <tr key={s.id} className="border-t border-neutral-800">
                  <td className="py-1.5 text-center text-neutral-400">{i + 1}</td>
                  <td className="px-1 py-1.5"><input value={s.reps} onChange={(e) => setSerie(i, "reps", e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="12" className={inputMini} /></td>
                  <td className="px-1 py-1.5"><input value={s.peso} onChange={(e) => setSerie(i, "peso", e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className={inputMini} /></td>
                  <td className="py-1.5 text-center">{series.length > 1 && <button type="button" onClick={() => removeSerie(i)} aria-label="remover série" className="text-neutral-500 hover:text-red-400">×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {edicao && edicao.i < series.length - 1 && (edicao.reps || edicao.peso) && (
            <button type="button" onClick={aplicarProximas}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-acento/40 bg-acento/10 py-2 text-sm font-semibold text-acento hover:bg-acento/20">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
              Aplicar para as próximas séries
            </button>
          )}

          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={addSerie} disabled={series.length >= 12} className="text-sm font-semibold text-acento disabled:opacity-40">+ Adicionar série</button>
            <label className="ml-auto text-xs text-neutral-400">Descanso (s)<input value={descanso} onChange={(e) => setDescanso(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="90" className={`${inputMini} w-20`} /></label>
          </div>

          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => salvar.mutate()} disabled={salvar.isPending} className="rounded-full bg-acento px-4 py-1.5 text-sm font-semibold text-black hover:bg-acento-escuro disabled:opacity-50">{salvar.isPending ? "..." : "Salvar"}</button>
            <button type="button" onClick={() => remover.mutate()} className="rounded-full px-3 py-1.5 text-sm text-red-400">Remover exercício</button>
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
  const { data, isLoading } = useQuery({ queryKey: ["rotina", id], queryFn: () => buscarRotina(id) });
  const acesso = useAcesso();
  const rotina = data && comCadeados(acesso, data);
  const trancada = !!rotina && bloqueada(acesso, rotina);
  const podeEditar = !!rotina && editavel(acesso, rotina);
  const { data: cargas } = useQuery({
    queryKey: ["cargas-recentes"],
    queryFn: buscarCargasRecentes,
    staleTime: 5 * 60 * 1000,
  });
  // Nome e dias também aparecem nas listas de treinos.
  const invalidar = () => { void qc.invalidateQueries({ queryKey: ["rotina", id] }); void qc.invalidateQueries({ queryKey: ["treinos"] }); };
  const veioDe = (useLocation().state as { de?: string } | null)?.de;
  const voltar = veioDe ?? (rotina?.treinoId ? `/treinos/${rotina.treinoId}` : "/treinos");

  function moverExercicio(i: number, dir: -1 | 1): void {
    if (!rotina) return;
    const j = i + dir;
    if (j < 0 || j >= rotina.exercicios.length) return;
    const nova = [...rotina.exercicios];
    [nova[i], nova[j]] = [nova[j]!, nova[i]!];
    const ordem = nova.map((e) => e.id);
    qc.setQueryData<RotinaDetalhe>(["rotina", id], (old) => (old ? { ...old, exercicios: nova } : old));
    void reordenarRotina(id, ordem).then(invalidar).catch(invalidar);
  }

  const iniciar = useMutation({
    mutationFn: async (): Promise<{ id: string }> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (!rotina) throw new Error("Abra esta ficha online ao menos uma vez para treinar sem internet.");
        const liberada = paraTreinar(acesso, rotina);
        if (!liberada) throw new Error("Esta ficha faz parte da assinatura.");
        return iniciarSessaoOffline(liberada, cargas ?? {});
      }
      return iniciarSessao(novoId(), id);
    },
    onSuccess: (s) => nav(`/sessao/${s.id}`),
    onError: (e) => setErroInicio((e as Error).message),
  });
  const excluir = useMutation({ mutationFn: () => excluirRotina(id), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["treinos"] }); nav(voltar, { replace: true }); } });
  const { data: candidatos } = useQuery({ queryKey: ["exercicios", buscaEx], queryFn: () => listarExercicios(buscaEx), enabled: buscaEx.length > 0 });
  const adicionar = useMutation({
    mutationFn: (exercicioId: string) => adicionarExercicio(id, { id: novoId(), exercicioId, posicao: rotina?.exercicios.length ?? 0, descansoSeg: null, series: [{ repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }] }),
    onSuccess: () => { setBuscaEx(""); invalidar(); },
  });

  return (
    <main className={`${telaSimples} pb-[calc(7rem_+_env(safe-area-inset-bottom))]`}>
      <div className="px-5 pt-6"><Link to={voltar} className="text-sm text-acento">&larr; {voltar === "/" ? "Treino" : "Fichas"}</Link></div>
      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {rotina && (
        <>
          <div className="px-5 pt-2"><p className="font-display text-5xl">{String((rotina.posicao ?? 0) + 1).padStart(2, "0")}</p></div>

          <div className={`${card} mx-5 mt-3 p-4`}>
            <label className="block">
              <span className="text-xs text-neutral-400">Objetivo</span>
              <input readOnly={!podeEditar} defaultValue={rotina.nome} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== rotina.nome) void atualizarRotina(id, { nome: e.target.value.trim() }).then(invalidar); }} className="mt-1 w-full bg-transparent text-lg font-bold text-neutral-100 outline-none" />
            </label>
            <div className="mt-2">
              <span className="text-xs text-neutral-400">Dias</span>
              <div className="mt-1 flex gap-1">
                {["D", "S", "T", "Q", "Q", "S", "S"].map((rotulo, dia) => {
                  const ativo = rotina.diasSemana.includes(dia);
                  return (
                    <button key={dia} type="button" disabled={trancada}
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
            {rotina.exercicios.length > 0 && !trancada && (
              <button type="button" onClick={() => iniciar.mutate()} disabled={iniciar.isPending} className="rounded-full bg-acento px-5 py-2 font-bold text-black hover:bg-acento-escuro disabled:opacity-50">{iniciar.isPending ? "..." : "Iniciar treino"}</button>
            )}
          </div>
          {erroInicio && (
            <p className="px-5 pt-2 text-sm text-amber-400">{erroInicio}</p>
          )}

          {trancada && (
            <div className="px-5 pt-3">
              {acesso.plano.faltaEscolher
                ? <AvisoPlano titulo="Ficha com cadeado" texto="Sua assinatura terminou. Escolha qual ficha sua continua livre." para="/escolher-ficha" botao="Escolher" />
                : <AvisoPlano titulo="Ficha com cadeado" texto="Ela está guardada. Assine para voltar a treinar e mudar esta ficha." />}
            </div>
          )}

          <ul className={`${card} mx-5 mt-3 px-4`}>
            {rotina.exercicios.map((ve, i) => !podeEditar ? <LinhaLeitura key={ve.id} ve={ve} /> : (
              <LinhaExercicio
                key={ve.id}
                ve={ve}
                aoMudar={invalidar}
                onMover={(dir) => moverExercicio(i, dir)}
                podeSubir={i > 0}
                podeDescer={i < rotina.exercicios.length - 1}
              />
            ))}
            {rotina.exercicios.length === 0 && <li className="py-4 text-neutral-400">Nenhum exercício ainda.</li>}
          </ul>

          {!podeEditar && !trancada && (
            <div className="px-5 pt-4">
              <AvisoPlano titulo="Ficha pronta" texto="No plano grátis você treina os 2 primeiros exercícios. Na assinatura, a ficha inteira, e pode mudar do seu jeito." />
            </div>
          )}

          {podeEditar && <div className="px-5 pt-4">
            {!addOpen ? (
              <button type="button" onClick={() => setAddOpen(true)} className="w-full rounded-full border border-neutral-700 py-3 font-semibold text-neutral-300 hover:bg-neutral-900">+ Adicionar exercício</button>
            ) : (
              <div className={`${card} p-3`}>
                <input value={buscaEx} onChange={(e) => setBuscaEx(e.target.value)} placeholder="Buscar no catálogo..." className={`${input} mb-2`} autoFocus />
                <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                  {candidatos?.slice(0, 30).map((ex) => (
                    <li key={ex.id}>
                      <button type="button" onClick={() => adicionar.mutate(ex.id)} className="flex w-full items-center gap-2 rounded-xl p-1 text-left text-sm hover:bg-neutral-800">
                        {ex.thumbUrl && <img src={urlMidia(ex.thumbUrl)} alt="" className="h-8 w-8 rounded-lg bg-white object-contain" />}{ex.nome}
                      </button>
                    </li>
                  ))}
                </ul>
                <Link to="/exercicios/novo" className="mt-2 inline-block text-sm text-acento">+ Criar exercício próprio</Link>
              </div>
            )}
          </div>}

          <div className="px-5 pt-6">
            <button type="button" onClick={() => { if (window.confirm(`Excluir a ficha "${rotina.nome}"?`)) excluir.mutate(); }} disabled={excluir.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-3 font-semibold text-red-300 hover:bg-red-950 disabled:opacity-50">{excluir.isPending ? "Excluindo..." : "Excluir ficha"}</button>
          </div>
        </>
      )}
    </main>
  );
}
