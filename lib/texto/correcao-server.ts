/**
 * A correção de maiúsculas e minúsculas no SERVIDOR respeita a empresa (Configurações › Preferências,
 * `corrigirDigitacao`, ligada de fábrica). Os schemas transformam o texto de forma síncrona (lib/texto/zod.ts), sem
 * saber de empresa; por isso a rota que grava roda a validação dentro de `comCorrecaoDaEmpresa(empresaId, ...)`,
 * e o normalizador lê o valor da requisição atual. Fora dela (scripts, testes): ligada, como sempre foi.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@/lib/prisma";
import { definirLeitorCorrecao } from "@/lib/texto/normalizar";

const correcaoDaRequisicao = new AsyncLocalStorage<boolean>();
definirLeitorCorrecao(() => correcaoDaRequisicao.getStore() ?? true);

/** A empresa corrige a digitação? (sem linha de configuração: ligada, o padrão de fábrica) */
export async function correcaoDigitacaoLigada(empresaId: string): Promise<boolean> {
  // Uma falha na leitura não trava a gravação: vale o padrão de fábrica
  const c = await Promise.resolve()
    .then(() => prisma.configuracao.findUnique({ where: { empresaId }, select: { corrigirDigitacao: true } }))
    .catch(() => null);
  return c?.corrigirDigitacao ?? true;
}

/** Roda `fn` (a validação e a gravação) com a correção da empresa: desligada, nome e endereço só aparam espaços. */
export async function comCorrecaoDaEmpresa<T>(empresaId: string, fn: () => T | Promise<T>): Promise<T> {
  const ligada = await correcaoDigitacaoLigada(empresaId);
  return correcaoDaRequisicao.run(ligada, fn);
}
