import { useNotificacao } from "../features/descanso/useNotificacao.ts";

// Banner fixo quando o iOS negou a permissão de notificação local. Sem ela, os
// avisos de fim de descanso continuam sendo agendados normalmente (sem erro
// nenhum) mas nunca chegam — esse banner é o único sinal que o usuário tem disso,
// já que não há plugin instalado pra abrir os Ajustes do iOS direto daqui.
// top-20 (em vez de top-3, como o BannerAtualizacao) evita sobrepor esse outro
// banner no caso raro de ambos ficarem visíveis ao mesmo tempo.
export function BannerNotificacao() {
  const negada = useNotificacao((s) => s.negada);
  if (!negada) return null;
  return (
    <div className="fixed inset-x-3 top-[calc(5rem_+_env(safe-area-inset-top))] z-[70] mx-auto max-w-md rounded-2xl bg-amber-950/95 px-4 py-3 text-amber-300 shadow-lg shadow-black/40 backdrop-blur">
      <p className="text-sm font-semibold">Notificações desativadas</p>
      <p className="mt-1 text-xs text-amber-300/80">Os avisos de fim de descanso não vão aparecer. Ative em Ajustes do iOS → Hércules → Notificações.</p>
    </div>
  );
}
