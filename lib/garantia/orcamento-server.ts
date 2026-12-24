/**
 * D-35 (aprovada pelo Edione em 23/12): a OS de garantia não cobra, mas o orçamento aprovado que ela atende continua em
 * "A faturar". Ao marcar a garantia, quem marca escolhe: cobrar o orçamento (ele fica onde está) ou cancelá-lo.
 * O que está para faturar é o mesmo do Painel financeiro (lib/financeiro/a-faturar). Sempre na empresa da sessão.
 */
import { itensAFaturar } from "@/lib/financeiro/a-faturar";
import { impactoOrcamento } from "@/lib/inativacao-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import type { QuemVe } from "@/lib/escopo/proprios";
import { veOrcamentos } from "@/lib/os/valores-visiveis";
import { pode } from "@/lib/permissoes";

export const ESCOLHAS_ORCAMENTO = ["COBRAR", "CANCELAR"] as const;
export type EscolhaOrcamento = (typeof ESCOLHAS_ORCAMENTO)[number];

export interface OrcamentoDaGarantia {
  id: string;
  codigo: string;
  /** O saldo a faturar; null para quem não vê este orçamento */
  valor: number | null;
}

export interface OrcamentoAEscolher extends OrcamentoDaGarantia {
  /** Por que não dá para cancelar por aqui (null = dá) */
  motivoNaoCancelar: string | null;
  /** O que o cancelamento leva junto (a previsão antiga, o link do cliente, pedidos de compra) */
  avisos: string[];
}

export const MSG_SEM_CANCELAR_ORCAMENTO = "Seu perfil não cancela orçamentos.";

/** Os orçamentos aprovados desta OS (os que ela atende) com valor ainda a faturar */
export async function orcamentosACobrarDaOs(empresaId: string, osId: string, u: QuemVe): Promise<OrcamentoDaGarantia[]> {
  const itens = await itensAFaturar(empresaId, new Date(), { osId });
  const ve = veOrcamentos(u);
  return Promise.all(itens.map(async (i) => ({
    id: i.orcamentoId, codigo: i.codigo, valor: ve && !(await escopoBarra("orcamento", i.orcamentoId)) ? i.valor : null,
  })));
}

/** Os mesmos, com o que impede ou acompanha o cancelamento. A OS que vira garantia não segura o orçamento dela */
export async function orcamentosAEscolher(empresaId: string, osId: string, u: QuemVe): Promise<OrcamentoAEscolher[]> {
  const cancela = pode(u.permissoes ?? null, "orcamentos", "excluir", u.role ?? undefined);
  return Promise.all((await orcamentosACobrarDaOs(empresaId, osId, u)).map(async (o) => {
    if (!cancela || o.valor === null) return { ...o, motivoNaoCancelar: MSG_SEM_CANCELAR_ORCAMENTO, avisos: [] };
    const impacto = await impactoOrcamento(o.id, empresaId, { ignorarOsId: osId });
    return { ...o, motivoNaoCancelar: impacto?.bloqueio ?? null, avisos: impacto?.avisos ?? [] };
  }));
}
