/**
 * O Próximo vencimento do contrato, numa regra só para a lista e para o contrato aberto (24/12, como no Conta Azul): a
 * cobrança em aberto que vence primeiro de HOJE em diante, seja a previsão, a conta já liberada ou a parcela de uma fatura
 * parcelada. Sem nenhuma, não há próximo vencimento. A que já venceu não é a próxima: aparece à parte ("1 vencida"), pela
 * mesma regra de vencida do Contas a Receber (condStatusVisualReceber).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { condStatusVisualReceber } from "@/lib/listas/filtros";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import type { VencimentosDoContrato } from "@/lib/contratos/proximo-vencimento";

const ABERTAS = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;
const CONTA = { id: true, status: true, dataVencimento: true, valor: true, valorRecebido: true, contratoId: true, lancamento: { select: { contratoId: true } } } as const;

/** O próximo vencimento e as vencidas de cada contrato (os da página da lista ou só o aberto) */
export async function vencimentosDosContratos(empresaId: string, contratoIds: string[], agora = new Date()): Promise<Map<string, VencimentosDoContrato>> {
  const mapa = new Map<string, VencimentosDoContrato>();
  if (!contratoIds.length) return mapa;
  const doContrato = { OR: [{ contratoId: { in: contratoIds } }, { lancamento: { contratoId: { in: contratoIds } } }] };
  const daqui = { status: { in: [...ABERTAS] }, dataVencimento: { gte: hojeDiaCivil(agora) }, excluidaEm: null };
  const ordem = [{ dataVencimento: "asc" as const }, { id: "asc" as const }];
  const [proximas, parcelas, vencidas] = await Promise.all([
    // Uma só por contrato no banco: o contrato longo tem dezenas de previsões
    prisma.contrato.findMany({ where: { empresaId, id: { in: contratoIds } }, select: { id: true, contasReceber: { where: daqui, orderBy: ordem, take: 1, select: CONTA } } }),
    prisma.contaReceber.findMany({ where: { empresaId, ...daqui, lancamento: { contratoId: { in: contratoIds } } }, orderBy: ordem, select: CONTA }),
    prisma.contaReceber.findMany({ where: { AND: [{ empresaId, excluidaEm: null }, doContrato, condStatusVisualReceber("VENCIDO", agora) as Prisma.ContaReceberWhereInput] }, orderBy: ordem, select: CONTA }),
  ]);
  const de = (c: (typeof parcelas)[number]) => c.contratoId ?? c.lancamento?.contratoId ?? "";
  for (const c of proximas) {
    const conta = [...c.contasReceber, ...parcelas.filter((p) => de(p) === c.id)]
      .sort((a, b) => a.dataVencimento!.getTime() - b.dataVencimento!.getTime() || a.id.localeCompare(b.id))[0];
    const atrasadas = vencidas.filter((v) => de(v) === c.id);
    mapa.set(c.id, {
      proximo: conta ? { id: conta.id, data: chaveDiaCivil(conta.dataVencimento!), valor: saldoDaConta(conta) } : null,
      vencidas: atrasadas.length ? { quantidade: atrasadas.length, desde: atrasadas[0].dataVencimento ? chaveDiaCivil(atrasadas[0].dataVencimento) : null, valor: Math.round(atrasadas.reduce((s, v) => s + saldoDaConta(v), 0) * 100) / 100 } : null,
    });
  }
  return mapa;
}
