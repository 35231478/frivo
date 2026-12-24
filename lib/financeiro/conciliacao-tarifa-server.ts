/**
 * A tarifa lançada pela conciliação num recebimento que já existia: o boleto foi baixado pelo valor cheio (o aviso do
 * banco) e o crédito do extrato veio líquido. Conciliar põe a tarifa no recebimento; desfazer a conciliação a tira, e o
 * recebimento volta a ser o que era. O que diz que a tarifa veio daqui é o evento no histórico da conta, com o mesmo
 * texto: a tarifa que a pessoa informou na baixa nunca é tocada.
 */
import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient | typeof prisma;
interface Recebimento { id: string; contaReceberId: string; valor: unknown; data: Date }

const detalheDaTarifa = (r: Recebimento, tarifa: number) =>
  `Tarifa de ${formatarMoeda(tarifa)} no recebimento de ${formatarMoeda(Number(r.valor))} em ${formatarData(r.data)}, pela conciliação bancária`;

/** Os encargos contam no mês do recebimento: em mês fechado, a gravação recusa como em qualquer outra tela */
async function gravar(tx: Tx, p: { empresaId: string; usuarioId: string | null; recebimento: Recebimento; tarifa: number; tipo: "TARIFA_LANCADA" | "TARIFA_RETIRADA"; detalhe: string }) {
  const contaReceberId = p.recebimento.contaReceberId;
  await comMesAberto(tx as Prisma.TransactionClient, p.empresaId, { receber: { id: contaReceberId } }, async () => {
    await tx.contaReceberRecebimento.update({ where: { id: p.recebimento.id, empresaId: p.empresaId }, data: { tarifa: p.tarifa } });
    await tx.contaReceberEvento.create({ data: { empresaId: p.empresaId, contaReceberId, usuarioId: p.usuarioId, tipo: p.tipo, detalhe: p.detalhe } });
  });
}

export const lancarTarifa = (tx: Tx, p: { empresaId: string; usuarioId: string | null; recebimento: Recebimento; tarifa: number }) =>
  gravar(tx, { ...p, tipo: "TARIFA_LANCADA", detalhe: detalheDaTarifa(p.recebimento, p.tarifa) });

/** As tarifas que a conciliação desta linha do banco lançou (as ligações que valem agora) */
export async function tarifasDaLinha(tx: Tx, empresaId: string, itemId: string) {
  const ligacoes = await tx.conciliacao.findMany({
    where: { extratoItemId: itemId, empresaId, desfeitaEm: null, criou: null, recebimento: { estornadoEm: null, tarifa: { gt: 0 } } },
    select: { recebimento: { select: { id: true, contaReceberId: true, valor: true, data: true, tarifa: true } } },
  });
  const daqui: (Recebimento & { tarifa: number; detalhe: string })[] = [];
  for (const { recebimento: r } of ligacoes) {
    if (!r) continue;
    const tarifa = Number(r.tarifa), detalhe = detalheDaTarifa(r, tarifa);
    const evento = await tx.contaReceberEvento.findFirst({ where: { empresaId, contaReceberId: r.contaReceberId, tipo: "TARIFA_LANCADA", detalhe }, select: { id: true } });
    if (evento) daqui.push({ ...r, tarifa, detalhe });
  }
  return daqui;
}

/** Antes de desfazer a conciliação da linha: tira as tarifas que ela lançou */
export async function retirarTarifas(tx: Tx, empresaId: string, itemId: string, usuarioId: string | null) {
  for (const r of await tarifasDaLinha(tx, empresaId, itemId)) await gravar(tx, { empresaId, usuarioId, recebimento: r, tarifa: 0, tipo: "TARIFA_RETIRADA", detalhe: r.detalhe });
}
