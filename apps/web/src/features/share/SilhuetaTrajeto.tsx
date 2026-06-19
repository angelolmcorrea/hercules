import type { CSSProperties } from "react";
import { projetarPontos, type PontoLL } from "./silhueta.ts";

export function SilhuetaTrajeto({ pontos, size = 760, style }: { pontos: PontoLL[]; size?: number; style?: CSSProperties }) {
  const pts = projetarPontos(pontos, size, size, 40);
  if (!pts) return null;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={style}>
      <polyline points={pts} fill="none" stroke="#c2f53b" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
