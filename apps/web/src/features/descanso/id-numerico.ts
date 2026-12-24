// LocalNotifications (iOS/Capacitor) exige id numerico; a fila de descanso usa
// ids gerados por novoId() (ULID, string). Hash simples e deterministico —
// colisao teoricamente possivel mas irrelevante aqui: no maximo 1 descanso
// agendado por vez, e agendar() com o mesmo id novo simplesmente substitui.
export function idParaNumero(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) & 0x7fffffff;
  }
  return h;
}
