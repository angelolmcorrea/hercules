import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/useAuth.ts";
import { escolherFichaLivre } from "../features/plano/plano.api.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { comInternet, listarTreinos } from "../features/treinos/treinos.api.ts";
import { btnPrimario, card, erro as erroCls, telaSimples, tituloPagina } from "../lib/ui.ts";

export function EscolherFichaPage() {
  const nav = useNavigate();
  useEffect(() => window.scrollTo(0, 0), []); // quem chega por um cadeado vem com a tela rolada
  const qc = useQueryClient();
  const { plano } = useAcesso();
  const definirPlano = useAuth((s) => s.definirPlano);
  const { data: treinos } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const [id, setId] = useState<string | null>(null);
  const escolher = useMutation({
    networkMode: "always",
    mutationFn: (rotinaId: string) => comInternet(() => escolherFichaLivre(rotinaId)),
    onSuccess: async (p) => { definirPlano(p); await qc.invalidateQueries(); nav("/treinos", { replace: true }); },
  });
  const comProprias = (treinos ?? []).map((t) => ({ ...t, fichas: t.fichas.filter((f) => !f.pronta) })).filter((t) => t.fichas.length > 0);

  return (
    <main className={`${telaSimples} px-5 pb-12 pt-6`}>
      <Link to="/treinos" className="text-sm text-acento">&larr; Fichas</Link>
      <h1 className={`${tituloPagina} mt-3`}>Escolha sua ficha</h1>
      {!plano.faltaEscolher ? <p className="mt-3 text-neutral-400">Não há nada para escolher agora.</p> : (
        <>
          <p className="mt-2 text-neutral-300">Sua assinatura terminou. No plano grátis, 1 ficha sua continua livre. As outras ficam guardadas com cadeado e voltam se você assinar.</p>
          <p className="mt-2 text-sm text-amber-300">A escolha é fixa: depois não dá para trocar por outra.</p>
          {comProprias.map((t) => (
            <section key={t.id} className="mt-5">
              <h2 className="text-sm font-semibold text-neutral-400">{t.nome}</h2>
              <div role="radiogroup" aria-label={t.nome} className="mt-2 space-y-2">
                {t.fichas.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={id === f.id} onClick={() => setId(f.id)}
                    className={`${card} w-full border p-4 text-left font-semibold ${id === f.id ? "border-acento" : "border-transparent"}`}>{f.nome}</button>
                ))}
              </div>
            </section>
          ))}
          {escolher.error && <p role="alert" className={`${erroCls} mt-4`}>{escolher.error.message}</p>}
          <button type="button" disabled={!id || escolher.isPending} onClick={() => id && escolher.mutate(id)} className={`${btnPrimario} mt-6`}>Ficar com esta ficha</button>
          <Link to="/assinatura" className="mt-3 block py-3 text-center text-sm text-neutral-300 underline">Assinar e manter todas</Link>
        </>
      )}
    </main>
  );
}
