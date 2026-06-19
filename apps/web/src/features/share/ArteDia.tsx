import { formatarPace } from "@hercules/shared";
import { ArteBase, DISP_FONT } from "./ArteBase.tsx";
import { fmtKm, fmtTempo } from "../../lib/formato.ts";

export interface ItemTreino { nome: string; series: number; volumeKg: number }
export interface ItemCorrida { distanciaM: number; duracaoSeg: number; paceSegKm: number }
export interface DadosDia { dataISO: string; treinos: ItemTreino[]; corridas: ItemCorrida[] }

function dataLonga(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function ArteDia({ d }: { d: DadosDia }) {
  const bloco = (titulo: string, detalhe: string, key: string) => (
    <div key={key} style={{ padding: "30px 0", borderBottom: "2px solid #1f1f1f" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <span style={{ fontFamily: DISP_FONT, textTransform: "uppercase", fontSize: 46 }}>{titulo}</span>
        <span style={{ color: "#c2f53b", fontSize: 34, fontFamily: DISP_FONT }}>{detalhe}</span>
      </div>
    </div>
  );
  return (
    <ArteBase>
      <div style={{ fontFamily: DISP_FONT, textTransform: "uppercase", fontSize: 120, lineHeight: .92, marginTop: 60, zIndex: 2 }}>Treino do dia</div>
      <div style={{ color: "#c2f53b", fontSize: 42, marginTop: 18, fontFamily: DISP_FONT, textTransform: "uppercase" }}>{dataLonga(d.dataISO)}</div>
      <div style={{ marginTop: 70, zIndex: 2 }}>
        {d.treinos.map((t, i) => bloco(t.nome || "Treino", `${t.series} séries · ${Math.round(t.volumeKg).toLocaleString("pt-BR")} kg`, `t${i}`))}
        {d.corridas.map((c, i) => bloco("Corrida", `${fmtKm(c.distanciaM)} km · ${fmtTempo(c.duracaoSeg)} · ${formatarPace(c.paceSegKm)}/km`, `c${i}`))}
      </div>
    </ArteBase>
  );
}
