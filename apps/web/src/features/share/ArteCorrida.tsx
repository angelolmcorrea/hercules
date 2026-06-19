import { formatarPace } from "@hercules/shared";
import { ArteBase, DISP_FONT } from "./ArteBase.tsx";
import { fmtKm, fmtTempo } from "../../lib/formato.ts";
import { SilhuetaTrajeto } from "./SilhuetaTrajeto.tsx";
import type { PontoLL } from "./silhueta.ts";

export interface DadosCorrida { dataISO: string; distanciaM: number; duracaoSeg: number; paceSegKm: number; pontos: PontoLL[] }

function dataLonga(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function ArteCorrida({ d }: { d: DadosCorrida }) {
  const stat = (v: string, l: string) => (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ fontFamily: DISP_FONT, fontSize: 92, lineHeight: 1 }}>{v}</div>
      <div style={{ color: "#a3a3a3", fontSize: 30, marginTop: 12, fontFamily: DISP_FONT, textTransform: "uppercase", letterSpacing: 1 }}>{l}</div>
    </div>
  );
  return (
    <ArteBase>
      <div style={{ fontFamily: DISP_FONT, textTransform: "uppercase", fontSize: 132, lineHeight: .92, marginTop: 70, zIndex: 2 }}>Corrida</div>
      <div style={{ color: "#a3a3a3", fontSize: 38, marginTop: 16 }}>{dataLonga(d.dataISO)}</div>
      <div style={{ display: "flex", gap: 24, marginTop: 70, zIndex: 2 }}>
        {stat(fmtKm(d.distanciaM), "km")}
        {stat(fmtTempo(d.duracaoSeg), "tempo")}
        {stat(formatarPace(d.paceSegKm), "/km")}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 60, zIndex: 2 }}>
        <SilhuetaTrajeto pontos={d.pontos} size={760} />
      </div>
    </ArteBase>
  );
}
