import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { criarRotina, listarRotinas } from "../features/rotinas/rotinas.api.ts";
import { novoId } from "../lib/id.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, cardClicavel, input, tituloPagina } from "../lib/ui.ts";

export function RotinasPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [nome, setNome] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["rotinas"], queryFn: listarRotinas });

  const criar = useMutation({
    mutationFn: () => criarRotina({ id: novoId(), nome: nome.trim(), posicao: data?.length ?? 0 }),
    onSuccess: (r) => {
      setNome("");
      void qc.invalidateQueries({ queryKey: ["rotinas"] });
      nav(`/rotinas/${r.id}`);
    },
  });

  return (
    <main className={tela}>
      <div className="px-5 pt-10">
        <h1 className={tituloPagina}>Minhas rotinas</h1>
      </div>

      <div className="px-5 pt-4">
        <form
          onSubmit={(e) => { e.preventDefault(); if (nome.trim()) criar.mutate(); }}
          className="flex gap-2"
        >
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome da rotina (ex: Treino A — Peito)"
            className={`${input} flex-1`}
          />
          <button
            type="submit"
            disabled={!nome.trim() || criar.isPending}
            className="rounded-full bg-emerald-600 px-5 font-bold text-white hover:bg-emerald-500 disabled:opacity-50 shadow-lg shadow-black/50"
          >
            Criar
          </button>
        </form>
      </div>

      {isLoading && <p className="px-5 pt-4 text-neutral-400">Carregando...</p>}

      <ul className="px-5 pt-4 flex flex-col gap-2">
        {data?.map((r) => (
          <li key={r.id}>
            <Link to={`/rotinas/${r.id}`} className={`${cardClicavel} block px-5 py-4 text-lg font-semibold`}>
              {r.nome}
            </Link>
          </li>
        ))}
      </ul>

      {data && data.length === 0 && (
        <p className="px-5 pt-4 text-neutral-400">Nenhuma rotina ainda — crie a primeira acima.</p>
      )}

      <BottomNav />
    </main>
  );
}
