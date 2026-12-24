// Tipos e DTOs compartilhados entre `api` e `web` — Hércules v1.
// Fonte única dos contratos; evita duplicar interface entre back e front.

// Corrida com GPS (fatia 5): tipos + lógica pura (haversine/pace).
export * from "./corrida.js";

// Montagem de séries da sessão (fatia offline etapa 2): regra pura compartilhada back/front.
export * from "./sessao-montagem.js";

// Evolução (fatia 6): cálculos puros de progressão de carga + contrato da rota.
export * from "./evolucao.js";

// Treinos: agrupam as fichas de uma semana.
export * from "./treinos.js";

// Plano grátis e assinatura: regras puras usadas pelo servidor e pelo app.
export * from "./plano.js";
import type { Plano } from "./plano.js";

// --- Healthcheck (fatia 0) ---
export interface HealthResponse {
  status: "ok";
  service: string;
  db: "up" | "down";
  timestamp: string;
}

// --- Web Push (fatia 0) ---
// Formato devolvido por PushSubscription.toJSON() no browser.
export interface PushSubscriptionDTO {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// --- Catálogo de exercícios (fatia 1) ---
export type OrigemExercicio = "catalogo" | "proprio";

export interface Exercicio {
  id: string;
  nome: string;
  grupoMuscular: string | null;
  descricao: string;
  demoImagens: string[];
  demoVideoUrl: string | null;
  thumbUrl: string | null;
  descansoPadraoSeg: number;
  origem: OrigemExercicio;
  criadoEm: string;
}

// --- Rotinas de treino (fatia 2) ---
export interface Rotina {
  id: string;
  treinoId: string;
  nome: string;
  posicao: number;
  diasSemana: number[]; // índices 0–6 (0=domingo)
  pronta: boolean; // veio com o app; vira própria quando um assinante edita
  bloqueada: boolean; // ficha própria fora do plano: dá para ver e apagar
  criadoEm: string;
  atualizadoEm: string;
}

// Prescrição de uma série da ficha (reps/carga por série).
export interface SerieAlvo {
  numSerie: number;        // 1..N contíguo
  repsAlvo: string | null; // número único (normalizado)
  pesoAlvo: number | null; // kg
}

export interface RotinaExercicio {
  id: string;
  rotinaId: string;
  exercicioId: string;
  posicao: number;
  seriesAlvo: number | null;
  repsAlvo: string | null;
  descansoSeg: number | null;
  pesoAlvo: number | null;
  series: SerieAlvo[]; // prescrição por série (ordenada por numSerie)
  bloqueado: boolean; // fora do plano grátis
  exercicio: Exercicio;
}

export interface RotinaDetalhe extends Rotina {
  exercicios: RotinaExercicio[];
}

export interface RotinaInput {
  id: string; // ULID gerado no cliente
  nome: string;
  treinoId?: string; // sem ele, vai para o treino ativo
  posicao?: number;
  diasSemana?: number[];
}

export interface RotinaExercicioInput {
  id: string; // ULID gerado no cliente
  exercicioId: string;
  seriesAlvo?: number | null;
  repsAlvo?: string | null;
  descansoSeg?: number | null;
  pesoAlvo?: number | null;
  posicao?: number;
  series?: { repsAlvo: string | null; pesoAlvo: number | null }[]; // ordem = num_serie
}

// Criar exercício próprio (origem 'proprio').
export interface ExercicioInput {
  id: string; // ULID gerado no cliente
  nome: string;
  grupoMuscular?: string | null;
  descansoPadraoSeg?: number;
}

// --- Sessão de treino (fatia 3) ---
export type StatusSessao = "em_andamento" | "concluida";

export interface SerieRegistrada {
  id: string;
  numSerie: number;
  repsAlvo: string;
  reps: number | null;
  peso: number | null;
  rpe: number | null;
  aquecimento: boolean;
  concluida: boolean;
}

export interface ExercicioSessao {
  rotinaExercicioId: string | null;
  exercicioId: string;
  descansoSeg: number;
  exercicio: Exercicio;
  series: SerieRegistrada[];
  ultimaVez: number[];
}

export interface SessaoExecucao {
  id: string;
  rotinaId: string | null;
  rotinaNome: string;
  status: StatusSessao;
  iniciadaEm: string;
  concluidaEm?: string | null; // ISO; preenchido só em sessão concluída (histórico)
  exercicios: ExercicioSessao[];
}

export interface IniciarSessaoInput {
  id: string;
  rotinaId: string;
}

// Registrar um treino passado direto no histórico (já concluído).
// `data` (ISO) vira iniciada_em e concluida_em.
export interface CriarSessaoHistoricoInput {
  id: string;
  rotinaId: string;
  data: string;
}

export interface HistoricoSessao {
  sessaoId: string;
  data: string;
  pesos: number[];
}

export interface SessaoConcluida {
  id: string;
  rotinaId: string | null;
  rotinaNome: string;
  concluidaEm: string;
}

// Resumo devolvido ao concluir um treino (alimenta a tela de parabéns).
export interface ResumoTreino {
  duracaoSeg: number;       // do início ao fim do treino
  seriesConcluidas: number; // séries marcadas como feitas
  volumeKg: number;         // Σ peso×reps das séries de trabalho concluídas
}

// --- Perfil (single-user) ---
export type ObjetivoTreino = "emagrecer" | "ganhar_massa" | "manter" | "condicionamento";

export interface Perfil {
  pesoKg: number | null;
  alturaCm: number | null;
  objetivo: ObjetivoTreino | null;
  atualizadoEm: string | null;
}

export interface PerfilInput {
  pesoKg?: number | null;
  alturaCm?: number | null;
  objetivo?: ObjetivoTreino | null;
}

// --- Usuários / auth (multiusuário) ---
export type MetodoConta = "usuario" | "email" | "google";
export interface Usuario {
  id: string;
  usuario: string; // o que aparece na tela: nome, ou o usuário das contas antigas
  email: string | null;
  metodo: MetodoConta;
  admin: boolean;
  criadoEm: string;
}
export interface UsuarioAtual {
  id: string;
  usuario: string;
  email: string | null;
  metodo: MetodoConta;
  admin: boolean;
  boasVindas: boolean; // ainda precisa escolher as fichas iniciais
}
// Resposta de /auth/check.
export interface SessaoAtual extends UsuarioAtual {
  plano: Plano;
  playContaId: string; // identificador aleatório enviado ao Google na compra
}
export interface AssinaturaInput { token: string }
export interface FichaLivreInput { rotinaId: string }

// Contato público e remetente dos códigos: um lugar só para trocar.
export const CONTATO_EMAIL = "herculesapp.fit@gmail.com";
export const TERMOS_VERSAO = "2026-12-24";
export interface AceiteInput { maiorDe18ETermos: boolean; dadosSaudeELocal: boolean }
export interface CadastroInput extends AceiteInput { nome: string; email: string; senha: string }
export interface PedidoCodigo { pedido: string }
export interface ConfirmarCodigoInput { pedido: string; codigo: string }
export interface RedefinirSenhaInput extends ConfirmarCodigoInput { senhaNova: string }
export interface LoginGoogleInput { idToken: string; aceite?: AceiteInput }
export interface ExcluirContaInput { senha?: string; idToken?: string }
export interface BoasVindasInput { dias: 2 | 3 | 4 | null }
export interface LoginInput {
  usuario: string;
  senha: string;
}
export interface CriarUsuarioInput {
  usuario: string;
  senha: string;
  admin?: boolean;
}
export interface TrocarSenhaInput {
  senhaAtual: string;
  senhaNova: string;
}
