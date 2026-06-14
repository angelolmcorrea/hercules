import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import type { SerieRegistrada } from "@hercules/shared";
import { buscarSessao, registrarSerie, concluirSessao, descartarSessao } from "../features/sessao/sessao.api.ts";
import { useFilaSalvamento } from "../features/sessao/useFilaSalvamento.ts";
import type { SeriePatch } from "../features/sessao/fila-salvamento.ts";
import { telaSimples, btnPrimario } from "../lib/ui.ts";
import { novoId } from "../lib/id.ts";
import { destravarAudio } from "../lib/audio.ts";
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso.api.ts";
import { TimerDescanso } from "../components/TimerDescanso.tsx";

const inputSerie =
  "w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-2 text-center text-neutral-100 outline-none placeholder-neutral-500 focus:border-emerald-500";

function SerieLinha({ s, enfileirar, onConcluir }: { s: SerieRegistrada; enfileirar: (serieId: string, patch: SeriePatch) => void; onConcluir: () => void }) {
  const [peso, setPeso] = useState(s.peso?.toString() ?? "");
  const [reps, setReps] = useState(s.reps?.toString() ?? "");
  const [rpe, setRpe] = useState(s.rpe?.toString() ?? "");
  const [feita, setFeita] = useState(s.concluida);
  const [aq, setAq] = useState(s.aquecimento);

  const num = (v: string): number | null => (v === "" ? null : Number(v));

  return (
    <li className={`rounded-xl p-3 ${feita ? "bg-emerald-950 ring-1 ring-emerald-800" : "bg-neutral-800"}`}>
      <div className="mb-2 flex items-center justify-between text-xs text-neutral-400">
        <span>Série {s.numSerie}{s.repsAlvo ? ` · alvo ${s.repsAlvo}` : ""}</span>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={aq}
            onChange={(e) => { setAq(e.target.checked); enfileirar(s.id, { aquecimento: e.target.checked }); }}
            className="accent-emerald-500"
          /> aquecimento
        </label>
      </div>
      <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
        <input value={peso} onChange={(e) => setPeso(e.target.value)} onBlur={() => enfileirar(s.id, { peso: num(peso) })} inputMode="decimal" placeholder="kg" className={inputSerie} />
        <input value={reps} onChange={(e) => setReps(e.target.value)} onBlur={() => enfileirar(s.id, { reps: num(reps) })} inputMode="numeric" placeholder="reps" className={inputSerie} />
        <input value={rpe} onChange={(e) => setRpe(e.target.value)} onBlur={() => enfileirar(s.id, { rpe: num(rpe) })} inputMode="decimal" placeholder="RPE" className={inputSerie} />
        <button
          type="button"
          onClick={() => {
            const nv = !feita;
            setFeita(nv);
            enfileirar(s.id, { peso: num(peso), reps: num(reps), rpe: num(rpe), aquecimento: aq, concluida: nv });
            if (nv) onConcluir();
          }}
          className={`flex h-10 w-10 items-center justify-center rounded-full text-xl ${feita ? "bg-emerald-600 text-white" : "bg-neutral-700 text-neutral-300"}`}
          aria-label={feita ? "Desmarcar série" : "Marcar série concluída"}
        >
          {feita ? "✓" : "○"}
        </button>
      </div>
    </li>
  );
}

export function SessaoPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const [erro, setErro] = useState<string | null>(null);
  const { data: sessao, isLoading } = useQuery({
    queryKey: ["sessao", id],
    queryFn: () => buscarSessao(id),
    staleTime: Infinity,
  });

  const fila = useFilaSalvamento({
    registrarSerie,
    concluirSessao,
    onConcluido: () => nav("/", { replace: true }),
    onErroFatal: (msg) => setErro(msg),
  });

  const [descanso, setDescanso] = useState<{ id: string; segundos: number } | null>(null);

  function iniciarDescanso(descansoSeg: number, nomeExercicio: string) {
    if (!descansoSeg || descansoSeg <= 0) return;
    destravarAudio();
    const idD = novoId();
    setDescanso({ id: idD, segundos: descansoSeg });
    void agendarDescanso(idD, descansoSeg, "Descanso acabou", `Próxima série — ${nomeExercicio}`).catch(() => {});
  }
  function fimDescanso() {
    setDescanso((d) => { if (d) void cancelarDescanso(d.id).catch(() => {}); return null; });
  }
  function pularDescanso() {
    setDescanso((d) => { if (d) void cancelarDescanso(d.id).catch(() => {}); return null; });
  }
  function ajustarDescanso(delta: number) {
    setDescanso((d) => {
      if (!d) return d;
      const novos = Math.max(5, d.segundos + delta);
      void agendarDescanso(d.id, novos, "Descanso acabou", "Próxima série").catch(() => {});
      return { ...d, segundos: novos };
    });
  }

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!sessao) return <main className={`${telaSimples} p-5`}>Sessão não encontrada.</main>;

  const statusTexto =
    fila.status === "salvando" ? "Salvando…" : fila.status === "pendente" ? "Sem conexão — salva sozinho quando voltar" : "Tudo salvo";
  const statusClasse =
    fila.status === "pendente" ? "bg-amber-950 text-amber-300" : "bg-neutral-800 text-neutral-400";

  return (
    <main className={`${telaSimples} pb-28`}>
      <header className="px-5 pt-8">
        <p className="text-sm text-emerald-400">Treino em andamento</p>
        <h1 className="text-2xl font-bold">{sessao.rotinaNome}</h1>
      </header>

      <div className={`mx-5 mt-3 rounded-lg px-3 py-2 text-center text-xs ${statusClasse}`}>{statusTexto}</div>
      {erro && <div className="mx-5 mt-2 rounded-lg bg-red-500/15 px-3 py-2 text-center text-sm text-red-300">{erro}</div>}

      <div className="px-5 pt-4">
        {sessao.exercicios.map((ex) => (
          <section key={ex.rotinaExercicioId ?? ex.exercicioId} className="mb-6">
            <div className="mb-3 flex items-center gap-3">
              {ex.exercicio.thumbUrl && <img src={ex.exercicio.thumbUrl} alt="" className="h-12 w-12 rounded-xl bg-white object-contain" />}
              <div className="min-w-0">
                <h2 className="font-semibold">{ex.exercicio.nome}</h2>
                {ex.ultimaVez.length > 0 && (
                  <p className="text-xs text-emerald-400">Última vez: {ex.ultimaVez.join(" · ")} kg</p>
                )}
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {ex.series.map((s) => (
                <SerieLinha key={s.id} s={s} enfileirar={fila.enfileirarSerie} onConcluir={() => iniciarDescanso(ex.descansoSeg, ex.exercicio.nome)} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {descanso && (
        <TimerDescanso segundos={descanso.segundos} onFim={fimDescanso} onPular={pularDescanso} onAjustar={ajustarDescanso} />
      )}

      <div className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md gap-2">
        <button
          type="button"
          onClick={() => { void descartarSessao(id).finally(() => nav("/rotinas", { replace: true })); }}
          className="rounded-full border border-red-900 bg-neutral-900 px-5 py-4 font-semibold text-red-300"
        >
          Descartar
        </button>
        <button
          type="button"
          onClick={() => fila.enfileirarConcluir(id)}
          className={`${btnPrimario} flex-1`}
        >
          Concluir treino
        </button>
      </div>
    </main>
  );
}
