import { useOnline } from "../lib/use-online.ts";

export function IndicadorOffline() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 bg-amber-950/95 px-4 pb-1 pt-[calc(0.25rem_+_env(safe-area-inset-top))] text-center text-xs text-amber-300 backdrop-blur">
      Sem conexão — suas alterações salvam sozinhas quando voltar
    </div>
  );
}
