import { useOnline } from "../lib/use-online.ts";

export function IndicadorOffline() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 bg-amber-950/95 px-4 py-1 text-center text-xs text-amber-300 backdrop-blur">
      Sem conexão — suas alterações salvam sozinhas quando voltar
    </div>
  );
}
