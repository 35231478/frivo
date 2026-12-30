import { randomInt } from "node:crypto";
import { problemaSenha } from "../lib/acesso/senha";

/** A variável com a senha dos usuários de exemplo do seed. Em branco, a senha é sorteada. */
export const VARIAVEL_SENHA_SEED = "SEED_SENHA_ADMIN";

/** Letras e números sem os que se confundem (0/O, 1/l/I) */
const LETRAS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const NUMEROS = "23456789";
const TAMANHO = 16;

/**
 * A senha dos usuários de exemplo: a da variável de ambiente ou uma sorteada na hora. Nenhuma senha fica escrita no
 * repositório. A variável fraca é recusada com a mesma regra das senhas novas do sistema.
 */
export function senhaDoSeed(env: Record<string, string | undefined> = process.env): { senha: string; sorteada: boolean } {
  const definida = env[VARIAVEL_SENHA_SEED]?.trim();
  if (definida) {
    const problema = problemaSenha(definida);
    if (problema) throw new Error(`${VARIAVEL_SENHA_SEED}: ${problema}`);
    return { senha: definida, sorteada: false };
  }
  const alfabeto = LETRAS + NUMEROS;
  const s = Array.from({ length: TAMANHO - 2 }, () => alfabeto[randomInt(alfabeto.length)]);
  // Pelo menos uma letra e um número, em posição sorteada
  s.splice(randomInt(s.length + 1), 0, LETRAS[randomInt(LETRAS.length)]);
  s.splice(randomInt(s.length + 1), 0, NUMEROS[randomInt(NUMEROS.length)]);
  return { senha: s.join(""), sorteada: true };
}

/** A linha do login no fim do seed. A senha só aparece quando foi sorteada agora: usuário que já existia mantém a dele. */
export function linhaDoLogin(email: string, p: { criado: boolean; senha: string; sorteada: boolean }): string {
  if (!p.criado) return `Login: ${email} (o usuário já existia: a senha não mudou)`;
  return p.sorteada
    ? `Login: ${email} / ${p.senha} (senha sorteada agora: guardar, pois não aparece de novo)`
    : `Login: ${email} (senha da variável ${VARIAVEL_SENHA_SEED})`;
}
