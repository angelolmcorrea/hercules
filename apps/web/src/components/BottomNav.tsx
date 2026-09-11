import { NavLink } from "react-router-dom";

const ITENS = [
  { para: "/", rotulo: "Fichas", fim: true, icone: IconeFichas },
  { para: "/exercicios", rotulo: "Explorar", fim: false, icone: IconeGrid },
  { para: "/historico", rotulo: "Histórico", fim: false, icone: IconeRelogio },
  { para: "/corrida", rotulo: "Corrida", fim: false, icone: IconeTenis },
  { para: "/mais", rotulo: "Mais", fim: false, icone: IconeMais },
];

export function BottomNav() {
  return (
    <nav className="fixed inset-x-3 bottom-[calc(1rem_+_env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-around rounded-full bg-neutral-900/95 px-1 py-2 shadow-lg shadow-black/50 backdrop-blur">
      {ITENS.map(({ para, rotulo, fim, icone: Icone }) => (
        <NavLink
          key={para}
          to={para}
          end={fim}
          className={({ isActive }) => `flex flex-col items-center gap-0.5 rounded-2xl px-3 py-1 transition-colors ${isActive ? "text-acento" : "text-neutral-400"}`}
        >
          <Icone />
          <span className="text-[10px] font-semibold">{rotulo}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function IconeFichas() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 3v3h6V3" /><path d="M9 11h6" /><path d="M9 15h4" /></svg>);
}
function IconeGrid() {
  return (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>);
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
