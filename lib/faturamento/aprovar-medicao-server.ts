/**
 * Aprovação da medição — núcleo único do "Aprovar" (tela), do link do cliente e da rotina automática.
 * Atômico: só a primeira aprovação muda o status; a conta a receber nasce uma vez só (gerarContaReceberDaMedicao).
 * D2: o vencimento sai da regra do contrato (medição de um contrato) ou do dia do cliente.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { situacaoDaFaturaAprovada } from "@/lib/pedido-cliente/server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { ErroCobrancaMedicao, cobrarMedicaoNaTransacao } from "@/lib/financeiro-server";
import { vencimentoDaMedicao } from "@/lib/faturamento/medicao-contrato-server";

export type Assinatura = { assinadoPor: string; assinadoCpf: string; assinaturaUrl?: string | null; ip?: string | null; userAgent?: string | null };

/** RASCUNHO/AGUARDANDO → AGUARDANDO_APROVACAO (guarda a 1ª data de envio). false = não estava num status que envia */
export async function marcarEnviada(medicaoId: string): Promise<boolean> {
  const m = await prisma.medicao.findUnique({ where: { id: medicaoId }, select: { status: true, dataEnvio: true } });
  if (!m || (m.status !== "RASCUNHO" && m.status !== "AGUARDANDO_APROVACAO")) return false;
  const r = await prisma.medicao.updateMany({
    where: { id: medicaoId, status: { in: ["RASCUNHO", "AGUARDANDO_APROVACAO"] } },
    // SEG-12: o 1º envio fica em dataEnvio; o último, em linkEnviadoEm (o link vale 180 dias a partir dele)
    data: { status: "AGUARDANDO_APROVACAO", dataEnvio: m.dataEnvio ?? new Date(), linkEnviadoEm: new Date() },
  });
  return r.count === 1;
}

/** AGUARDANDO_APROVACAO → AGUARDANDO_PC/PC_RECEBIDO + conta a receber. null = não estava aguardando (outro aprovou antes) */
export async function aprovarMedicao(medicaoId: string, assinatura?: Assinatura) {
  const m = await prisma.medicao.findUnique({
    where: { id: medicaoId },
    select: { id: true, empresaId: true, status: true, contratoId: true, mes: true, ano: true, dataVencimento: true, cliente: { select: { exigePcAntesNf: true, diaFaturamento: true } } },
  });
  if (!m || m.status !== "AGUARDANDO_APROVACAO") return null;
  // Pedido do cliente: "Aguardando PC" só se alguma OS/orçamento da fatura ainda espera o pedido (lib/pedido-cliente)
  const { status: proximo, pcNumero } = await situacaoDaFaturaAprovada(medicaoId);
  const vencimento = await vencimentoDaMedicao(prisma, m);
  // QA-49/QA-50: aprovar e criar a conta a receber numa transação só. Se a conta não nasce (a competência do contrato
  // já cobrada, por exemplo), a aprovação também não acontece e o erro sobe com o motivo: nunca mais aprovada sem conta
  try {
    return await prisma.$transaction(async (tx) => {
      const r = await tx.medicao.updateMany({
        where: { id: medicaoId, status: "AGUARDANDO_APROVACAO" },
        data: {
          status: proximo, dataAprovacao: new Date(), dataVencimento: vencimento,
          ...(pcNumero ? { pcNumero, pcRecebidoEm: new Date() } : {}),
          ...(assinatura ? { assinadoPor: assinatura.assinadoPor, assinadoCpf: assinatura.assinadoCpf, assinaturaUrl: assinatura.assinaturaUrl ?? null,
            aprovadoIp: assinatura.ip ?? null, aprovadoUserAgent: assinatura.userAgent?.slice(0, 300) ?? null } : {}),
        },
      });
      if (r.count !== 1) return null;
      await cobrarMedicaoNaTransacao(tx, medicaoId);
      // QA-38: aprovada, a venda de produto sem OS sai do estoque
      await acertarVendaDaFatura(tx, { empresaId: m.empresaId }, medicaoId);
      return { status: proximo };
    }, { timeout: 20_000 });
  } catch (e) {
    // O índice único da competência (P2002) numa corrida: o mesmo motivo, com a mensagem de sempre
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new ErroCobrancaMedicao("A conta a receber desta fatura não foi criada: a competência do contrato já tem conta. Nada foi aprovado.");
    }
    throw e;
  }
}
