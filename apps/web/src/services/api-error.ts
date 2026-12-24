// Erro de API com status HTTP. Em arquivo próprio (sem fetch/import.meta) pra
// poder ser importado por código puro/testável (ex: a fila de salvamento).
export class ApiError extends Error {
  constructor(public status: number, message: string, public motivo?: string) {
    super(message);
    this.name = "ApiError";
  }
}
