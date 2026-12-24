import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { ArteTreino } from "../features/share/ArteTreino.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ResumoTreino, SerieRegistrada, SessaoExecucao, NovaSerieInput } from "@hercules/shared";
import { buscarSessao, registrarSerie, concluirSessao, descartarSessao, sincronizarSessao, adicionarSerie, adicionarExercicioSessao, removerSerie, reordenarSessao } from "../features/sessao/sessao.api.ts";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";
import { aplicarPatchSerie, aplicarPatchSerieLocal, adicionarSerieNaSessao, adicionarSerieLocal, removerSerieDaSessao, removerSerieLocal, reordenarExerciciosNaSessao, reordenarExerciciosLocal } from "../features/sessao/sessao-local.ts";
import { EXERCICIOS_LIVRES } from "@hercules/shared";
import { limitesDoTreino } from "../features/plano/acesso.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { listarTreinos } from "../features/treinos/treinos.api.ts";
import { Cadeado } from "../components/Cadeado.tsx";
import { atualizarVinculo } from "../features/rotinas/rotinas.api.ts";
import { useFilaSalvamento } from "../features/sessao/useFilaSalvamento.ts";
import { marcarEdicao, podeAplicarAbaixo, aplicarEdicaoAbaixo, textoParaNumero, type EdicaoAtual, type ValorSerie } from "../features/sessao/serie-edicao.ts";
import { contarSeriesPendentes } from "../features/sessao/series-pendentes.ts";
import type { SerieEdit } from "../features/rotinas/series-edit.ts";
import type { SeriePatch } from "../features/sessao/fila-salvamento.ts";
import { novoId } from "../lib/id.ts";
import { destravarAudio } from "../lib/audio.ts";
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso-dispatch.ts";
import { deveCancelarAviso } from "../features/descanso/regras-aviso.ts";
import { ehAndroid } from "../lib/plataforma.ts";
import { TimerDescanso } from "../components/TimerDescanso.tsx";
import { DemoMidia } from "../components/DemoMidia.tsx";
import { urlMidia } from "../services/api.ts";
import { telaSimples, btnPrimario, input as inputCls } from "../lib/ui.ts";

const cel = "w-full rounded-lg border border-neutral-700 bg-neutral-800 px-1 py-2 text-center text-neutral-100 outline-none placeholder-neutral-600 focus:border-acento";

function mmss(seg: number): string {
  const m = Math.floor(seg / 60);
  const s = (seg % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function hms(seg: number): string {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60).toString().padStart(2, "0");
  const s = (seg % 60).toString().padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${Math.floor(seg / 60)}:${s}`;
}

// Descanso persistido (id + instante de fim absoluto). Sobrevive a reload da página
// — no iOS o app em segundo plano pode ser descartado e recarregado; sem isso o
// timer some, embora o aviso por push (agendado no servidor) ainda dispare.
type Descanso = { id: string; fimEm: number; avancarPara?: number | null; corpo?: string };
const CHAVE_DESCANSO = "hercules.descanso";
function salvarDescanso(d: Descanso): void {
  try { localStorage.setItem(CHAVE_DESCANSO, JSON.stringify(d)); } catch { /* quota/privado: ignora */ }
}
function carregarDescanso(): Descanso | null {
  try {
    const raw = localStorage.getItem(CHAVE_DESCANSO);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Descanso>;
    return typeof d.id === "string" && typeof d.fimEm === "number"
      ? { id: d.id, fimEm: d.fimEm, avancarPara: d.avancarPara ?? null, corpo: d.corpo }
      : null;
  } catch { return null; }
}
function limparDescanso(): void {
  try { localStorage.removeItem(CHAVE_DESCANSO); } catch { /* ignora */ }
}

function SerieRow({ s, valor, feita, onCampoChange, enfileirar, onToggleFeita, onConcluir, podeRemover, onRemover }: { s: SerieRegistrada; valor: ValorSerie; feita: boolean; onCampoChange: (campo: "reps" | "peso" | "rpe", valor: string) => void; enfileirar: (id: string, p: SeriePatch) => void; onToggleFeita: (id: string, feita: boolean) => void; onConcluir: (serieId: string) => void; podeRemover: boolean; onRemover: () => void }) {
  const [aq, setAq] = useState(s.aquecimento);
  const { reps, peso, rpe } = valor;

  return (
    <tr className={feita ? "bg-acento/10" : ""}>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => setAq((a) => { const nv = !a; enfileirar(s.id, { aquecimento: nv }); return nv; })} className={`text-sm font-semibold ${aq ? "text-acento" : "text-neutral-500"}`} title="aquecimento">
          {aq ? "🔥" : s.numSerie}
        </button>
      </td>
      <td className="px-1 py-1.5"><input value={reps} onChange={(e) => onCampoChange("reps", e.target.value)} onBlur={() => enfileirar(s.id, { reps: textoParaNumero(reps) })} inputMode="numeric" placeholder={s.repsAlvo || "–"} className={cel} /></td>
      <td className="px-1 py-1.5"><input value={peso} onChange={(e) => onCampoChange("peso", e.target.value)} onBlur={() => enfileirar(s.id, { peso: textoParaNumero(peso) })} inputMode="decimal" placeholder="kg" className={cel} /></td>
      <td className="px-1 py-1.5"><input value={rpe} onChange={(e) => onCampoChange("rpe", e.target.value)} onBlur={() => enfileirar(s.id, { rpe: textoParaNumero(rpe) })} inputMode="decimal" placeholder="–" className={cel} /></td>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => { const nv = !feita; enfileirar(s.id, { peso: textoParaNumero(peso), reps: textoParaNumero(reps), rpe: textoParaNumero(rpe), aquecimento: aq, concluida: nv }); onToggleFeita(s.id, nv); if (nv) onConcluir(s.id); }} className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-lg ${feita ? "bg-acento text-black" : "bg-neutral-700 text-neutral-300"}`} aria-label="concluir série">
          {feita ? "✓" : "○"}
        </button>
      </td>
      <td className="py-1.5 text-center">
        {podeRemover && (
          <button type="button" onClick={onRemover} aria-label="remover série" className="text-neutral-600 hover:text-red-400">✕</button>
        )}
      </td>
    </tr>
  );
}

export function SessaoPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [idx, setIdx] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [descanso, setDescanso] = useState<Descanso | null>(null);
  const [resumo, setResumo] = useState<ResumoTreino | null>(null);
  const [compartilhar, setCompartilhar] = useState(false);
  const [sugerirConcluir, setSugerirConcluir] = useState(false);
  const [confirmarEncerrar, setConfirmarEncerrar] = useState(false);
  const [addExOpen, setAddExOpen] = useState(false);
  const [buscaEx, setBuscaEx] = useState("");
  const { data: sessao, isLoading } = useQuery({ queryKey: ["sessao", id], queryFn: () => buscarSessao(id), staleTime: Infinity });
  const { data: candidatos } = useQuery({ queryKey: ["exercicios", buscaEx], queryFn: () => listarExercicios(buscaEx), enabled: addExOpen && buscaEx.length > 0 });
  const acesso = useAcesso();
  const { data: treinos } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  const [descansoEx, setDescansoEx] = useState<Record<string, number>>({});
  // Quais séries estão marcadas como feitas nesta sessão (fallback: o que veio do servidor).
  // Vive no pai pra o botão "Iniciar" poder marcar a próxima série pendente.
  const [feitas, setFeitas] = useState<Record<string, boolean>>({});
  // Texto dos campos reps/peso/rpe por série, controlado aqui (não em cada SerieRow) —
  // é o que permite "aplicar pra baixo" ler/escrever o valor de séries irmãs.
  const [valores, setValores] = useState<Record<string, ValorSerie>>({});
  const valoresSeedados = useRef(false);
  // Série + campos editados desde a última troca de série/exercício; controla o botão
  // "Aplicar para as próximas séries".
  const [edicao, setEdicao] = useState<EdicaoAtual>(null);

  // Restaura um descanso em andamento após reload (página descartada em segundo plano).
  useEffect(() => {
    const d = carregarDescanso();
    if (d && d.fimEm > Date.now()) setDescanso(d);
    else limparDescanso();
  }, []);

  // Semeia `valores` uma única vez, quando a sessão chega do servidor (staleTime
  // Infinity — depois disso o cache só muda por escrita nossa, já refletida em `valores`).
  useEffect(() => {
    if (valoresSeedados.current || !sessao) return;
    valoresSeedados.current = true;
    const inicial: Record<string, ValorSerie> = {};
    for (const exSessao of sessao.exercicios) {
      for (const serie of exSessao.series) {
        inicial[serie.id] = { reps: serie.reps?.toString() ?? "", peso: serie.peso?.toString() ?? "", rpe: serie.rpe?.toString() ?? "" };
      }
    }
    setValores(inicial);
  }, [sessao]);

  // Troca de exercício invalida a edição rastreada (índice é relativo ao exercício atual).
  useEffect(() => { setEdicao(null); }, [idx]);

  // Troca de sessão (rota /sessao/:id muda de id sem desmontar) invalida a semeadura —
  // senão os campos ficariam em branco mostrando dados da sessão anterior.
  useEffect(() => { valoresSeedados.current = false; }, [id]);

  const fila = useFilaSalvamento({
    sincronizarSessao,
    registrarSerie,
    concluirSessao,
    adicionarSerie: (input: NovaSerieInput) => adicionarSerie(id, input),
    removerSerie: (serieId: string) => removerSerie(id, serieId),
    reordenarSessao: (ordem: string[]) => reordenarSessao(id, ordem),
    onConcluido: (r) => setResumo(r),
    onErroFatal: (m) => setErro(m),
  });

  // Reflete cada edição no cache canônico (e na sessão local offline) ANTES de enfileirar
  // o PATCH — senão ao trocar de exercício o SerieRow remonta lendo o valor antigo, e um
  // blur em branco reescreve null por cima do que já foi salvo no servidor.
  function enfileirarSerieComCache(serieId: string, patch: SeriePatch) {
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? aplicarPatchSerie(old, serieId, patch) : old));
    aplicarPatchSerieLocal(id, serieId, patch);
    fila.enfileirarSerie(serieId, patch);
  }

  function mudarCampo(i: number, serieId: string, campo: "reps" | "peso" | "rpe", valor: string) {
    setValores((v) => ({ ...v, [serieId]: { ...(v[serieId] ?? { reps: "", peso: "", rpe: "" }), [campo]: valor } }));
    if (campo === "reps" || campo === "peso") setEdicao((e) => marcarEdicao(e, i, campo));
  }

  function adicionarSerieNova() {
    if (!ex || ex.rotinaExercicioId == null) return;
    if (ex.series.length >= 12) return; // teto de 12 séries (igual ao editor e ao servidor)
    const serieId = novoId();
    const ultima = ex.series[ex.series.length - 1];
    const nova: SerieRegistrada = {
      id: serieId,
      numSerie: ex.series.length + 1,
      repsAlvo: ultima?.repsAlvo ?? "",
      reps: null,
      peso: ultima?.peso ?? null,
      rpe: null,
      aquecimento: false,
      concluida: false,
    };
    const reId = ex.rotinaExercicioId;
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? adicionarSerieNaSessao(old, reId, nova) : old));
    adicionarSerieLocal(id, reId, nova);
    setValores((v) => ({ ...v, [serieId]: { reps: "", peso: nova.peso?.toString() ?? "", rpe: "" } }));
    setEdicao(null);
    fila.enfileirarNovaSerie({ serieId, rotinaExercicioId: reId, exercicioId: ex.exercicioId, exercicioNome: ex.exercicio.nome, repsAlvo: nova.repsAlvo, peso: nova.peso });
  }

  function removerSerieNova(serieId: string) {
    if (!ex || ex.rotinaExercicioId == null) return;
    const reId = ex.rotinaExercicioId;
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? removerSerieDaSessao(old, reId, serieId) : old));
    removerSerieLocal(id, reId, serieId);
    setEdicao(null);
    fila.enfileirarRemocao(serieId);
  }

  // Adiciona um exercício inteiro com a sessão em andamento (persiste na ficha).
  // Só online: a busca no catálogo exige rede. Substitui o cache pela sessão devolvida
  // e pula pro exercício novo (fim da lista) pra já ficar visível.
  async function adicionarExercicioAoTreino(exercicioId: string): Promise<void> {
    try {
      const atualizada = await adicionarExercicioSessao(id, { rotinaExercicioId: novoId(), exercicioId });
      qc.setQueryData<SessaoExecucao>(["sessao", id], atualizada);
      setAddExOpen(false);
      setBuscaEx("");
      setErro(null);
      setIdx(Math.max(0, atualizada.exercicios.length - 1));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  function iniciarDescanso(seg: number, corpo: string, avancarPara: number | null = null) {
    // Descanso de transição (última série): já mostra o próximo exercício ao INICIAR o
    // descanso, não só ao fim da contagem. O fimDescanso re-aplica (idempotente; recupera
    // reload no meio do descanso, onde o idx volta a 0).
    if (avancarPara != null) setIdx(avancarPara);
    if (!seg || seg <= 0) return;
    destravarAudio();
    const d = novoId();
    const novo: Descanso = { id: d, fimEm: Date.now() + seg * 1000, avancarPara, corpo };
    setDescanso(novo);
    salvarDescanso(novo);
    void agendarDescanso(d, seg, "Descanso acabou", corpo).catch(() => {});
  }
  function fimDescanso(pulou: boolean) {
    if (descanso) {
      if (deveCancelarAviso({ pulou, android: ehAndroid(), oculto: document.hidden })) {
        void cancelarDescanso(descanso.id).catch(() => {});
      }
      if (descanso.avancarPara != null) setIdx(descanso.avancarPara);
    }
    setDescanso(null);
    limparDescanso();
  }
  // ±15s: move o instante de fim e re-agenda o push pro novo restante, preservando
  // o corpo (próxima série / próximo exercício) e o destino de avanço.
  function ajustarDescanso(delta: number) {
    setDescanso((d) => {
      if (!d) return d;
      const fimEm = Math.max(Date.now() + 5000, d.fimEm + delta * 1000);
      const restante = Math.max(1, Math.round((fimEm - Date.now()) / 1000));
      void agendarDescanso(d.id, restante, "Descanso acabou", d.corpo ?? "Próxima série").catch(() => {});
      const novo: Descanso = { ...d, fimEm };
      salvarDescanso(novo);
      return novo;
    });
  }

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!sessao) return <main className={`${telaSimples} p-5`}>Sessão não encontrada.</main>;

  const total = sessao.exercicios.length;
  const ficha = treinos?.flatMap((t) => t.fichas).find((f) => f.id === sessao.rotinaId);
  const pode = limitesDoTreino(acesso, ficha, total, EXERCICIOS_LIVRES);
  const pendentes = contarSeriesPendentes(sessao.exercicios, feitas);
  const ex = sessao.exercicios[Math.min(idx, Math.max(0, total - 1))];
  const decorrido = Math.max(0, Math.floor((agora - new Date(sessao.iniciadaEm).getTime()) / 1000));
  const descansoAtual = ex ? (ex.rotinaExercicioId != null && descansoEx[ex.rotinaExercicioId] != null ? descansoEx[ex.rotinaExercicioId]! : ex.descansoSeg) : 0;
  function mudarDescanso(delta: number): void {
    if (!ex || ex.rotinaExercicioId == null) return;
    const reId = ex.rotinaExercicioId;
    const novo = Math.max(0, descansoAtual + delta);
    setDescansoEx((m) => ({ ...m, [reId]: novo }));
    if (pode.exercicio) void atualizarVinculo(reId, { descansoSeg: novo }).catch(() => {}); // sem edição da ficha, vale só neste treino
  }
  // Decide a notificação e se avança: se todas as séries do exercício ficaram feitas,
  // é o "descanso de transição" — anuncia o próximo exercício (ou "concluir" no último).
  function descansarApos(feitasAgora: Record<string, boolean>): void {
    if (!ex) return;
    // Se TODAS as séries de TODOS os exercícios ficaram feitas, não descansa — sugere concluir.
    const tudoFeito = sessao!.exercicios.length > 0
      && sessao!.exercicios.every((e) => e.series.length > 0 && e.series.every((s) => feitasAgora[s.id] ?? s.concluida));
    if (tudoFeito) { setSugerirConcluir(true); return; }
    const todasFeitas = ex.series.every((s) => feitasAgora[s.id] ?? s.concluida);
    const temProximo = idx < total - 1;
    const avancarPara = todasFeitas && temProximo ? idx + 1 : null;
    const corpo = todasFeitas
      ? (temProximo ? `Próximo: ${sessao!.exercicios[idx + 1]!.exercicio.nome}` : "Última série! Bora concluir")
      : `Próxima série — ${ex.exercicio.nome}`;
    iniciarDescanso(descansoAtual, corpo, avancarPara);
  }
  // Aplica os campos que o usuário editou na série `edicao.i` às séries de baixo do
  // MESMO exercício, atualiza a tela e enfileira o salvamento de cada uma afetada.
  function aplicarProximasNaSessao(): void {
    if (!ex || !edicao) return;
    const arr: SerieEdit[] = ex.series.map((s) => {
      const v = valores[s.id] ?? { reps: "", peso: "", rpe: "" };
      return { id: s.id, reps: v.reps, peso: v.peso };
    });
    const { series: novo, patches } = aplicarEdicaoAbaixo(arr, edicao);
    setValores((v) => {
      const copia = { ...v };
      for (const s of novo) copia[s.id] = { ...(copia[s.id] ?? { reps: "", peso: "", rpe: "" }), reps: s.reps, peso: s.peso };
      return copia;
    });
    for (const { id: serieId, patch } of patches) enfileirarSerieComCache(serieId, patch);
    setEdicao(null);
  }
  function moverExercicioAtual(dir: -1 | 1): void {
    const j = idx + dir;
    if (j < 0 || j >= total) return;
    const nova = [...sessao!.exercicios];
    [nova[idx], nova[j]] = [nova[j]!, nova[idx]!];
    const ordem = nova.map((e) => e.rotinaExercicioId).filter((x): x is string => x != null);
    if (ordem.length !== nova.length) return; // não reordena se houver bloco sem vínculo
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? reordenarExerciciosNaSessao(old, ordem) : old));
    reordenarExerciciosLocal(id, ordem);
    fila.enfileirarOrdem(ordem);
    setIdx(j); // segue o exercício movido
  }
  const statusTxt =fila.status === "salvando" ? "Salvando…" : fila.status === "pendente" ? "Sem conexão — salva sozinho quando voltar" : "Tudo salvo";
  const online = typeof navigator === "undefined" || navigator.onLine !== false;

  return (
    <main className={`${telaSimples} ${descanso ? "pb-[calc(14rem_+_env(safe-area-inset-bottom))]" : "pb-[calc(10rem_+_env(safe-area-inset-bottom))]"}`}>
      <div className="flex items-center justify-between px-5 pt-6">
        <button type="button" onClick={() => nav("/")} className="text-xl text-neutral-400" aria-label="Sair">✕</button>
        <span className="font-display text-2xl tabular-nums" aria-label="tempo de treino">{hms(decorrido)}</span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} className="rounded-full bg-neutral-800 px-3 py-1 text-neutral-300 disabled:opacity-30">↑</button>
          <button type="button" onClick={() => setIdx((i) => Math.min(total - 1, i + 1))} disabled={idx >= total - 1} className="rounded-full bg-neutral-800 px-3 py-1 text-acento disabled:opacity-30">↓</button>
        </div>
      </div>

      <p className="px-5 pt-1 text-center text-xs text-neutral-500">{Math.min(idx + 1, total)} de {total}</p>

      {ex && (
        <>
          <div className="mt-2"><DemoMidia videoUrl={ex.exercicio.demoVideoUrl} imagens={ex.exercicio.demoImagens} alt={ex.exercicio.nome} /></div>
          <div className="px-5 pt-4">
            <h1 className="text-2xl font-bold">{ex.exercicio.nome}</h1>
            {ex.ultimaVez.length > 0 && <p className="mt-1 text-sm text-acento">Última vez: {ex.ultimaVez.join(" · ")} kg</p>}
            {pode.series && <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => moverExercicioAtual(-1)} disabled={idx === 0} className="rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-300 disabled:opacity-30">▲ Mover acima</button>
              <button type="button" onClick={() => moverExercicioAtual(1)} disabled={idx >= total - 1} className="rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-300 disabled:opacity-30">▼ Mover abaixo</button>
            </div>}
          </div>

          <div className="px-5 pt-4">
            <table className="w-full">
              <thead>
                <tr className="text-xs text-neutral-500">
                  <th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso</th><th className="py-1 font-normal">RPE</th><th className="py-1 font-normal">✓</th><th></th>
                </tr>
              </thead>
              <tbody>
                {ex.series.map((s, i) => <SerieRow key={s.id} s={s} valor={valores[s.id] ?? { reps: "", peso: "", rpe: "" }} feita={feitas[s.id] ?? s.concluida} onCampoChange={(campo, valor) => mudarCampo(i, s.id, campo, valor)} enfileirar={enfileirarSerieComCache} onToggleFeita={(sid, f) => setFeitas((m) => ({ ...m, [sid]: f }))} onConcluir={(serieId) => descansarApos({ ...feitas, [serieId]: true })} podeRemover={pode.series && ex.series.length > 1} onRemover={() => removerSerieNova(s.id)} />)}
              </tbody>
            </table>

            {podeAplicarAbaixo(edicao, ex.series.length) && (
              <button type="button" onClick={aplicarProximasNaSessao}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-acento/40 bg-acento/10 py-2 text-sm font-semibold text-acento hover:bg-acento/20">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
                Aplicar para as próximas séries
              </button>
            )}

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-neutral-900 px-4 py-3">
              <span className="text-neutral-400">Intervalo</span>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => mudarDescanso(-15)} className="h-8 w-8 rounded-full bg-neutral-800 text-lg text-neutral-300" aria-label="menos 15 segundos">−</button>
                <span className="font-display text-2xl tabular-nums">{mmss(descansoAtual)}</span>
                <button type="button" onClick={() => mudarDescanso(15)} className="h-8 w-8 rounded-full bg-neutral-800 text-lg text-neutral-300" aria-label="mais 15 segundos">+</button>
              </div>
              <button type="button" onClick={() => {
                const proxima = ex.series.find((s) => !(feitas[s.id] ?? s.concluida));
                let feitasAgora = feitas;
                if (proxima) {
                  setFeitas((m) => ({ ...m, [proxima.id]: true }));
                  enfileirarSerieComCache(proxima.id, { peso: proxima.peso, reps: proxima.reps, concluida: true });
                  feitasAgora = { ...feitas, [proxima.id]: true };
                }
                descansarApos(feitasAgora);
              }} className="rounded-full bg-acento px-4 py-1.5 text-sm font-bold text-black hover:bg-acento-escuro">Iniciar</button>
            </div>

            {pode.series && <button type="button" onClick={adicionarSerieNova} disabled={ex.series.length >= 12} className="mt-3 w-full rounded-2xl border border-neutral-700 py-3 text-sm font-semibold text-neutral-300 hover:border-acento hover:text-acento disabled:opacity-40">+ Adicionar série</button>}
            {!pode.exercicio && (
              <Link to="/assinatura" className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-800 py-3 text-sm text-neutral-400"><Cadeado tamanho={16} />{pode.series ? "Adicionar exercícios" : "Adicionar séries e exercícios"}</Link>
            )}

            {online && pode.exercicio && (!addExOpen ? (
              <button type="button" onClick={() => setAddExOpen(true)} className="mt-3 w-full rounded-2xl border border-neutral-700 py-3 text-sm font-semibold text-neutral-300 hover:border-acento hover:text-acento">+ Adicionar exercício ao treino</button>
            ) : (
              <div className="mt-3 rounded-2xl bg-neutral-900 p-3">
                <div className="flex items-center gap-2">
                  <input value={buscaEx} onChange={(e) => setBuscaEx(e.target.value)} placeholder="Buscar no catálogo..." className={inputCls} autoFocus />
                  <button type="button" onClick={() => { setAddExOpen(false); setBuscaEx(""); }} className="shrink-0 px-2 text-sm text-neutral-400">Cancelar</button>
                </div>
                <ul className="mt-2 flex max-h-64 flex-col gap-1 overflow-y-auto">
                  {candidatos?.slice(0, 30).map((cand) => (
                    <li key={cand.id}>
                      <button type="button" onClick={() => void adicionarExercicioAoTreino(cand.id)} className="flex w-full items-center gap-2 rounded-xl p-1 text-left text-sm hover:bg-neutral-800">
                        {cand.thumbUrl && <img src={urlMidia(cand.thumbUrl)} alt="" className="h-8 w-8 rounded-lg bg-white object-contain" />}{cand.nome}
                      </button>
                    </li>
                  ))}
                  {buscaEx.length > 0 && candidatos?.length === 0 && <li className="p-1 text-sm text-neutral-500">Nada encontrado.</li>}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}

      <div className={`mx-5 mt-4 rounded-lg px-3 py-1.5 text-center text-xs ${fila.status === "pendente" ? "bg-amber-950 text-amber-300" : "bg-neutral-900 text-neutral-500"}`}>{statusTxt}</div>
      {erro && <div className="mx-5 mt-2 rounded-lg bg-red-500/15 px-3 py-2 text-center text-sm text-red-300">{erro}</div>}

      {descanso && <TimerDescanso fimEm={descanso.fimEm} onFim={() => fimDescanso(false)} onPular={() => fimDescanso(true)} onAjustar={ajustarDescanso} />}

      {sugerirConcluir && !resumo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>💪</p>
            <h2 className="mt-2 font-display text-2xl uppercase tracking-wide text-acento">Terminou o treino?</h2>
            <p className="mt-1 text-neutral-400">Você marcou todas as séries.</p>
            <button type="button" onClick={() => { setSugerirConcluir(false); fila.enfileirarConcluir(id); }} className={`${btnPrimario} mt-6`}>Concluir treino</button>
            <button type="button" onClick={() => setSugerirConcluir(false)} className="mt-3 w-full rounded-full border border-neutral-700 py-3 font-bold text-neutral-300">Continuar treinando</button>
          </div>
        </div>
      )}

      {confirmarEncerrar && !resumo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>🏁</p>
            <h2 className="mt-2 font-display text-2xl uppercase tracking-wide text-acento">Encerrar o treino?</h2>
            {pendentes > 0 && <p className="mt-1 text-neutral-400">{pendentes === 1 ? "Falta 1 série." : `Faltam ${pendentes} séries.`}</p>}
            <button type="button" onClick={() => { setConfirmarEncerrar(false); fila.enfileirarConcluir(id); }} className={`${btnPrimario} mt-6`}>Encerrar treino</button>
            <button type="button" onClick={() => setConfirmarEncerrar(false)} className="mt-3 w-full rounded-full border border-neutral-700 py-3 font-bold text-neutral-300">Continuar treinando</button>
          </div>
        </div>
      )}

      {resumo && (
        <>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
            <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
              <p className="text-5xl" aria-hidden>🎉</p>
              <h2 className="mt-2 font-display text-3xl uppercase tracking-wide text-acento">Treino concluído!</h2>
              <p className="mt-1 text-neutral-400">Mandou bem. Bora pro próximo.</p>
              <div className="mt-6 grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-neutral-800 p-3">
                  <p className="font-display text-2xl tabular-nums">{hms(resumo.duracaoSeg)}</p>
                  <p className="mt-1 text-xs text-neutral-500">Tempo</p>
                </div>
                <div className="rounded-2xl bg-neutral-800 p-3">
                  <p className="font-display text-2xl tabular-nums">{resumo.seriesConcluidas}</p>
                  <p className="mt-1 text-xs text-neutral-500">Séries</p>
                </div>
                <div className="rounded-2xl bg-neutral-800 p-3">
                  <p className="font-display text-2xl tabular-nums">{Math.round(resumo.volumeKg).toLocaleString("pt-BR")}</p>
                  <p className="mt-1 text-xs text-neutral-500">Volume (kg)</p>
                </div>
              </div>
              <button type="button" onClick={() => nav("/", { replace: true })} className={`${btnPrimario} mt-6`}>Voltar ao início</button>
              <button type="button" onClick={() => setCompartilhar(true)} className="mt-3 w-full rounded-full border border-acento py-3 font-bold text-acento">Compartilhar</button>
            </div>
          </div>

          {compartilhar && (
            <Suspense fallback={null}>
              <CompartilharModal
                arte={<ArteTreino d={{ rotinaNome: sessao.rotinaNome, dataISO: new Date().toISOString(), duracaoSeg: resumo.duracaoSeg, series: resumo.seriesConcluidas, volumeKg: resumo.volumeKg }} />}
                nome="treino-hercules.png"
                titulo="Meu treino no Hércules"
                onFechar={() => setCompartilhar(false)}
              />
            </Suspense>
          )}
        </>
      )}

      <div className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md gap-2">
        <button type="button" onClick={() => { setErro(null); void descartarSessao(id).then(() => nav("/", { replace: true })).catch((e) => setErro((e as Error).message)); }} className="rounded-full border border-red-900 bg-neutral-900 px-5 py-4 font-semibold text-red-300">Descartar</button>
        <button type="button" onClick={() => setConfirmarEncerrar(true)} className={`${btnPrimario} flex-1`}>Concluir treino</button>
      </div>
    </main>
  );
}
