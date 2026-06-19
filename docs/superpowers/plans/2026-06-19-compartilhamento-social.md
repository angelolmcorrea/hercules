# Compartilhamento social (Stories) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerar e compartilhar uma arte 1080×1920 (Stories) do treino, da corrida ou do dia inteiro, com a identidade Hércules.

**Architecture:** Componentes de arte renderizados off-screen em tamanho real, capturados em PNG com `html-to-image`, compartilhados via Web Share API (fallback download). Silhueta do trajeto como SVG. Reusa o cálculo de resumo da Entrega A.

**Tech Stack:** React + Vite + TS, `html-to-image`, Web Share API, SVG.

Spec: `docs/superpowers/specs/2026-06-19-compartilhamento-social-design.md`. Depende da Entrega A (`features/historico/resumo.ts`).

**Ambiente:** `pnpm` fora do PATH → `corepack pnpm` / `npx`. Instalar dep: `corepack pnpm --filter @hercules/web add html-to-image` (da raiz). Teste puro: `cd apps/web && npx tsx --test <arquivo>`. Typecheck: `npx tsc --noEmit`. Build: `cd apps/web && corepack pnpm build`. Branch `master` (consentido).

Identidade: fundo `#0a0a0a`, acento `#c2f53b`, neutral `#a3a3a3`/`#171717`, fonte display "Anton" (já importada em `index.css`). Helpers existentes: `fmtTempo`/`fmtKm` (`lib/formato.ts`), `formatarPace` (`@hercules/shared`).

---

## Task 1: Dep + `lib/share.ts` (gerar PNG + compartilhar)

**Files:**
- Modify: `apps/web/package.json` (via `pnpm add`)
- Create: `apps/web/src/lib/share.ts`

- [ ] **Step 1: Instalar `html-to-image`**

Run (da raiz): `corepack pnpm --filter @hercules/web add html-to-image`
Expected: aparece em `apps/web/package.json` → dependencies.

- [ ] **Step 2: `lib/share.ts`**

Create `apps/web/src/lib/share.ts`:

```ts
import { toBlob } from "html-to-image";

// Captura um nó (1080×1920) em PNG. Aguarda as fontes (Anton) e um frame de layout.
// No iOS a primeira captura às vezes sai em branco (cache de imagens) — daí a 1ª
// passada descartada.
export async function gerarPng(node: HTMLElement, nome: string): Promise<File> {
  if (document.fonts?.ready) await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  const opts = { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: "#0a0a0a", cacheBust: true };
  await toBlob(node, opts); // descartada (warm-up iOS)
  const blob = await toBlob(node, opts);
  if (!blob) throw new Error("Falha ao gerar a imagem.");
  return new File([blob], nome, { type: "image/png" });
}

export function podeCompartilharArquivo(file: File): boolean {
  return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [file] });
}

export async function compartilharPng(file: File, title: string): Promise<void> {
  await navigator.share({ files: [file], title });
}

export function baixarPng(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/lib/share.ts pnpm-lock.yaml
git commit -m "feat(web): html-to-image + lib/share (gerar PNG + Web Share)"
```

---

## Task 2: Silhueta do trajeto (projeção pura + SVG)

**Files:**
- Create: `apps/web/src/features/share/silhueta.ts`
- Create: `apps/web/src/features/share/silhueta.test.ts`
- Create: `apps/web/src/features/share/SilhuetaTrajeto.tsx`

- [ ] **Step 1: Teste da projeção**

Create `apps/web/src/features/share/silhueta.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { projetarPontos } from "./silhueta.ts";

test("projetarPontos: <2 pontos => string vazia", () => {
  assert.equal(projetarPontos([], 100, 100, 10), "");
  assert.equal(projetarPontos([{ lat: 1, lng: 1 }], 100, 100, 10), "");
});

test("projetarPontos: enquadra dentro de [pad, dim-pad]", () => {
  const pts = [{ lat: 0, lng: 0 }, { lat: 0.01, lng: 0.01 }, { lat: 0, lng: 0.02 }];
  const s = projetarPontos(pts, 100, 100, 10);
  const coords = s.split(" ").map((p) => p.split(",").map(Number));
  for (const [x, y] of coords) {
    assert.ok(x! >= 9.9 && x! <= 90.1, `x fora: ${x}`);
    assert.ok(y! >= 9.9 && y! <= 90.1, `y fora: ${y}`);
  }
});

test("projetarPontos: norte fica em cima (lat maior => y menor)", () => {
  const pts = [{ lat: 0, lng: 0 }, { lat: 0.02, lng: 0 }];
  const [a, b] = projetarPontos(pts, 100, 100, 10).split(" ").map((p) => Number(p.split(",")[1]));
  assert.ok(b! < a!, "ponto mais ao norte deveria ter y menor");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx tsx --test src/features/share/silhueta.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `silhueta.ts`**

Create `apps/web/src/features/share/silhueta.ts`:

```ts
export interface PontoLL { lat: number; lng: number }

// Projeta lat/lng pra coordenadas SVG dentro de [pad, dim-pad], preservando proporção
// (corrige longitude por cos(lat) — graus de lng "encolhem" longe do equador). Norte
// em cima (lat maior => y menor). Menos de 2 pontos => "".
export function projetarPontos(pontos: PontoLL[], w: number, h: number, pad: number): string {
  if (pontos.length < 2) return "";
  const lats = pontos.map((p) => p.lat);
  const lngs = pontos.map((p) => p.lng);
  const latMin = Math.min(...lats), latMax = Math.max(...lats);
  const lngMin = Math.min(...lngs), lngMax = Math.max(...lngs);
  const kx = Math.cos(((latMin + latMax) / 2) * Math.PI / 180);
  const gw = Math.max((lngMax - lngMin) * kx, 1e-9);
  const gh = Math.max(latMax - latMin, 1e-9);
  const escala = Math.min((w - 2 * pad) / gw, (h - 2 * pad) / gh);
  const offX = (w - gw * escala) / 2;
  const offY = (h - gh * escala) / 2;
  return pontos
    .map((p) => {
      const x = offX + (p.lng - lngMin) * kx * escala;
      const y = offY + (latMax - p.lat) * escala;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd apps/web && npx tsx --test src/features/share/silhueta.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Componente `SilhuetaTrajeto`**

Create `apps/web/src/features/share/SilhuetaTrajeto.tsx`:

```tsx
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
```

- [ ] **Step 6: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/features/share/silhueta.ts apps/web/src/features/share/silhueta.test.ts apps/web/src/features/share/SilhuetaTrajeto.tsx
git commit -m "feat(web): silhueta do trajeto (projeção pura + SVG)"
```

---

## Task 3: Componentes de arte (1080×1920, identidade Hércules)

**Files:**
- Create: `apps/web/src/features/share/ArteBase.tsx`
- Create: `apps/web/src/features/share/ArteTreino.tsx`
- Create: `apps/web/src/features/share/ArteCorrida.tsx`
- Create: `apps/web/src/features/share/ArteDia.tsx`

> Estilos **inline** (objetos `style`), não classes Tailwind — garante captura fiel pelo html-to-image. Fonte display: `fontFamily: '"Anton", "Arial Narrow", sans-serif'`.

- [ ] **Step 1: `ArteBase`**

Create `apps/web/src/features/share/ArteBase.tsx`:

```tsx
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
```

- [ ] **Step 2: `ArteTreino` (minimalista — estilo aprovado)**

Create `apps/web/src/features/share/ArteTreino.tsx`:

```tsx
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
```

- [ ] **Step 3: `ArteCorrida` (stats + silhueta)**

Create `apps/web/src/features/share/ArteCorrida.tsx`:

```tsx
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
```

- [ ] **Step 4: `ArteDia` (combina treinos + corridas)**

Create `apps/web/src/features/share/ArteDia.tsx`:

```tsx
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
```

- [ ] **Step 5: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/features/share/ArteBase.tsx apps/web/src/features/share/ArteTreino.tsx apps/web/src/features/share/ArteCorrida.tsx apps/web/src/features/share/ArteDia.tsx
git commit -m "feat(web): artes de compartilhamento (treino, corrida, dia)"
```

---

## Task 4: `CompartilharModal` (render off-screen + preview)

**Files:**
- Create: `apps/web/src/features/share/CompartilharModal.tsx`

- [ ] **Step 1: Implementar o modal**

Create `apps/web/src/features/share/CompartilharModal.tsx`:

```tsx
import { useEffect, useRef, useState, type ReactNode } from "react";
import { gerarPng, podeCompartilharArquivo, compartilharPng, baixarPng } from "../../lib/share.ts";

// Renderiza `arte` (1080×1920) fora da tela, captura em PNG e mostra preview + ações.
export function CompartilharModal({ arte, nome, titulo, onFechar }: { arte: ReactNode; nome: string; titulo: string; onFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    let objUrl: string | null = null;
    (async () => {
      try {
        if (!ref.current) return;
        const f = await gerarPng(ref.current, nome);
        if (!vivo) return;
        objUrl = URL.createObjectURL(f);
        setFile(f);
        setUrl(objUrl);
      } catch (e) {
        if (vivo) setErro((e as Error).message);
      }
    })();
    return () => { vivo = false; if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [nome]);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20 }}>
      {/* nó capturado, fora da tela */}
      <div style={{ position: "fixed", left: -10000, top: 0 }} aria-hidden>
        <div ref={ref}>{arte}</div>
      </div>

      {erro && <p className="text-red-300">{erro}</p>}
      {!erro && !url && <p className="text-neutral-300">Gerando imagem...</p>}
      {url && <img src={url} alt="prévia" style={{ maxHeight: "70vh", width: "auto", borderRadius: 16 }} />}

      <div className="mt-5 flex w-full max-w-sm flex-col gap-3">
        {file && podeCompartilharArquivo(file) && (
          <button type="button" onClick={() => void compartilharPng(file, titulo).catch(() => {})} className="rounded-full bg-acento py-4 font-bold text-black">Compartilhar nos stories</button>
        )}
        {file && <button type="button" onClick={() => baixarPng(file)} className="rounded-full border border-neutral-600 py-3 font-semibold text-neutral-200">Baixar imagem</button>}
        <button type="button" onClick={onFechar} className="rounded-full py-3 font-semibold text-neutral-400">Fechar</button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/features/share/CompartilharModal.tsx
git commit -m "feat(web): CompartilharModal — render off-screen, preview e ações"
```

---

## Task 5: Botão "Compartilhar" no fim do treino (`SessaoPage`)

**Files:**
- Modify: `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Estado + import**

Modify `apps/web/src/routes/SessaoPage.tsx`:

(a) Imports:

```tsx
import { lazy, Suspense } from "react";
import { ArteTreino } from "../features/share/ArteTreino.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
```
(Se `lazy`/`Suspense` já estão importados de "react" no arquivo, juntar; senão adicionar à linha de import existente.)

(b) Estado (perto dos outros `useState`): `const [compartilhar, setCompartilhar] = useState(false);`

- [ ] **Step 2: Botão no modal de resumo + modal de share**

Modify `SessaoPage.tsx` — no bloco do `resumo` (modal de treino concluído), antes do botão "Voltar ao início", adicionar:

```tsx
            <button type="button" onClick={() => setCompartilhar(true)} className="mt-3 w-full rounded-full border border-acento py-3 font-bold text-acento">Compartilhar</button>
```

E, dentro do bloco `{resumo && (...)}` (após o conteúdo do card, ainda sob a condição de `resumo`), adicionar o modal:

```tsx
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
```

- [ ] **Step 3: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(web): botão Compartilhar no fim do treino"
```

---

## Task 6: Botão "Compartilhar" na corrida (`CorridaDetalhePage`)

**Files:**
- Modify: `apps/web/src/routes/CorridaDetalhePage.tsx`

- [ ] **Step 1: Import + estado + botão + modal**

Modify `apps/web/src/routes/CorridaDetalhePage.tsx`:

(a) Imports:

```tsx
import { lazy, Suspense, useState } from "react";
import { ArteCorrida } from "../features/share/ArteCorrida.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
```

(b) Estado: `const [compartilhar, setCompartilhar] = useState(false);`

(c) Acima do botão "Remover corrida" (no bloco fixo do rodapé), trocar a `<div>` do rodapé por uma que tenha os dois botões:

```tsx
      <div className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md flex-col gap-2">
        <button type="button" onClick={() => setCompartilhar(true)} className="w-full rounded-full bg-acento py-4 font-bold text-black">Compartilhar</button>
        <button type="button" onClick={() => { if (window.confirm("Remover esta corrida do histórico?")) remover.mutate(); }} disabled={remover.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300 disabled:opacity-50">Remover corrida</button>
      </div>

      {compartilhar && (
        <Suspense fallback={null}>
          <CompartilharModal
            arte={<ArteCorrida d={{ dataISO: corrida.concluidaEm ?? new Date().toISOString(), distanciaM: corrida.distanciaM, duracaoSeg: corrida.duracaoSeg, paceSegKm: corrida.paceSegKm, pontos: corrida.pontos }} />}
            nome="corrida-hercules.png"
            titulo="Minha corrida no Hércules"
            onFechar={() => setCompartilhar(false)}
          />
        </Suspense>
      )}
```

(Confirmar que `corrida` tem `distanciaM`/`duracaoSeg`/`paceSegKm`/`pontos`/`concluidaEm` — é `CorridaDetalhe`.)

- [ ] **Step 2: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/routes/CorridaDetalhePage.tsx
git commit -m "feat(web): botão Compartilhar na corrida"
```

---

## Task 7: Botão "Compartilhar o dia" no histórico (`HistoricoPage`)

**Files:**
- Modify: `apps/web/src/routes/HistoricoPage.tsx`

- [ ] **Step 1: Imports + estado + buscar detalhes + montar ArteDia**

Modify `apps/web/src/routes/HistoricoPage.tsx`:

(a) Imports:

```tsx
import { lazy, Suspense } from "react";
import { buscarSessao } from "../features/sessao/sessao.api.ts";
import { resumirTreino } from "../features/historico/resumo.ts";
import { ArteDia } from "../features/share/ArteDia.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
```
(`useState` já está importado.)

(b) Estado:

```tsx
  const [dia, setDia] = useState<{ treinos: { nome: string; series: number; volumeKg: number }[]; corridas: { distanciaM: number; duracaoSeg: number; paceSegKm: number }[] } | null>(null);
  const [carregandoDia, setCarregandoDia] = useState(false);
```

(c) Função que monta os dados do dia (busca o detalhe de cada treino pra volume/séries):

```tsx
  async function abrirCompartilharDia(): Promise<void> {
    setCarregandoDia(true);
    try {
      const treinos = await Promise.all(treinosDoDia.map(async (s) => {
        const det = await buscarSessao(s.id);
        const r = resumirTreino(det.exercicios);
        return { nome: s.rotinaNome || "Treino", series: r.series, volumeKg: r.volume };
      }));
      const corridasDia = corridasDoDia.map((c) => ({ distanciaM: c.distanciaM, duracaoSeg: c.duracaoSeg, paceSegKm: c.paceSegKm }));
      setDia({ treinos, corridas: corridasDia });
    } finally {
      setCarregandoDia(false);
    }
  }
```

- [ ] **Step 2: Botão no sheet do dia + modal**

Modify `HistoricoPage.tsx` — no sheet (`{diaAberto && (...)}`), quando houver treinos ou corridas, adicionar o botão de compartilhar (perto do "+ Adicionar treino"):

```tsx
            {(treinosDoDia.length > 0 || corridasDoDia.length > 0) && (
              <button type="button" disabled={carregandoDia} onClick={() => void abrirCompartilharDia()} className="mt-3 w-full rounded-full border border-acento py-3 font-bold text-acento disabled:opacity-50">{carregandoDia ? "Gerando..." : "Compartilhar o dia"}</button>
            )}
```

E o modal (fora do sheet, no fim do `return`, antes de `<BottomNav />`):

```tsx
      {dia && diaAberto && (
        <Suspense fallback={null}>
          <CompartilharModal
            arte={<ArteDia d={{ dataISO: new Date(`${diaAberto}T12:00:00`).toISOString(), treinos: dia.treinos, corridas: dia.corridas }} />}
            nome="dia-hercules.png"
            titulo="Meu dia no Hércules"
            onFechar={() => setDia(null)}
          />
        </Suspense>
      )}
```

- [ ] **Step 2b: Typecheck + commit**

Run: `cd apps/web && npx tsc --noEmit` → sem erros.

```bash
git add apps/web/src/routes/HistoricoPage.tsx
git commit -m "feat(web): compartilhar o dia (treinos + corridas) no histórico"
```

---

## Task 8: Verificação final — testes + build + bundle

**Files:** nenhum (pode tocar `App.tsx` se precisar de lazy-load extra)

- [ ] **Step 1: Testes puros**

Run: `cd apps/web && npx tsx --test src/features/share/silhueta.test.ts` → PASS.

- [ ] **Step 2: Typecheck monorepo + build**

Run (raiz): `corepack pnpm -r typecheck` → Done.
Run: `cd apps/web && corepack pnpm build` → sem erro. Anotar o tamanho do chunk inicial e dos chunks lazy (CompartilharModal/html-to-image devem estar **fora** do chunk inicial, por causa do `lazy()`).

- [ ] **Step 3: Se o chunk inicial cresceu muito** (html-to-image vazou pro inicial): confirmar que `CompartilharModal` é sempre importado via `lazy()` (nas 3 telas) e que `lib/share.ts` (que importa `html-to-image`) só é importado pelo modal. Corrigir imports se algum puxar direto.

---

## Verificação final (manual, device)

1. Concluir um treino → "Compartilhar" → preview da arte correta → "Compartilhar nos stories" abre o share do SO (Instagram nas opções).
2. Abrir uma corrida com trajeto → "Compartilhar" → silhueta fiel ao percurso.
3. Histórico → dia com treino(s) e/ou corrida(s) → "Compartilhar o dia" → arte combinada.
4. Desktop (sem Web Share de arquivo): botão "Baixar imagem" funciona.
5. Conferir que a fonte Anton aparece na imagem (não o fallback).
