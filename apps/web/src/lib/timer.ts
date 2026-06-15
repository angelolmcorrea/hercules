// Segundos restantes até um instante de fim absoluto (wall-clock).
// Deriva sempre de Date.now() em vez de um contador decremental: assim o timer
// reflete o tempo real mesmo depois de o app ficar em segundo plano (no iOS o
// setInterval é suspenso, então um contador "congelaria"). Usado pelo TimerDescanso.
export function restanteSeg(fimEmMs: number, agoraMs: number): number {
  return Math.max(0, Math.ceil((fimEmMs - agoraMs) / 1000));
}
