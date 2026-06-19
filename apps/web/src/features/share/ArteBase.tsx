import type { ReactNode } from "react";

const DISP = '"Anton", "Arial Narrow", sans-serif';

export function ArteBase({ children }: { children: ReactNode }) {
  return (
    <div style={{ boxSizing: "border-box", width: 1080, height: 1920, background: "#0a0a0a", color: "#fafafa", fontFamily: "Arial, Helvetica, sans-serif", padding: "130px 92px", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: -220, right: -220, width: 640, height: 640, borderRadius: "50%", background: "rgba(194,245,59,.10)" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 20, letterSpacing: 4, fontSize: 38, color: "#c2f53b", fontFamily: DISP, textTransform: "uppercase", zIndex: 2 }}>
        <span style={{ width: 22, height: 22, borderRadius: "50%", background: "#c2f53b" }} />Hércules
      </div>
      {children}
      <div style={{ marginTop: "auto", color: "#737373", fontSize: 34, letterSpacing: 3, fontFamily: DISP, textTransform: "uppercase", zIndex: 2 }}>hércules · app de treino</div>
    </div>
  );
}

export const DISP_FONT = DISP;
