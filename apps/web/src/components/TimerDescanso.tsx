import { useEffect, useRef, useState } from "react";
import { bipe } from "../lib/audio.ts";
import { restanteSeg } from "../lib/timer.ts";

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
  const fimEmRef = useRef(0);
  const dispararamRef = useRef(false);

  useEffect(() => {
    // Instante de fim absoluto: derivar daqui (em vez de decrementar um contador)
    // mantém a contagem correta mesmo se o app for pro segundo plano — no iOS o
    // setInterval é suspenso e um contador congelaria. Ao voltar, recalcula do relógio.
    fimEmRef.current = Date.now() + segundos * 1000;
    dispararamRef.current = false;
    setRestante(segundos);

    function tick(): void {
      const r = restanteSeg(fimEmRef.current, Date.now());
      setRestante(r);
      if (r <= 0 && !dispararamRef.current) {
        dispararamRef.current = true;
        bipe();
        if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(400);
        fimRef.current();
      }
    }

    const iv = setInterval(tick, 500);
    // Ao voltar do segundo plano, recalcula na hora (não espera o próximo tick).
    const aoVisivel = (): void => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", aoVisivel);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", aoVisivel);
    };
  }, [segundos]);

  const mm = Math.floor(restante / 60);
  const ss = (restante % 60).toString().padStart(2, "0");

  return (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-acento px-4 py-3 text-black shadow-lg shadow-black/50">
      <button type="button" onClick={() => onAjustar(-15)} className="rounded-full bg-black/15 px-3 py-1.5 text-sm font-bold">−15s</button>
      <div className="text-center">
        <p className="text-xs text-black/70">Descanso</p>
        <p className="text-2xl font-bold tabular-nums">{mm}:{ss}</p>
      </div>
      <button type="button" onClick={() => onAjustar(15)} className="rounded-full bg-black/15 px-3 py-1.5 text-sm font-bold">+15s</button>
      <button type="button" onClick={onPular} className="rounded-full bg-black/30 px-3 py-1.5 text-sm font-bold">Pular</button>
    </div>
  );
}
