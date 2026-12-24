import { useState } from "react";
import { abrirConfiguracaoAlarmeExato } from "../features/descanso/notificacoes-nativas.ts";
import { useNotificacao } from "../features/descanso/useNotificacao.ts";
import { ehAndroid } from "../lib/plataforma.ts";

const CHAVE_DISPENSADO = "hercules.alarme-exato.dispensado";

function lerDispensado(): boolean {
  try { return localStorage.getItem(CHAVE_DISPENSADO) === "1"; } catch { return false; }
}

const caixa = "fixed inset-x-3 top-[calc(5rem_+_env(safe-area-inset-top))] z-[70] mx-auto max-w-md rounded-2xl bg-amber-950/95 px-4 py-3 text-amber-300 shadow-lg shadow-black/40 backdrop-blur";

// top-20 evita sobrepor o BannerAtualizacao, que fica em top-3.
export function BannerNotificacao() {
  const negada = useNotificacao((s) => s.negada);
  const aproximado = useNotificacao((s) => s.alarmeAproximado);
  const [dispensado, setDispensado] = useState(lerDispensado);

  if (negada) {
    const onde = ehAndroid()
      ? "Configurações → Apps → Hércules → Notificações"
      : "Ajustes do iOS → Hércules → Notificações";
    return (
      <div className={caixa}>
        <p className="text-sm font-semibold">Notificações desativadas</p>
        <p className="mt-1 text-xs text-amber-300/80">Os avisos de fim de descanso não vão aparecer. Ative em {onde}.</p>
      </div>
    );
  }

  if (!aproximado || dispensado) return null;

  function dispensar() {
    try { localStorage.setItem(CHAVE_DISPENSADO, "1"); } catch { /* ignora */ }
    setDispensado(true);
  }

  return (
    <div className={caixa}>
      <p className="text-sm font-semibold">O aviso de descanso pode atrasar</p>
      <p className="mt-1 text-xs text-amber-300/80">Permita "Alarmes e lembretes" para ele tocar na hora certa com a tela bloqueada.</p>
      <div className="mt-2 flex gap-4 text-sm font-semibold">
        <button type="button" onClick={() => void abrirConfiguracaoAlarmeExato().catch(() => {})}>Permitir</button>
        <button type="button" onClick={dispensar} className="text-amber-300/70">Agora não</button>
      </div>
    </div>
  );
}
