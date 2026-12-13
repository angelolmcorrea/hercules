import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { buscarExercicio } from "../features/exercicios/exercicios.api.ts";
import { DemoMidia } from "../components/DemoMidia.tsx";
import { telaSimples } from "../lib/ui.ts";

export function ExercicioDetalhePage() {
  const { id = "" } = useParams();
  const { data: ex, isLoading, isError } = useQuery({
    queryKey: ["exercicio", id],
    queryFn: () => buscarExercicio(id),
  });

  return (
    <main className={telaSimples}>
      <div className="px-5 pt-6">
        <Link to="/exercicios" className="text-sm text-acento">&larr; Voltar</Link>
      </div>
      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {isError && <p className="px-5 pt-4 text-red-300">Exercício não encontrado.</p>}
      {ex && (
        <>
          <DemoMidia videoUrl={ex.demoVideoUrl} imagens={ex.demoImagens} alt={`Demonstração: ${ex.nome}`} />
          <h1 className="px-5 pt-4 text-2xl font-bold">{ex.nome}</h1>
          <p className="whitespace-pre-line text-sm text-neutral-300 px-5 pt-2 pb-4">{ex.descricao}</p>
          <div className="px-5 pb-10">
            <Link
              to={`/exercicios/${id}/evolucao`}
              className="inline-block rounded-xl bg-acento px-4 py-2 text-sm font-semibold text-black"
            >
              Ver evolução
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
