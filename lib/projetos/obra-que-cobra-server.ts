/**
 * O orçamento que virou obra é cobrado pela obra (o plano de recebimento e as medições dela), do mesmo jeito que a
 * proposta de contrato é cobrada pelo contrato. Enquanto a obra não tem plano com medições nem conta lançada, o orçamento
 * continua como sempre: dá para faturar por ele. Depois disso:
 *  - o "A faturar" desconta o que a obra já lançou (previsto, em aberto ou recebido): sem isso o mesmo dinheiro contava
 *    no A receber e de novo no A faturar;
 *  - o Faturar do orçamento, o da OS gerada dele e o Faturar o mês recusam, com o número da obra.
 * A conta cancelada ou excluída não vale. A obra inativa ou cancelada com conta viva continua contando: a conta dela segue
 * no Contas a Receber até alguém cancelar.
 *
 * O caminho contrário também: o orçamento aprovado já costuma nascer faturado (Configurações › Orçamentos). O plano de
 * recebimento da obra dele só lança o que ainda falta faturar (recusaPlanoJaFaturado).
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/arredondar";
import { formatarMoeda } from "@/lib/utils";
import { faturamentoDaOrigem } from "@/lib/faturamento-os";

type Db = Prisma.TransactionClient | typeof prisma;

/** A conta da obra que vale. A parcela fica de fora do valor: a conta de origem já traz o total */
const CONTA_DA_OBRA = { status: { not: "CANCELADO" }, excluidaEm: null, lancamentoId: null } satisfies Prisma.ContaReceberWhereInput;

/** O where da obra que já cobra (para as consultas que saem do orçamento: `projetos: { some: OBRA_QUE_COBRA }`) */
export const OBRA_QUE_COBRA = {
  OR: [{ ativo: true, planoRecebimento: { in: ["MEDICAO", "MISTO"] }, situacao: { not: "CANCELADO" } }, { contasReceber: { some: CONTA_DA_OBRA } }],
} satisfies Prisma.ProjetoWhereInput;

export interface ObraQueCobra { id: string; numero: string; cobrado: number }

export const msgCobradoPelaObra = (numero: string) => `Este orçamento é cobrado pela obra ${numero}: fature pelas medições ou pelo plano de recebimento dela.`;

/** Dos orçamentos dados, os que têm obra que já cobra: o número dela e quanto já lançou */
export async function obrasQueCobram(empresaId: string, orcamentoIds: readonly string[], db: Db = prisma): Promise<Map<string, ObraQueCobra>> {
  const r = new Map<string, ObraQueCobra>();
  if (!orcamentoIds.length) return r;
  const obras = await db.projeto.findMany({
    where: { empresaId, orcamentoId: { in: [...new Set(orcamentoIds)] }, ...OBRA_QUE_COBRA },
    orderBy: { criadoEm: "asc" },
    select: { id: true, numero: true, orcamentoId: true, contasReceber: { where: CONTA_DA_OBRA, select: { valor: true } } },
  });
  for (const o of obras) {
    const ja = r.get(o.orcamentoId!);
    const cobrado = round2((ja?.cobrado ?? 0) + o.contasReceber.reduce((s, c) => s + Number(c.valor), 0));
    r.set(o.orcamentoId!, { id: ja?.id ?? o.id, numero: ja?.numero ?? o.numero, cobrado });
  }
  return r;
}

/**
 * Por que o plano da obra não pode ser gravado: o orçamento dela já tem fatura, ou contas de outra obra (a anterior, que
 * foi inativada), e o plano novo passaria do valor da obra.
 * Diminuir ou acertar datas de um plano que já existe continua livre. null = pode.
 */
export async function recusaPlanoJaFaturado(db: Db, p: {
  projetoId: string;
  orcamentoId: string | null;
  /** Valor fechado + aditivos aprovados; null = a obra sem valor (vale o total do orçamento) */
  vigente: number | null;
  antes: number; depois: number; planoMudou: boolean; mede: boolean;
}): Promise<string | null> {
  if (!p.orcamentoId || (!p.planoMudou && p.depois <= p.antes + 0.005)) return null;
  const orc = await db.orcamento.findUnique({ where: { id: p.orcamentoId }, select: { codigo: true, totalGeral: true } });
  if (!orc) return null;
  const { faturado: nasFaturas, faturas, outra } = await faturamentoDaOrigem(db, { orcamentoId: p.orcamentoId }, Number(orc.totalGeral));
  const deOutraObra = await db.contaReceber.findMany({
    where: { ...CONTA_DA_OBRA, projeto: { orcamentoId: p.orcamentoId, id: { not: p.projetoId } } }, orderBy: { numero: "asc" }, select: { valor: true, projeto: { select: { numero: true } } },
  });
  const faturado = round2(nasFaturas + deOutraObra.reduce((s, c) => s + Number(c.valor), 0));
  if (faturado <= 0) return null;
  const falta = round2(Math.max(0, (p.vigente ?? Number(orc.totalGeral)) - faturado));
  // Medição sem nada a faturar: cada medição aprovada viraria uma segunda cobrança
  if (p.depois <= falta + 0.005 && !(p.mede && falta <= 0)) return null;
  const obras = [...new Set(deOutraObra.map((c) => `contas da obra ${c.projeto!.numero}`))];
  const numeros = [...faturas.map((f) => `fatura ${numeroFatura(f.numero)}`), ...(outra ? [`medição ${outra.numero}`] : []), ...obras].join(", ");
  const inicio = `O orçamento ${orc.codigo} já foi faturado em ${formatarMoeda(faturado)} (${numeros}).`;
  return falta > 0 ? `${inicio} O plano da obra pode lançar até ${formatarMoeda(falta)}.` : `${inicio} Cancele ${nasFaturas > 0 ? "a fatura" : "essas contas"} para cobrar pela obra.`;
}
