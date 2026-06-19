import { ArteBase, DISP_FONT } from "./ArteBase.tsx";
import { fmtTempo } from "../../lib/formato.ts";

export interface DadosTreino { rotinaNome: string; dataISO: string; duracaoSeg: number; series: number; volumeKg: number }

function dataLonga(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function ArteTreino({ d }: { d: DadosTreino }) {
  const linha = (l: string, v: string) => (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", borderBottom: "2px solid #262626", paddingBottom: 26 }}>
      <span style={{ fontFamily: DISP_FONT, textTransform: "uppercase", color: "#a3a3a3", fontSize: 40, letterSpacing: 2 }}>{l}</span>
      <span style={{ fontFamily: DISP_FONT, fontSize: 104, lineHeight: 1 }}>{v}</span>
    </div>
  );
  return (
    <ArteBase>
      <div style={{ fontFamily: DISP_FONT, textTransform: "uppercase", fontSize: 150, lineHeight: .92, marginTop: 90, zIndex: 2 }}>Treino<br />concluído</div>
      <div style={{ color: "#c2f53b", fontSize: 54, marginTop: 40, fontWeight: "bold", fontFamily: DISP_FONT, textTransform: "uppercase" }}>{d.rotinaNome || "Treino"}</div>
      <div style={{ color: "#a3a3a3", fontSize: 38, marginTop: 16 }}>{dataLonga(d.dataISO)}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 120, zIndex: 2 }}>
        {linha("Tempo", fmtTempo(d.duracaoSeg))}
        {linha("Séries", String(d.series))}
        {linha("Volume", `${Math.round(d.volumeKg).toLocaleString("pt-BR")} kg`)}
      </div>
    </ArteBase>
  );
}
