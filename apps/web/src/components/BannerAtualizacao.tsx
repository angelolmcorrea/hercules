import { useAtualizacao } from "../features/pwa/useAtualizacao.ts";

// Banner fixo no topo quando há uma versão nova do app esperando. Tocar "Atualizar"
// ativa o SW novo e recarrega a tela (estado salvo: sessão local + fila offline).
export function BannerAtualizacao() {
  const precisa = useAtualizacao((s) => s.precisa);
  const aplicar = useAtualizacao((s) => s.aplicar);
  if (!precisa) return null;
  return (
    <div className="fixed inset-x-3 top-[calc(0.75rem_+_env(safe-area-inset-top))] z-[70] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-acento px-4 py-3 text-black shadow-lg shadow-black/40">
      <span className="text-sm font-semibold">Nova versão disponível</span>
      <button type="button" onClick={aplicar} className="shrink-0 rounded-full bg-black px-4 py-1.5 text-sm font-bold text-acento">Atualizar</button>
    </div>
  );
}
