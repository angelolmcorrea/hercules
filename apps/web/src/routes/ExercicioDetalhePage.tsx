import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { buscarExercicio } from "../features/exercicios/exercicios.api.ts";
import { DemoImagens } from "../components/DemoImagens.tsx";

export function ExercicioDetalhePage() {
  const { id = "" } = useParams();
  const { data: ex, isLoading, isError } = useQuery({
    queryKey: ["exercicio", id],
    queryFn: () => buscarExercicio(id),
  });

  return (
    <main className="min-h-screen bg-slate-900 text-slate-100">
      <div className="p-4">
        <Link to="/exercicios" className="text-sm text-emerald-400">&larr; Voltar</Link>
      </div>
      {isLoading && <p className="px-4 text-slate-400">Carregando...</p>}
      {isError && <p className="px-4 text-red-400">Exercício não encontrado.</p>}
      {ex && (
        <>
          <DemoImagens imagens={ex.demoImagens} alt={`Demonstração: ${ex.nome}`} />
          <div className="p-4">
            <h1 className="mb-2 text-xl font-bold">{ex.nome}</h1>
            <p className="whitespace-pre-line text-sm text-slate-300">{ex.descricao}</p>
          </div>
        </>
      )}
    </main>
  );
}
