/** Grava a trilha das ações sensíveis (lib/auditoria/trilha). Sempre com a empresa e a pessoa da SESSÃO. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { textoDaTrilha, tipoDoGrupo, tipoDoPreco, type GrupoTrilha } from "@/lib/auditoria/trilha";

export interface EventoTrilha {
  empresaId: string;
  usuarioId: string | null | undefined;
  grupo: GrupoTrilha;
  /** O verbo e o assunto ("Excluiu o produto") */
  acao: string;
  nome?: string | null;
  mudancas?: readonly string[];
}

/**
 * Com `tx`, entra na transação da ação: ou as duas gravam, ou nenhuma. Sem ela, a ação já foi feita: a falha da trilha
 * vai para o log do servidor e não derruba a resposta.
 */
export async function registrarTrilha(e: EventoTrilha, tx?: Prisma.TransactionClient): Promise<void> {
  const data = { empresaId: e.empresaId, usuarioId: e.usuarioId ?? null, tipo: tipoDoGrupo(e.grupo), detalhe: textoDaTrilha(e.acao, e.nome, e.mudancas) };
  if (tx) { await tx.empresaEvento.create({ data }); return; }
  try { await prisma.empresaEvento.create({ data }); }
  catch (erro) { console.error("[trilha] não gravou", data.tipo, data.empresaId, erro); }
}

export interface PrecoMudado { itemId: string; mudancas: readonly string[] }
/** O preço de produtos e serviços: um registro por item, lido na ficha dele. Com `tx`, como em `registrarTrilha`. */
export async function registrarPrecos(
  e: { empresaId: string; usuarioId: string | null | undefined; acao: string; nome?: string | null; itens: readonly PrecoMudado[] }, tx?: Prisma.TransactionClient,
): Promise<void> {
  if (!e.itens.length) return;
  const data = e.itens.map((i) => ({
    empresaId: e.empresaId, usuarioId: e.usuarioId ?? null, tipo: tipoDoPreco(i.itemId), detalhe: textoDaTrilha(e.acao, e.nome, i.mudancas),
  }));
  if (tx) { await tx.empresaEvento.createMany({ data }); return; }
  try { await prisma.empresaEvento.createMany({ data }); }
  catch (erro) { console.error("[trilha] não gravou o preço", e.empresaId, erro); }
}

/** A exportação: o que saiu, quantas linhas e em que formato (o arquivo já traz só o que a pessoa pode ver) */
export function registrarExportacao(
  u: { id?: string | null; empresaId: string }, oQue: string, o: { linhas?: number | null; formato?: string | null; filtro?: string | null } = {},
): Promise<void> {
  const mudancas = [
    o.linhas != null ? `${o.linhas.toLocaleString("pt-BR")} ${o.linhas === 1 ? "registro" : "registros"}` : "",
    o.formato ? `Formato: ${o.formato.toUpperCase()}` : "", o.filtro ? `Filtro: ${o.filtro}` : "",
  ];
  return registrarTrilha({ empresaId: u.empresaId, usuarioId: u.id, grupo: "EXPORTACAO", acao: "Exportou", nome: oQue, mudancas });
}
