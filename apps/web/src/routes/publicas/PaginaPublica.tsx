import type { ReactNode } from "react";
import { telaSimples, tituloPagina } from "../../lib/ui.ts";

export function PaginaPublica({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className={`${telaSimples} mx-auto max-w-2xl px-5 pb-16 pt-10`}>
      <button type="button" onClick={() => (history.length > 1 ? history.back() : location.assign("/"))} className="text-sm text-neutral-400">‹ Voltar</button>
      <h1 className={`${tituloPagina} mb-5 mt-1`}>{titulo}</h1>
      <div className="space-y-4 text-neutral-300 [&_h2]:pt-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-neutral-100 [&_li]:ml-5 [&_li]:list-disc">{children}</div>
    </main>
  );
}
