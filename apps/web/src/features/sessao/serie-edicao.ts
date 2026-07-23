// Rastreio + aplicação de "aplicar reps/peso para as próximas séries" na sessão em
// andamento (SessaoPage). Espelha rotinas/series-edit.ts (mesma ideia no editor de
// ficha), mas aqui cada série já é salva individualmente — aplicar também precisa
// devolver os patches a enfileirar, não só o novo array de valores.
import { aplicarCamposAbaixo, type SerieEdit } from "../rotinas/series-edit.ts";
import type { SeriePatch } from "./fila-salvamento.ts";

export type CampoEditavel = "reps" | "peso";

// Índice da série + quais campos foram editados desde a última troca de série/exercício.
// `i` só é válido contra o array de séries na MESMA ordem em que estava quando foi
// registrado — quem usa isso precisa resetar `edicao` sempre que a lista de séries
// mudar de ordem/tamanho (troca de exercício, adicionar/remover série).
export type EdicaoAtual = { i: number; reps: boolean; peso: boolean } | null;

// Texto do input de uma série (reps/peso/rpe), por id — estado controlado pelo pai.
export type ValorSerie = { reps: string; peso: string; rpe: string };

// Marca que `campo` da série `i` foi editado. Editar outro campo da MESMA série soma
// ao rastreio (reps e peso juntos); editar uma série diferente reinicia o rastreio.
export function marcarEdicao(atual: EdicaoAtual, i: number, campo: CampoEditavel): EdicaoAtual {
  if (atual && atual.i === i) return { ...atual, [campo]: true };
  return { i, reps: campo === "reps", peso: campo === "peso" };
}

// Mostra o botão "Aplicar para as próximas séries" só se houver edição rastreada E
// pelo menos uma série abaixo dela.
export function podeAplicarAbaixo(edicao: EdicaoAtual, totalSeries: number): boolean {
  return edicao != null && edicao.i < totalSeries - 1 && (edicao.reps || edicao.peso);
}

// Converte o texto do input pro número salvo no backend (mesma regra usada no blur
// de cada campo): vazio vira null.
export function textoParaNumero(v: string): number | null {
  return v === "" ? null : Number(v);
}

// Aplica os campos rastreados em `edicao` às séries abaixo dela. Devolve o novo array
// de valores (texto, pra atualizar os inputs) e a lista de patches numéricos a
// enfileirar — um por série afetada, só com os campos aplicados.
export function aplicarEdicaoAbaixo(
  series: SerieEdit[],
  edicao: EdicaoAtual,
): { series: SerieEdit[]; patches: Array<{ id: string; patch: SeriePatch }> } {
  if (!edicao) return { series, patches: [] };
  const campos = ([edicao.reps && "reps", edicao.peso && "peso"] as const).filter(Boolean) as CampoEditavel[];
  if (campos.length === 0) return { series, patches: [] };
  const novo = aplicarCamposAbaixo(series, edicao.i, campos);
  const patches = novo
    .filter((_, j) => j > edicao.i)
    .map((s) => ({
      id: s.id,
      patch: Object.fromEntries(campos.map((c) => [c, textoParaNumero(s[c])])) as SeriePatch,
    }));
  return { series: novo, patches };
}
