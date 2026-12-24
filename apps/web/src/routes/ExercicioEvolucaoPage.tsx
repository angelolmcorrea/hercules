import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import type { PeriodoEvolucao } from "@hercules/shared";
import { buscarEvolucao } from "../features/evolucao/evolucao.api.ts";
import { buscarExercicio } from "../features/exercicios/exercicios.api.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { AvisoPlano } from "../components/AvisoPlano.tsx";
import { GraficoEvolucao } from "../features/evolucao/GraficoEvolucao.tsx";
import { telaSimples } from "../lib/ui.ts";

const PERIODOS: { valor: PeriodoEvolucao; rotulo: string }[] = [
  { valor: "1m", rotulo: "1 mês" },
  { valor: "3m", rotulo: "3 meses" },
  { valor: "tudo", rotulo: "Tudo" },
];

export function ExercicioEvolucaoPage() {
  const { id = "" } = useParams();
  const [periodo, setPeriodo] = useState<PeriodoEvolucao>("3m");

  const { completo } = useAcesso();
  const { data: ex } = useQuery({ queryKey: ["exercicio", id], queryFn: () => buscarExercicio(id) });
  const { data, isLoading, isError } = useQuery({
    queryKey: ["evolucao", id, periodo],
    queryFn: () => buscarEvolucao(id, periodo),
    enabled: completo,
  });

  if (!completo) return (
    <main className={`${telaSimples} px-5 pt-6`}>
      <Link to={`/exercicios/${id}`} className="text-sm text-acento">&larr; Voltar</Link>
      <h1 className="py-4 text-2xl font-bold">Evolução{ex ? ` — ${ex.nome}` : ""}</h1>
      <AvisoPlano titulo="Gráficos na assinatura" texto="Seus treinos continuam registrados. Ao assinar, a evolução aparece aqui com tudo o que você já fez." />
    </main>
  );

  const semDados = data && data.pontos.length === 0;

  return (
    <main className={telaSimples}>
      <div className="px-5 pt-6">
        <Link to={`/exercicios/${id}`} className="text-sm text-acento">&larr; Voltar</Link>
      </div>
      <h1 className="px-5 pt-4 text-2xl font-bold">Evolução{ex ? ` — ${ex.nome}` : ""}</h1>

      {data?.pr && (
        <div className="mx-5 mt-4 rounded-xl bg-neutral-800/60 px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-neutral-400">Recorde de carga</p>
          <p className="text-xl font-bold">{data.pr.peso} kg <span className="text-neutral-400 text-base font-normal">× {data.pr.reps}</span></p>
        </div>
      )}

      <div className="flex gap-2 px-5 pt-4">
        {PERIODOS.map((p) => (
          <button
            key={p.valor}
            type="button"
            aria-pressed={periodo === p.valor}
            onClick={() => setPeriodo(p.valor)}
            className={`rounded-full px-3 py-1 text-sm ${periodo === p.valor ? "bg-acento text-black" : "bg-neutral-800 text-neutral-300"}`}
          >
            {p.rotulo}
          </button>
        ))}
      </div>

      {isLoading && <p className="px-5 pt-6 text-neutral-400">Carregando...</p>}
      {isError && <p className="px-5 pt-6 text-red-300">Precisa de conexão pra ver a evolução.</p>}
      {semDados && <p className="px-5 pt-6 text-neutral-400">Sem dados ainda. Registre treinos com esse exercício pra ver sua evolução.</p>}

      {data && data.pontos.length > 0 && (
        <div className="pb-12">
          <GraficoEvolucao pontos={data.pontos} chave="cargaMax" titulo="Carga máxima" unidade="kg" />
          <GraficoEvolucao pontos={data.pontos} chave="um_rm" titulo="1RM estimado" unidade="kg" />
          <GraficoEvolucao pontos={data.pontos} chave="volume" titulo="Volume" unidade="kg" />
        </div>
      )}
    </main>
  );
}
