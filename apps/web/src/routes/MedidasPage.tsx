import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { ObjetivoTreino } from "@hercules/shared";
import { buscarPerfil, salvarPerfil } from "../features/perfil/perfil.api.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, card, input, rotulo, btnPrimario, tituloPagina } from "../lib/ui.ts";

const OBJETIVOS: { v: ObjetivoTreino; r: string }[] = [
  { v: "emagrecer", r: "Emagrecer" },
  { v: "ganhar_massa", r: "Ganhar massa" },
  { v: "manter", r: "Manter" },
  { v: "condicionamento", r: "Condicionamento" },
];

export function MedidasPage() {
  const qc = useQueryClient();
  const { data: perfil } = useQuery({ queryKey: ["perfil"], queryFn: buscarPerfil });

  const [peso, setPeso] = useState("");
  const [altura, setAltura] = useState("");
  const [objetivo, setObjetivo] = useState<ObjetivoTreino | "">("");
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (!perfil) return;
    setPeso(perfil.pesoKg?.toString() ?? "");
    setAltura(perfil.alturaCm?.toString() ?? "");
    setObjetivo(perfil.objetivo ?? "");
  }, [perfil]);

  const salvar = useMutation({
    mutationFn: () =>
      salvarPerfil({
        pesoKg: peso === "" ? null : Number(peso),
        alturaCm: altura === "" ? null : Number(altura),
        objetivo: objetivo === "" ? null : objetivo,
      }),
    onSuccess: () => {
      setSalvo(true);
      void qc.invalidateQueries({ queryKey: ["perfil"] });
      setTimeout(() => setSalvo(false), 2000);
    },
  });

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link>
        <h1 className={`${tituloPagina} mt-1`}>Medidas</h1>
      </header>

      <section className="px-5 pt-6">
        <div className={`${card} flex flex-col gap-3 p-5`}>
          <label className="block">
            <span className={rotulo}>Peso (kg)</span>
            <input
              value={peso}
              onChange={(e) => setPeso(e.target.value)}
              inputMode="decimal"
              placeholder="82.5"
              className={`${input} mt-1`}
            />
          </label>
          <label className="block">
            <span className={rotulo}>Altura (cm)</span>
            <input
              value={altura}
              onChange={(e) => setAltura(e.target.value)}
              inputMode="numeric"
              placeholder="178"
              className={`${input} mt-1`}
            />
          </label>
          <label className="block">
            <span className={rotulo}>Objetivo</span>
            <select
              value={objetivo}
              onChange={(e) => setObjetivo(e.target.value as ObjetivoTreino | "")}
              className={`${input} mt-1`}
            >
              <option value="">—</option>
              {OBJETIVOS.map((o) => (
                <option key={o.v} value={o.v}>
                  {o.r}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => salvar.mutate()}
            disabled={salvar.isPending}
            className={btnPrimario}
          >
            {salvar.isPending ? "Salvando..." : salvo ? "Salvo!" : "Salvar"}
          </button>
        </div>
      </section>

      <BottomNav />
    </main>
  );
}
