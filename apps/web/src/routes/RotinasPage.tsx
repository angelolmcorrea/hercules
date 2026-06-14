import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { criarRotina, listarRotinas } from "../features/rotinas/rotinas.api.ts";
import { novoId } from "../lib/id.ts";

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
    <main className="min-h-screen bg-slate-900 text-slate-100 p-4">
      <h1 className="mb-4 text-2xl font-bold">Minhas rotinas</h1>
      <form
        onSubmit={(e) => { e.preventDefault(); if (nome.trim()) criar.mutate(); }}
        className="mb-6 flex gap-2"
      >
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Nome da rotina (ex: Treino A — Peito)"
          className="flex-1 rounded-lg bg-slate-800 px-4 py-3 text-slate-100 placeholder-slate-500"
        />
        <button type="submit" disabled={!nome.trim() || criar.isPending} className="rounded-lg bg-emerald-600 px-4 py-3 font-semibold">
          Criar
        </button>
      </form>
      {isLoading && <p className="text-slate-400">Carregando...</p>}
      <ul className="flex flex-col gap-2">
        {data?.map((r) => (
          <li key={r.id}>
            <Link to={`/rotinas/${r.id}`} className="block rounded-lg bg-slate-800 p-4 active:bg-slate-700">
              {r.nome}
            </Link>
          </li>
        ))}
      </ul>
      {data && data.length === 0 && <p className="text-slate-400">Nenhuma rotina ainda — crie a primeira acima.</p>}
    </main>
  );
}
