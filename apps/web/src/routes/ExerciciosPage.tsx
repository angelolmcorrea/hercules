import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listarExercicios } from "../features/exercicios/exercicios.api.ts";
import { urlMidia } from "../services/api.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, cardClicavel, input, tituloPagina } from "../lib/ui.ts";

export function ExerciciosPage() {
  const [busca, setBusca] = useState("");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["exercicios", busca],
    queryFn: () => listarExercicios(busca),
  });

  return (
    <main className={tela}>
      <div className="px-5 pt-6">
        <Link to="/mais" className="text-sm text-acento">&larr; Mais</Link>
        <h1 className={`${tituloPagina} mt-2`}>Exercícios</h1>
      </div>

      <div className="px-5 pt-4">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar exercício..."
          className={input}
        />
      </div>

      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}
      {isError && <p className="px-5 pt-4 text-red-300">Erro ao carregar exercícios.</p>}

      <ul className="px-5 pt-4 flex flex-col gap-2">
        {data?.map((ex) => (
          <li key={ex.id}>
            <Link
              to={`/exercicios/${encodeURIComponent(ex.id)}`}
              className={`${cardClicavel} flex items-center gap-4 p-4`}
            >
              {ex.thumbUrl ? (
                <img src={urlMidia(ex.thumbUrl)} alt="" loading="lazy" className="h-24 w-24 shrink-0 rounded-xl bg-white object-contain" />
              ) : (
                <div className="h-24 w-24 shrink-0 rounded-xl bg-neutral-800" />
              )}
              <span className="text-lg font-medium">{ex.nome}</span>
            </Link>
          </li>
        ))}
      </ul>

      {data && data.length === 0 && (
        <p className="px-5 pt-4 text-neutral-400">Nenhum exercício encontrado.</p>
      )}

      <BottomNav />
    </main>
  );
}
