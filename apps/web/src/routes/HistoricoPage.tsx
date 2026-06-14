import { useQuery } from "@tanstack/react-query";
import { listarSessoesConcluidas } from "../features/sessao/sessao.api.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, card, tituloPagina } from "../lib/ui.ts";

export function HistoricoPage() {
  const { data, isLoading } = useQuery({ queryKey: ["sessoes"], queryFn: listarSessoesConcluidas });
  return (
    <main className={tela}>
      <header className="px-5 pt-10"><h1 className={tituloPagina}>Histórico</h1></header>
      <section className="px-5 pt-6">
        {isLoading && <p className="text-neutral-400">Carregando...</p>}
        <ul className="flex flex-col gap-2">
          {data?.map((s) => (
            <li key={s.id} className={`${card} flex items-center justify-between p-4`}>
              <span className="font-semibold">{s.rotinaNome || "Treino"}</span>
              <span className="text-sm text-neutral-400">{new Date(s.concluidaEm).toLocaleDateString("pt-BR")}</span>
            </li>
          ))}
        </ul>
        {data && data.length === 0 && <p className="text-neutral-400">Nenhum treino concluído ainda.</p>}
      </section>
      <BottomNav />
    </main>
  );
}
