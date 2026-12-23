/**
 * REENVIO COM INTERNET RUIM — o chamado foi criado, a resposta se perdeu no caminho e o cliente toca de novo em Enviar.
 * O mesmo pedido (mesma pessoa, mesmo conteúdo) em poucos minutos devolve o que já existe, em vez de criar outro. Sem
 * coluna nova: a comparação é pelo conteúdo, e a trava por chave cobre o segundo toque com o primeiro ainda gravando.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const JANELA_REENVIO_MS = 10 * 60_000;
type Db = Prisma.TransactionClient | typeof prisma;
export interface ArquivoDoEnvio { nome: string; tamanho: number }

/** Quando começou a janela em que o mesmo conteúdo conta como reenvio */
export const inicioDaJanela = (agora = Date.now()) => new Date(agora - JANELA_REENVIO_MS);

/** Dois envios iguais ao mesmo tempo: um espera o outro terminar (a trava solta no fim da transação) */
export const travarReenvio = (tx: Prisma.TransactionClient, chave: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reenvio:${chave}`}))`;

/** Todo arquivo do reenvio já está no que foi gravado (com arquivo a mais, é outro pedido) */
export const arquivosJaGravados = (novos: readonly ArquivoDoEnvio[], gravados: readonly ArquivoDoEnvio[]) =>
  novos.every((n) => gravados.some((g) => g.nome === n.nome && g.tamanho === n.tamanho));

/** O chamado igual a este, aberto há poucos minutos pela mesma pessoa. null: é um chamado novo */
export async function chamadoReenviado(db: Db, onde: Prisma.OrdemServicoWhereInput & { empresaId: string }, fotos: readonly ArquivoDoEnvio[]) {
  const iguais = await db.ordemServico.findMany({
    where: { ...onde, origem: "PORTAL_CLIENTE", status: { not: "CANCELADA" }, criadoEm: { gte: inicioDaJanela() } },
    orderBy: { criadoEm: "desc" }, take: 3,
    select: { id: true, chamadoNumero: true, anexos: { select: { nome: true, tamanho: true } } },
  });
  const c = iguais.find((o) => arquivosJaGravados(fotos, o.anexos));
  return c ? { id: c.id, chamadoNumero: c.chamadoNumero } : null;
}

/** Sai da transação do chamado novo quando o outro envio acabou de gravar o mesmo (o que foi enviado é descartado) */
export class ChamadoRepetido extends Error {
  constructor(readonly chamado: { id: string; chamadoNumero: string | null }) { super("Chamado já aberto."); }
}
