import { useEffect, useRef, useState } from "react";
import { bipe } from "../lib/audio.ts";

export function TimerDescanso({
  segundos,
  onFim,
  onPular,
  onAjustar,
}: {
  segundos: number;
  onFim: () => void;
  onPular: () => void;
  onAjustar: (delta: number) => void;
}) {
  const [restante, setRestante] = useState(segundos);
  const fimRef = useRef(onFim);
  fimRef.current = onFim;

  useEffect(() => {
    setRestante(segundos);
    const iv = setInterval(() => {
      setRestante((r) => {
        if (r <= 1) {
          clearInterval(iv);
          bipe();
          if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(400);
          setTimeout(() => fimRef.current(), 0);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [segundos]);

  const mm = Math.floor(restante / 60);
  const ss = (restante % 60).toString().padStart(2, "0");

  return (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-emerald-700 px-4 py-3 text-white shadow-lg shadow-black/50">
      <button type="button" onClick={() => onAjustar(-15)} className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold">−15s</button>
      <div className="text-center">
        <p className="text-xs text-emerald-200">Descanso</p>
        <p className="text-2xl font-bold tabular-nums">{mm}:{ss}</p>
      </div>
      <button type="button" onClick={() => onAjustar(15)} className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold">+15s</button>
      <button type="button" onClick={onPular} className="rounded-full bg-black/30 px-3 py-1.5 text-sm font-bold">Pular</button>
    </div>
  );
}
