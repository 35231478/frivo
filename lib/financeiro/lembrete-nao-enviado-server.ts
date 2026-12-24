/**
 * Os lembretes automáticos que não saíram, para o histórico da conta e o de cobranças do cliente: a régua já guardava o
 * motivo (cliente sem e-mail, número recusado pelo WhatsApp, banco sem resposta), mas nenhuma tela mostrava. O que saiu
 * é o evento "Cobrança enviada".
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { detalheDoNaoEnviado, type CanalRegua } from "@/lib/financeiro/regua-cobranca";

export const TIPO_NAO_ENVIADO = "LEMBRETE_NAO_ENVIADO";

export interface LembreteNaoEnviado { id: string; em: Date; contaId: string; numero: string; detalhe: string }

export async function lembretesNaoEnviados(empresaId: string, conta: Prisma.ContaReceberWhereInput, limite = 100, db: Pick<typeof prisma, "cobrancaLembrete"> = prisma): Promise<LembreteNaoEnviado[]> {
  const linhas = await db.cobrancaLembrete.findMany({
    where: { empresaId, status: { in: ["ERRO", "SEM_DESTINATARIO"] }, contaReceber: { ...conta, empresaId } },
    // A tentativa do dia seguinte grava na mesma linha: vale a última
    orderBy: [{ atualizadoEm: "desc" }, { id: "desc" }], take: limite,
    select: { id: true, canal: true, etapa: true, erro: true, atualizadoEm: true, contaReceberId: true, contaReceber: { select: { numero: true } } },
  });
  return linhas.map((l) => ({
    id: l.id, em: l.atualizadoEm, contaId: l.contaReceberId, numero: l.contaReceber.numero,
    detalhe: detalheDoNaoEnviado(l.etapa, l.canal as CanalRegua, l.erro),
  }));
}
