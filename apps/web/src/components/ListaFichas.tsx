import type { Rotina } from "@hercules/shared";
import { Link } from "react-router-dom";
import { rotulosDias } from "../lib/proxima-ficha.ts";
import { cardClicavel } from "../lib/ui.ts";
import { bloqueada } from "../features/plano/acesso.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { Cadeado } from "./Cadeado.tsx";
import { Seta } from "./Seta.tsx";

// `de`: para onde o "Voltar" da ficha leva.
export function ListaFichas({ fichas, de }: { fichas: Rotina[]; de: string }) {
  const acesso = useAcesso();
  return (
    <ul className="flex flex-col gap-2">
      {fichas.map((r, i) => (
        <li key={r.id}>
          <Link to={`/rotinas/${r.id}`} state={{ de }} className={`${cardClicavel} flex items-center gap-4 p-4`}>
            <span className="font-display text-3xl text-neutral-600">{String(i + 1).padStart(2, "0")}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-acento">{r.nome}</p>
              {r.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(r.diasSemana)}</p>}
            </div>
            {bloqueada(acesso, r) ? <Cadeado /> : <Seta />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
