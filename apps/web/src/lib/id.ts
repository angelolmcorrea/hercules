import { ulid } from "ulid";

// id gerado no cliente (offline-first): a rotina/vínculo/exercício já nasce com
// identidade estável antes de sincronizar. ULID ordena por tempo de criação.
export function novoId(): string {
  return ulid();
}
