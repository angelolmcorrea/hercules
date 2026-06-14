// Som curto de fim de descanso. iOS exige um gesto pra liberar o audio — por isso
// destravarAudio() é chamado quando o usuário inicia o descanso (toque na série).
type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

export function destravarAudio(): void {
  const c = getCtx();
  if (c && c.state === "suspended") void c.resume();
}

export function bipe(): void {
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === "suspended") void c.resume();
    const o = c.createOscillator();
    const g = c.createGain();
    o.connect(g);
    g.connect(c.destination);
    o.frequency.value = 880;
    g.gain.value = 0.12;
    o.start();
    o.stop(c.currentTime + 0.3);
  } catch {
    /* ignore */
  }
}
