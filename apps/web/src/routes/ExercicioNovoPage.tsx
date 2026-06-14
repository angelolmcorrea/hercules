import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, Link } from "react-router-dom";
import { criarExercicioProprio } from "../features/exercicios/exercicios.api.ts";
import { novoId } from "../lib/id.ts";

export function ExercicioNovoPage() {
  const nav = useNavigate();
  const [nome, setNome] = useState("");
  const [grupo, setGrupo] = useState("");
  const [descanso, setDescanso] = useState("90");

  const criar = useMutation({
    mutationFn: () => criarExercicioProprio({
      id: novoId(),
      nome: nome.trim(),
      grupoMuscular: grupo.trim() || null,
      descansoPadraoSeg: Number(descanso) || 90,
    }),
    onSuccess: () => nav("/exercicios"),
  });

  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 p-4">
      <Link to="/exercicios" className="text-sm text-emerald-400">&larr; Exercícios</Link>
      <h1 className="my-4 text-2xl font-bold">Novo exercício próprio</h1>
      <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) criar.mutate(); }} className="flex flex-col gap-3">
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome" className="rounded-lg bg-slate-800 px-4 py-3" />
        <input value={grupo} onChange={(e) => setGrupo(e.target.value)} placeholder="Grupo muscular (opcional)" className="rounded-lg bg-slate-800 px-4 py-3" />
        <label className="text-sm text-slate-400">Descanso padrão (s)
          <input value={descanso} onChange={(e) => setDescanso(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg bg-slate-800 px-4 py-3 text-slate-100" />
        </label>
        <button type="submit" disabled={!nome.trim() || criar.isPending} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold">
          {criar.isPending ? "Criando..." : "Criar exercício"}
        </button>
      </form>
    </main>
  );
}
