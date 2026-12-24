import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { config } from "../config.js";
import { codigoConfere, gerarCodigo, hashCodigo } from "../lib/conta-regras.js";
import { emTransacao } from "./contas.js";
import { pool } from "./pool.js";

export type Finalidade = "cadastro" | "senha" | "exclusao";
export interface CadastroPendente { nome: string; senhaHash: string; termosVersao: string }
export interface CodigoRow { email: string; nome: string | null; senha_hash: string | null; termos_versao: string | null }

const POR_EMAIL = 5, POR_IP = 20, RESERVA_FORA_DO_CADASTRO = 50;

export const novoPedido = (): string => randomBytes(24).toString("base64url");

// Conta e registra na mesma transação, em fila, para pedidos simultâneos não furarem o teto.
// Não olha se a conta existe: a resposta tem de ser igual nos dois casos.
export async function reservarEnvio(finalidade: Finalidade, email: string, ip: string, enviado: boolean): Promise<"ok" | "limite" | "teto"> {
  return emTransacao(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('hercules.envios_email'))`);
    const { rows } = await c.query<{ email: number; ip: number; total: number }>(
      `SELECT count(*) FILTER (WHERE email = $1 AND finalidade = $2)::int AS email,
              count(*) FILTER (WHERE ip = $3)::int AS ip,
              count(*) FILTER (WHERE enviado)::int AS total
         FROM envios_email WHERE criado_em > now() - interval '24 hours'`,
      [email, finalidade, ip],
    );
    const n = rows[0]!;
    if (n.email >= POR_EMAIL || n.ip >= POR_IP) return "limite";
    const teto = finalidade === "cadastro" ? config.emailsPorDia - RESERVA_FORA_DO_CADASTRO : config.emailsPorDia;
    if (n.total >= teto) return "teto";
    await c.query(`INSERT INTO envios_email (finalidade, email, ip, enviado) VALUES ($1, $2, $3, $4)`, [finalidade, email, ip, enviado]);
    return "ok";
  });
}

export async function criarPedido(finalidade: Finalidade, email: string, cadastro?: CadastroPendente): Promise<{ pedido: string; codigo: string }> {
  const pedido = novoPedido();
  const codigo = gerarCodigo();
  await pool!.query(
    `INSERT INTO codigos_email (id, finalidade, email, codigo_hash, expira_em, nome, senha_hash, termos_versao)
     VALUES ($1, $2, $3, $4, now() + interval '15 minutes', $5, $6, $7)`,
    [pedido, finalidade, email, hashCodigo(config.contaSegredo, pedido, codigo), cadastro?.nome ?? null, cadastro?.senhaHash ?? null, cadastro?.termosVersao ?? null],
  );
  return { pedido, codigo };
}

export async function buscarPedido(pedido: string): Promise<{ finalidade: Finalidade; email: string } | null> {
  const { rows } = await pool!.query<{ finalidade: Finalidade; email: string }>(
    `SELECT finalidade, email FROM codigos_email
      WHERE id = $1 AND expira_em > now() AND enviado_em < now() - interval '55 seconds'`, [pedido]);
  return rows[0] ?? null;
}

export async function trocarCodigo(pedido: string): Promise<string | null> {
  const codigo = gerarCodigo();
  const r = await pool!.query(
    `UPDATE codigos_email SET codigo_hash = $2, tentativas = 0, enviado_em = now(), expira_em = now() + interval '15 minutes'
      WHERE id = $1 AND enviado_em < now() - interval '55 seconds'`,
    [pedido, hashCodigo(config.contaSegredo, pedido, codigo)]);
  return r.rowCount === 1 ? codigo : null;
}

// Certo: consome o pedido e executa `fazer` na mesma transação. Errado: grava a tentativa.
// O UPDATE trava a linha, então dois envios simultâneos do mesmo código rendem um só sucesso.
export async function usarCodigo<T>(finalidade: Finalidade, pedido: string, codigo: string, fazer: (c: PoolClient, r: CodigoRow) => Promise<T>): Promise<T | null> {
  return emTransacao(async (c) => {
    const { rows } = await c.query<CodigoRow & { codigo_hash: string }>(
      `UPDATE codigos_email SET tentativas = tentativas + 1
        WHERE id = $1 AND finalidade = $2 AND expira_em > now() AND tentativas < 5
        RETURNING email, nome, senha_hash, termos_versao, codigo_hash`,
      [pedido, finalidade]);
    const r = rows[0];
    if (!r || !codigoConfere(config.contaSegredo, pedido, codigo, r.codigo_hash)) return null;
    await c.query(`DELETE FROM codigos_email WHERE id = $1`, [pedido]);
    return fazer(c, r);
  });
}

export async function limparVencidos(): Promise<void> {
  await pool!.query(`DELETE FROM codigos_email WHERE expira_em < now()`);
  await pool!.query(`DELETE FROM envios_email WHERE criado_em < now() - interval '48 hours'`);
  await pool!.query(`DELETE FROM nonces_usados WHERE expira_em < now()`);
  await pool!.query(`DELETE FROM sessoes_auth WHERE expira_em < now()`);
}
