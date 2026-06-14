import { NavLink } from "react-router-dom";

const ITENS = [
  { para: "/", rotulo: "Início", fim: true, icone: IconeCasa },
  { para: "/exercicios", rotulo: "Exercícios", fim: false, icone: IconeHalter },
  { para: "/rotinas", rotulo: "Rotinas", fim: false, icone: IconeLista },
  { para: "/perfil", rotulo: "Perfil", fim: false, icone: IconePessoa },
];

export function BottomNav() {
  return (
    <nav className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md items-center justify-between rounded-full bg-neutral-900/95 px-4 py-3 shadow-lg shadow-black/50 backdrop-blur">
      {ITENS.map(({ para, rotulo, fim, icone: Icone }) => (
        <NavLink
          key={para}
          to={para}
          end={fim}
          className={({ isActive }) =>
            `flex items-center gap-2 rounded-full px-4 py-2 transition-colors ${isActive ? "bg-neutral-800 text-neutral-100" : "text-neutral-400"}`
          }
        >
          {({ isActive }) => (
            <>
              <Icone />
              {isActive && <span className="text-sm font-semibold">{rotulo}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function IconeCasa() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" />
    </svg>
  );
}
function IconeHalter() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6.5 6.5 11 11" /><path d="m21 21-1-1" /><path d="m3 3 1 1" /><path d="m18 22 4-4" /><path d="m2 6 4-4" /><path d="m3 10 7-7" /><path d="m14 21 7-7" />
    </svg>
  );
}
function IconeLista() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 6h13" /><path d="M8 12h13" /><path d="M8 18h13" /><path d="M3 6h.01" /><path d="M3 12h.01" /><path d="M3 18h.01" />
    </svg>
  );
}
function IconePessoa() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </svg>
  );
}
