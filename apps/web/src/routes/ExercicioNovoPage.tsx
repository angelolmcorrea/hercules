import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, Link } from "react-router-dom";
import { criarExercicioProprio } from "../features/exercicios/exercicios.api.ts";
import { novoId } from "../lib/id.ts";
import { telaSimples, input, rotulo, btnPrimario, tituloSecao } from "../lib/ui.ts";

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
    <main className={telaSimples}>
      <div className="px-5 pt-6">
        <Link to="/exercicios" className="text-sm text-emerald-400">&larr; Exercícios</Link>
      </div>
      <div className="px-5 pt-4">
        <h1 className={`${tituloSecao} mb-4`}>Novo exercício próprio</h1>
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) criar.mutate(); }} className="flex flex-col gap-4">
          <div>
            <label className={`${rotulo} block mb-1`}>Nome</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome" className={input} />
          </div>
          <div>
            <label className={`${rotulo} block mb-1`}>Grupo muscular (opcional)</label>
            <input value={grupo} onChange={(e) => setGrupo(e.target.value)} placeholder="Grupo muscular (opcional)" className={input} />
          </div>
          <div>
            <label className={`${rotulo} block mb-1`}>Descanso padrão (s)</label>
            <input value={descanso} onChange={(e) => setDescanso(e.target.value)} inputMode="numeric" className={input} />
          </div>
          <button type="submit" disabled={!nome.trim() || criar.isPending} className={btnPrimario}>
            {criar.isPending ? "Criando..." : "Criar exercício"}
          </button>
        </form>
      </div>
    </main>
  );
}
