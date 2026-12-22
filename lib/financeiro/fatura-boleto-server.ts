/**
 * A situação "Boleto gerado" da fatura acompanha o boleto de verdade: ela só vale enquanto existe um boleto em aberto
 * no banco (em qualquer cobrança da fatura) ou o link registrado à mão. Só leitura da cobrança: não fala com o banco.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";

type Db = Prisma.TransactionClient | typeof prisma;

/** A fatura ainda tem boleto? (o do banco em aberto ou o link registrado à mão) */
export async function faturaTemBoletoVivo(db: Db, m: { id: string; boletoUrl: string | null }): Promise<boolean> {
  if (m.boletoUrl) return true;
  return (await db.contaReceber.count({ where: { ...cobrancasDaMedicao(m.id), excluidaEm: null, boletoStatus: "EMITIDO" } })) > 0;
}

/**
 * O boleto desta cobrança deixou de valer (cancelado ou vencido no banco): sem outro boleto vivo, a fatura volta a
 * "NF emitida", o passo que oferece emitir o boleto. Antes ficava em "Boleto gerado", sem caminho para outro.
 */
export async function voltarFaturaSemBoleto(contaId: string, db: Db = prisma) {
  const c = await db.contaReceber.findUnique({ where: { id: contaId }, select: { medicaoId: true, lancamento: { select: { medicaoId: true } } } });
  const medicaoId = c?.medicaoId ?? c?.lancamento?.medicaoId;
  if (!medicaoId) return false;
  const m = await db.medicao.findUnique({ where: { id: medicaoId }, select: { id: true, status: true, boletoUrl: true } });
  if (m?.status !== "BOLETO_GERADO" || (await faturaTemBoletoVivo(db, m))) return false;
  return (await db.medicao.updateMany({ where: { id: m.id, status: "BOLETO_GERADO" }, data: { status: "NF_EMITIDA" } })).count > 0;
}
