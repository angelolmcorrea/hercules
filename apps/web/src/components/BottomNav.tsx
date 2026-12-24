import { Link, useLocation } from "react-router-dom";

const ITENS = [
  { para: "/", rotulo: "Treino", icone: IconeHaltere },
  { para: "/treinos", rotulo: "Fichas", icone: IconeFichas },
  { para: "/historico", rotulo: "Histórico", icone: IconeRelogio },
  { para: "/corrida", rotulo: "Corrida", icone: IconeTenis },
  { para: "/mais", rotulo: "Mais", icone: IconeMais },
];

// Explorar mora dentro de Mais.
function atual(caminho: string): string {
  if (caminho.startsWith("/exercicios")) return "/mais";
  return ITENS.find((i) => i.para !== "/" && caminho.startsWith(i.para))?.para ?? "/";
}

export function BottomNav() {
  const aqui = atual(useLocation().pathname);
  return (
    <nav className="fixed inset-x-3 bottom-[calc(1rem_+_env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-around rounded-full bg-neutral-900/95 px-1 py-2 shadow-lg shadow-black/50 backdrop-blur">
      {ITENS.map(({ para, rotulo, icone: Icone }) => (
        <Link
          key={para}
          to={para}
          aria-current={para === aqui ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 rounded-2xl px-3 py-1 transition-colors ${para === aqui ? "text-acento" : "text-neutral-400"}`}
        >
          <Icone />
          <span className="text-[10px] font-semibold">{rotulo}</span>
        </Link>
      ))}
    </nav>
  );
}

function IconeFichas() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 3v3h6V3" /><path d="M9 11h6" /><path d="M9 15h4" /></svg>);
}
function IconeHaltere() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" /></svg>);
}
function IconeRelogio() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
}
function IconeTenis() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 18v-2.4c0-1 .5-1.8 1.4-2.3L8 10.7l2.4 1.9 3.3-1 6 2.4c1.3.5 2.3 1.3 2.3 2.7V18" /><path d="M2 18h20" /><path d="M8 10.7l1.2 2.1M11 9.6l1.2 2.1" /></svg>);
}
function IconeMais() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>);
}
