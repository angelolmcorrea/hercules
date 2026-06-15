import { useState } from "react";
import { card } from "../lib/ui.ts";

const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

// Chave de dia em horário LOCAL (YYYY-MM-DD). Não usar toISOString (é UTC e pode trocar o dia).
export function chaveData(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dia}`;
}

export function CalendarioMes({
  diasComTreino,
  diasComCorrida,
  onSelecionarDia,
}: {
  diasComTreino: Set<string>;
  diasComCorrida?: Set<string>;
  onSelecionarDia: (chave: string) => void;
}) {
  const hoje = new Date();
  const [vista, setVista] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() });
  const chaveHoje = chaveData(hoje);

  const primeiroDiaSemana = new Date(vista.ano, vista.mes, 1).getDay();
  const diasNoMes = new Date(vista.ano, vista.mes + 1, 0).getDate();
  const celulas: (number | null)[] = [
    ...Array<null>(primeiroDiaSemana).fill(null),
    ...Array.from({ length: diasNoMes }, (_, i) => i + 1),
  ];

  function mudarMes(delta: number): void {
    setVista((v) => {
      const d = new Date(v.ano, v.mes + delta, 1);
      return { ano: d.getFullYear(), mes: d.getMonth() };
    });
  }

  return (
    <div className={`${card} p-4`}>
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => mudarMes(-1)} aria-label="Mês anterior" className="h-9 w-9 rounded-full bg-neutral-800 text-lg text-neutral-300">‹</button>
        <span className="font-display text-xl uppercase tracking-wide">{MESES[vista.mes]} {vista.ano}</span>
        <button type="button" onClick={() => mudarMes(1)} aria-label="Próximo mês" className="h-9 w-9 rounded-full bg-neutral-800 text-lg text-neutral-300">›</button>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-neutral-500">
        {DIAS_SEMANA.map((d, i) => <span key={i}>{d}</span>)}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {celulas.map((dia, i) => {
          if (dia === null) return <span key={i} />;
          const chave = chaveData(new Date(vista.ano, vista.mes, dia));
          const temTreino = diasComTreino.has(chave);
          const temCorrida = diasComCorrida?.has(chave) ?? false;
          const ehHoje = chave === chaveHoje;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelecionarDia(chave)}
              aria-label={`${dia}${temTreino ? " — treino" : ""}${temCorrida ? " — corrida" : ""}`}
              className={`relative flex h-10 items-center justify-center rounded-lg text-sm ${
                temTreino ? "bg-acento font-bold text-black" : "text-neutral-300 hover:bg-neutral-800"
              } ${ehHoje && !temTreino ? "ring-1 ring-acento/60" : ""}`}
            >
              {dia}
              {temCorrida && <span className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${temTreino ? "bg-black/70" : "bg-amber-400"}`} aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
