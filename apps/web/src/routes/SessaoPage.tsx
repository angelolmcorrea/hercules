import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import type { SerieRegistrada } from "@hercules/shared";
import { buscarSessao, registrarSerie, concluirSessao, descartarSessao } from "../features/sessao/sessao.api.ts";
import { useFilaSalvamento } from "../features/sessao/useFilaSalvamento.ts";
import type { SeriePatch } from "../features/sessao/fila-salvamento.ts";
import { novoId } from "../lib/id.ts";
import { destravarAudio } from "../lib/audio.ts";
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso.api.ts";
import { TimerDescanso } from "../components/TimerDescanso.tsx";
import { DemoImagens } from "../components/DemoImagens.tsx";
import { telaSimples, btnPrimario } from "../lib/ui.ts";

const cel = "w-full rounded-lg border border-neutral-700 bg-neutral-800 px-1 py-2 text-center text-neutral-100 outline-none placeholder-neutral-600 focus:border-acento";

function mmss(seg: number): string {
  const m = Math.floor(seg / 60);
  const s = (seg % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function SerieRow({ s, enfileirar, onConcluir }: { s: SerieRegistrada; enfileirar: (id: string, p: SeriePatch) => void; onConcluir: () => void }) {
  const [reps, setReps] = useState(s.reps?.toString() ?? "");
  const [peso, setPeso] = useState(s.peso?.toString() ?? "");
  const [rpe, setRpe] = useState(s.rpe?.toString() ?? "");
  const [feita, setFeita] = useState(s.concluida);
  const [aq, setAq] = useState(s.aquecimento);
  const num = (v: string): number | null => (v === "" ? null : Number(v));

  return (
    <tr className={feita ? "bg-acento/10" : ""}>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => setAq((a) => { const nv = !a; enfileirar(s.id, { aquecimento: nv }); return nv; })} className={`text-sm font-semibold ${aq ? "text-acento" : "text-neutral-500"}`} title="aquecimento">
          {aq ? "🔥" : s.numSerie}
        </button>
      </td>
      <td className="px-1 py-1.5"><input value={reps} onChange={(e) => setReps(e.target.value)} onBlur={() => enfileirar(s.id, { reps: num(reps) })} inputMode="numeric" placeholder={s.repsAlvo || "–"} className={cel} /></td>
      <td className="px-1 py-1.5"><input value={peso} onChange={(e) => setPeso(e.target.value)} onBlur={() => enfileirar(s.id, { peso: num(peso) })} inputMode="decimal" placeholder="kg" className={cel} /></td>
      <td className="px-1 py-1.5"><input value={rpe} onChange={(e) => setRpe(e.target.value)} onBlur={() => enfileirar(s.id, { rpe: num(rpe) })} inputMode="decimal" placeholder="–" className={cel} /></td>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => { const nv = !feita; setFeita(nv); enfileirar(s.id, { peso: num(peso), reps: num(reps), rpe: num(rpe), aquecimento: aq, concluida: nv }); if (nv) onConcluir(); }} className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-lg ${feita ? "bg-acento text-black" : "bg-neutral-700 text-neutral-300"}`} aria-label="concluir série">
          {feita ? "✓" : "○"}
        </button>
      </td>
    </tr>
  );
}

export function SessaoPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const [idx, setIdx] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [descanso, setDescanso] = useState<{ id: string; segundos: number } | null>(null);
  const { data: sessao, isLoading } = useQuery({ queryKey: ["sessao", id], queryFn: () => buscarSessao(id), staleTime: Infinity });

  const fila = useFilaSalvamento({
    registrarSerie,
    concluirSessao,
    onConcluido: () => nav("/", { replace: true }),
    onErroFatal: (m) => setErro(m),
  });

  function iniciarDescanso(seg: number, nome: string) {
    if (!seg || seg <= 0) return;
    destravarAudio();
    const d = novoId();
    setDescanso({ id: d, segundos: seg });
    void agendarDescanso(d, seg, "Descanso acabou", `Próxima série — ${nome}`).catch(() => {});
  }
  function fimDescanso() {
    setDescanso((d) => { if (d) void cancelarDescanso(d.id).catch(() => {}); return null; });
  }
  function ajustarDescanso(delta: number) {
    setDescanso((d) => {
      if (!d) return d;
      const n = Math.max(5, d.segundos + delta);
      void agendarDescanso(d.id, n, "Descanso acabou", "Próxima série").catch(() => {});
      return { ...d, segundos: n };
    });
  }

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!sessao) return <main className={`${telaSimples} p-5`}>Sessão não encontrada.</main>;

  const total = sessao.exercicios.length;
  const ex = sessao.exercicios[Math.min(idx, Math.max(0, total - 1))];
  const statusTxt = fila.status === "salvando" ? "Salvando…" : fila.status === "pendente" ? "Sem conexão — salva sozinho quando voltar" : "Tudo salvo";

  return (
    <main className={`${telaSimples} pb-40`}>
      <div className="flex items-center justify-between px-5 pt-6">
        <button type="button" onClick={() => nav("/")} className="text-xl text-neutral-400" aria-label="Sair">✕</button>
        <span className="text-sm text-neutral-400">{Math.min(idx + 1, total)} de {total}</span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} className="rounded-full bg-neutral-800 px-3 py-1 text-neutral-300 disabled:opacity-30">↑</button>
          <button type="button" onClick={() => setIdx((i) => Math.min(total - 1, i + 1))} disabled={idx >= total - 1} className="rounded-full bg-neutral-800 px-3 py-1 text-acento disabled:opacity-30">↓</button>
        </div>
      </div>

      {ex && (
        <>
          <div className="mt-2"><DemoImagens imagens={ex.exercicio.demoImagens} alt={ex.exercicio.nome} /></div>
          <div className="px-5 pt-4">
            <h1 className="text-2xl font-bold">{ex.exercicio.nome}</h1>
            {ex.ultimaVez.length > 0 && <p className="mt-1 text-sm text-acento">Última vez: {ex.ultimaVez.join(" · ")} kg</p>}
          </div>

          <div className="px-5 pt-4">
            <table className="w-full">
              <thead>
                <tr className="text-xs text-neutral-500">
                  <th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso</th><th className="py-1 font-normal">RPE</th><th className="py-1 font-normal">✓</th>
                </tr>
              </thead>
              <tbody>
                {ex.series.map((s) => <SerieRow key={s.id} s={s} enfileirar={fila.enfileirarSerie} onConcluir={() => iniciarDescanso(ex.descansoSeg, ex.exercicio.nome)} />)}
              </tbody>
            </table>

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-neutral-900 px-4 py-3">
              <span className="text-neutral-400">Intervalo</span>
              <span className="font-display text-2xl">{mmss(ex.descansoSeg)}</span>
              <button type="button" onClick={() => iniciarDescanso(ex.descansoSeg, ex.exercicio.nome)} className="rounded-full bg-acento px-4 py-1.5 text-sm font-bold text-black hover:bg-acento-escuro">Iniciar</button>
            </div>
          </div>
        </>
      )}

      <div className={`mx-5 mt-4 rounded-lg px-3 py-1.5 text-center text-xs ${fila.status === "pendente" ? "bg-amber-950 text-amber-300" : "bg-neutral-900 text-neutral-500"}`}>{statusTxt}</div>
      {erro && <div className="mx-5 mt-2 rounded-lg bg-red-500/15 px-3 py-2 text-center text-sm text-red-300">{erro}</div>}

      {descanso && <TimerDescanso segundos={descanso.segundos} onFim={fimDescanso} onPular={fimDescanso} onAjustar={ajustarDescanso} />}

      <div className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md gap-2">
        <button type="button" onClick={() => { void descartarSessao(id).finally(() => nav("/", { replace: true })); }} className="rounded-full border border-red-900 bg-neutral-900 px-5 py-4 font-semibold text-red-300">Descartar</button>
        <button type="button" onClick={() => fila.enfileirarConcluir(id)} className={`${btnPrimario} flex-1`}>Concluir treino</button>
      </div>
    </main>
  );
}
