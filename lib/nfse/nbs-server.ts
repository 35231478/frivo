/** NBS no servidor: a chave do envio, a tabela oficial e o padrão por item da empresa (regras em lib/nfse/nbs). */
import { prisma } from "@/lib/prisma";
import type { EnvioNbs, NbsPorItem, TabelaNbsTela } from "@/lib/nfse/nbs";
import { CORRELACAO_NBS, TABELA_NBS, VERSAO_CORRELACAO_NBS, VERSAO_NBS } from "@/lib/nfse/tabela-nbs";

/**
 * O envio da NBS na nota. Só NFSE_NBS=1 liga; sem ela, a nota sai igual à de antes, com ou sem NBS nos cadastros.
 * Quando ligar: docs/ibscbs/nbs.md.
 */
export const envioNbsLigado = () => process.env.NFSE_NBS === "1";

const CODIGOS = new Map(TABELA_NBS);
/** O código (9 dígitos) está na tabela oficial? (regra E0316) */
export const nbsNaTabela = (codigo: string) => CODIGOS.has(codigo);
export const descricaoDaNbs = (codigo: string | null | undefined) => (codigo ? CODIGOS.get(codigo) ?? null : null);

/** O padrão de cada item da LC 116 que a empresa confirmou */
export async function nbsPorItem(empresaId: string): Promise<NbsPorItem> {
  const linhas = await prisma.nbsItem.findMany({ where: { empresaId }, select: { codigoLc116: true, codigoNbs: true } });
  return Object.fromEntries(linhas.map((l) => [l.codigoLc116, l.codigoNbs]));
}

/** O que a montagem das notas recebe: null com o envio desligado */
export const envioNbs = (porItem: NbsPorItem): EnvioNbs | null => (envioNbsLigado() ? { porItem, naTabela: nbsNaTabela } : null);

/** A tabela e a correlação para a busca da tela (GET /api/fiscal/nbs) */
export const tabelaNbsTela = (): TabelaNbsTela => ({
  versao: VERSAO_NBS.versao, data: VERSAO_NBS.data, versaoCorrelacao: VERSAO_CORRELACAO_NBS.versao, dataCorrelacao: VERSAO_CORRELACAO_NBS.data,
  tabela: TABELA_NBS.map(([c, d]) => [c, d]),
  correlacao: Object.fromEntries(Object.entries(CORRELACAO_NBS).map(([i, cs]) => [i, [...cs]])),
});
