import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";

export function ExerciciosPage() {
  const [busca, setBusca] = useState("");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["exercicios", busca],
    queryFn: () => listarExercicios(busca),
  });

  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 p-4">
      <h1 className="mb-4 text-2xl font-bold">Exercícios</h1>
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar exercício..."
        className="mb-4 w-full rounded-lg bg-slate-800 px-4 py-3 text-slate-100 placeholder-slate-500"
      />
      {isLoading && <p className="text-slate-400">Carregando...</p>}
      {isError && <p className="text-red-400">Erro ao carregar exercícios.</p>}
      <ul className="flex flex-col gap-2">
        {data?.map((ex) => (
          <li key={ex.id}>
            <Link
              to={`/exercicios/${encodeURIComponent(ex.id)}`}
              className="flex items-center gap-3 rounded-lg bg-slate-800 p-2 active:bg-slate-700"
            >
              {ex.thumbUrl ? (
                <img src={ex.thumbUrl} alt="" className="h-14 w-14 rounded bg-white object-contain" />
              ) : (
                <div className="h-14 w-14 rounded bg-slate-700" />
              )}
              <span className="text-sm">{ex.nome}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data && data.length === 0 && <p className="text-slate-400">Nenhum exercício encontrado.</p>}
    </main>
  );
}
