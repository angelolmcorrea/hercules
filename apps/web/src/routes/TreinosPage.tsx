import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ativarTreino, criarTreino, listarTreinos } from "../features/treinos/treinos.api.ts";
import { contarFichas, diasDoTreino } from "../features/treinos/treinos.ts";
import { rotulosDias } from "../lib/proxima-ficha.ts";
import { novoId } from "../lib/id.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { AvisoPlano } from "../components/AvisoPlano.tsx";
import { BottomNav } from "../components/BottomNav.tsx";
import { Seta } from "../components/Seta.tsx";
import { tela, card, erro as erroCls, tituloPagina } from "../lib/ui.ts";

export function TreinosPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { plano } = useAcesso();
  const { data: treinos, isError } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const criar = useMutation({
    networkMode: "always",
    mutationFn: () => criarTreino({ id: novoId() }),
    onSuccess: async (t) => { await qc.invalidateQueries({ queryKey: ["treinos"] }); nav(`/treinos/${t.id}`); },
  });
  const ativar = useMutation({ networkMode: "always", mutationFn: ativarTreino, onSuccess: () => qc.invalidateQueries({ queryKey: ["treinos"] }) });
  const falha = criar.error ?? ativar.error;

  return (
    <main className={tela}>
      <header className="flex items-center justify-between px-5 pt-10">
        <h1 className={tituloPagina}>Fichas</h1>
        <button type="button" onClick={() => criar.mutate()} disabled={criar.isPending} aria-label="Novo treino" className="flex h-11 w-11 items-center justify-center rounded-full bg-acento text-2xl font-bold text-black hover:bg-acento-escuro disabled:opacity-50">+</button>
      </header>
      <p className="px-5 pt-2 text-sm text-neutral-400">Cada treino reúne as fichas de uma semana. O ativo é o que aparece na aba Treino.</p>
      {plano.faltaEscolher && <section className="px-5 pt-5"><AvisoPlano titulo="Escolha sua ficha" texto="Sua assinatura terminou. Escolha qual ficha sua continua livre." para="/escolher-ficha" botao="Escolher" /></section>}
      {falha && <p role="alert" className={`${erroCls} mx-5 mt-4`}>{falha.message}</p>}
      {isError && !treinos && <p role="alert" className={`${erroCls} mx-5 mt-4`}>Não foi possível carregar seus treinos.</p>}

      <ul className="flex flex-col gap-3 px-5 pt-5">
        {treinos?.map((t) => {
          const dias = rotulosDias(diasDoTreino(t.fichas));
          return (
            <li key={t.id} className={`${card} border ${t.ativo ? "border-acento" : "border-transparent"}`}>
              <Link to={`/treinos/${t.id}`} className="flex items-center gap-4 p-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xl font-bold">{t.nome}</p>
                  <p className="mt-1 text-sm text-neutral-400">{contarFichas(t.fichas.length)}{dias && ` · ${dias}`}</p>
                </div>
                {t.ativo && <span className="shrink-0 rounded-full bg-acento px-3 py-1 text-xs font-bold text-black">Ativo</span>}
                <Seta />
              </Link>
              {!t.ativo && (
                <div className="px-5 pb-5">
                  <button type="button" onClick={() => ativar.mutate(t.id)} disabled={ativar.isPending} aria-label={`Ativar ${t.nome}`} className="w-full rounded-full border border-acento py-2.5 text-sm font-bold text-acento disabled:opacity-50">Ativar</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {treinos?.length === 0 && <p className="px-5 pt-2 text-neutral-400">Nenhum treino. Toque no + para criar o primeiro.</p>}
      <BottomNav />
    </main>
  );
}
