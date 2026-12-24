import { useState } from "react";
import type { BoasVindasInput } from "@hercules/shared";
import { btnPrimario, card, erro as erroCls, telaSimples, tituloPagina } from "../../lib/ui.ts";
import { boasVindas } from "./auth.api.ts";

const OPCOES = [
  { dias: 2, nome: "2 dias", detalhe: "Corpo inteiro, segunda e quinta" },
  { dias: 3, nome: "3 dias", detalhe: "A/B/C, segunda, quarta e sexta" },
  { dias: 4, nome: "4 dias", detalhe: "Superior e inferior, segunda, terça, quinta e sexta" },
] as const;

export function BoasVindas({ aoConcluir }: { aoConcluir: () => Promise<void> }) {
  const [dias, setDias] = useState<2 | 3 | 4 | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  async function enviar(d: BoasVindasInput["dias"]): Promise<void> {
    setOcupado(true); setFalhou(false);
    try { await boasVindas(d); await aoConcluir(); } catch { setFalhou(true); } finally { setOcupado(false); }
  }
  return (
    <main className={`${telaSimples} px-5 pb-10 pt-12`}>
      <h1 className={tituloPagina}>Quantos dias por semana você treina?</h1>
      <p className="mt-2 text-neutral-400">Você recebe treinos prontos para 2, 3 e 4 dias. O que escolher aqui começa ativo; dá para trocar depois na aba Fichas.</p>
      <div role="radiogroup" className="mt-6 space-y-3">
        {OPCOES.map((o) => (
          <button key={o.dias} type="button" role="radio" aria-checked={dias === o.dias} onClick={() => setDias(o.dias)} className={`${card} w-full border p-5 text-left ${dias === o.dias ? "border-acento" : "border-transparent"}`}>
            <span className="block text-xl font-bold">{o.nome}</span><span className="text-sm text-neutral-400">{o.detalhe}</span>
          </button>
        ))}
      </div>
      <p className="mt-5 text-sm text-neutral-400">Sugestão geral para quem está começando. Não substitui a orientação de um profissional de educação física. Se você tem dor, lesão ou problema de saúde, consulte um médico antes.</p>
      {falhou && <p role="alert" className={`${erroCls} mt-4`}>Não foi possível salvar. Confira a internet e tente de novo.</p>}
      <button type="button" disabled={ocupado || dias === null} onClick={() => void enviar(dias)} className={`${btnPrimario} mt-6`}>Começar com este treino</button>
      <button type="button" disabled={ocupado} onClick={() => void enviar(null)} className="mt-3 w-full py-3 text-sm text-neutral-300 underline">Escolher depois</button>
    </main>
  );
}
