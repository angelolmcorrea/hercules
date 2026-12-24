import type { Email } from "./mailer.js";

const RODAPE = "\n\nSe não foi você, ignore este e-mail.\n\nHércules, por Corrêa Info";
const validade = "O código vale por 15 minutos. Não passe para ninguém.";

export const emailCadastro = (codigo: string): Email => ({
  assunto: `${codigo} é o seu código do Hércules`,
  texto: `Seu código para criar a conta no Hércules é ${codigo}.\n\n${validade}${RODAPE}`,
});
export const emailSenha = (codigo: string): Email => ({
  assunto: `${codigo} é o código para trocar sua senha`,
  texto: `Seu código para criar uma senha nova no Hércules é ${codigo}.\n\n${validade}${RODAPE}`,
});
export const emailExclusao = (codigo: string): Email => ({
  assunto: `${codigo} é o código para excluir sua conta`,
  texto: `Seu código para EXCLUIR sua conta no Hércules é ${codigo}.\n\nA exclusão apaga fichas, treinos e corridas, e não pode ser desfeita.\n\n${validade}${RODAPE}`,
});
export const emailJaTemConta = (google: boolean): Email => ({
  assunto: "Você já tem conta no Hércules",
  texto: (google
    ? 'Alguém tentou criar uma conta com este e-mail, mas ela já existe e entra com o Google. No app, toque em "Entrar com Google".'
    : 'Alguém tentou criar uma conta com este e-mail, mas ela já existe. No app, entre com e-mail e senha, ou toque em "Esqueci a senha".') + RODAPE,
});
export const emailSemSenha = (): Email => ({
  assunto: "Sua conta do Hércules entra com o Google",
  texto: `Você pediu para trocar a senha, mas sua conta entra com o Google e não tem senha. No app, toque em "Entrar com Google".${RODAPE}`,
});
