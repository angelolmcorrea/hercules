import { useEffect, useState } from "react";
import { input } from "../../lib/ui.ts";
import { reenviarCodigo } from "./auth.api.ts";

export function CampoCodigo({ pedido, valor, aoMudar }: { pedido: string; valor: string; aoMudar: (v: string) => void }) {
  const [liberaEm, setLiberaEm] = useState(() => Date.now() + 60_000);
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  const falta = Math.max(0, Math.ceil((liberaEm - agora) / 1000));
  return (
    <div>
      <input value={valor} onChange={(e) => aoMudar(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code"
        placeholder="000000" aria-label="Código de 6 números" className={`${input} text-center font-display text-3xl tracking-[0.4em]`} />
      <button type="button" disabled={falta > 0} className="mt-3 w-full py-2 text-sm text-neutral-300 underline disabled:no-underline disabled:opacity-60"
        onClick={() => { setLiberaEm(Date.now() + 60_000); void reenviarCodigo(pedido).catch(() => {}); }}>
        {falta > 0 ? `Reenviar código em ${falta}s` : "Reenviar código"}
      </button>
    </div>
  );
}
