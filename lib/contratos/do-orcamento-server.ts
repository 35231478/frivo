/**
 * OR-07: o orçamento comum aprovado vira contrato, já preenchido. "Gerar contrato" no orçamento abre o contrato novo
 * (/contratos/novo?orcamentoId=…) com o cliente, o local, a descrição e o valor dele; a pessoa confere e salva. O
 * contrato salvo guarda o orçamento de origem (contratos.origem_orcamento_id, único: um orçamento, um contrato).
 * A proposta de contrato (tipo PROPOSTA_CONTRATO) segue com a conversão dela (/api/orcamentos/[id]/gerar-contrato).
 */
import { prisma } from "@/lib/prisma";
import type { ItemContrato } from "@/lib/contratos/itens";
import { descricaoDoOrcamento, itensDoOrcamentoNoContrato } from "@/lib/contratos/itens-do-orcamento";
import { noEscopo } from "@/lib/escopo/proprios-server";
import type { QuemVe } from "@/lib/escopo/proprios";
import { orcamentoJaFaturado } from "@/lib/faturamento-os";
import { obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";

export const MSG_ORCAMENTO_NAO_ENCONTRADO = "Orçamento não encontrado. Atualize a página.";
export const MSG_ORCAMENTO_NAO_APROVADO = "Só orçamento aprovado gera contrato.";
export const MSG_ORCAMENTO_OUTRO_CLIENTE = "O orçamento é de outro cliente.";
export const msgOrcamentoJaTemContrato = (numero: string) => `Este orçamento já gerou o contrato ${numero}.`;

export class ErroOrcamentoDoContrato extends Error {
  constructor(public campo: string | null, mensagem: string, public status = 400) { super(mensagem); }
}

/** O contrato novo preenchido com o orçamento (o que o formulário recebe) */
export interface ContratoDoOrcamento {
  orcamentoId: string;
  codigo: string;
  clienteId: string;
  unidadeIds: string[];
  descricaoServicos: string;
  valorMensal: number | null;
  /** Os itens e o desconto (R$) do orçamento; vazios quando ele já foi faturado */
  itens: ItemContrato[];
  desconto: number | null;
  vendedorId: string | null;
  /** O orçamento já foi faturado (direto, na aprovação ou pela OS) ou é cobrado pela obra dele: o valor dele não vira mensalidade */
  jaFaturado: boolean;
}

const LINHA = { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true } as const;

type Quem = QuemVe & { empresaId?: string | null };

/**
 * O orçamento pode gerar contrato? Da empresa e no escopo da pessoa ("Ver só os próprios"), comum, aprovado e ainda
 * sem contrato. Com `clienteId`, também do mesmo cliente. Recusa com ErroOrcamentoDoContrato.
 */
export async function orcamentoParaContrato(empresaId: string, orcamentoId: string, u: Quem | null, clienteId?: string): Promise<ContratoDoOrcamento> {
  const orc = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: {
      id: true, codigo: true, nome: true, descricao: true, tipo: true, status: true, clienteId: true, unidadeId: true, totalGeral: true, vendedorId: true,
      contratoGerado: { select: { numero: true } },
      servicos: { orderBy: { ordem: "asc" }, select: { servicoId: true, ...LINHA } },
      produtos: { orderBy: { ordem: "asc" }, select: LINHA },
      despesas: { orderBy: { ordem: "asc" }, select: LINHA },
    },
  });
  if (!orc || (u && !(await noEscopo({ ...u, empresaId }, "orcamento", orcamentoId)))) {
    throw new ErroOrcamentoDoContrato(null, MSG_ORCAMENTO_NAO_ENCONTRADO, 404);
  }
  if (orc.tipo !== "COMUM" || orc.status !== "APROVADO") throw new ErroOrcamentoDoContrato(null, MSG_ORCAMENTO_NAO_APROVADO, 409);
  if (orc.contratoGerado) throw new ErroOrcamentoDoContrato(null, msgOrcamentoJaTemContrato(orc.contratoGerado.numero), 409);
  if (clienteId !== undefined && clienteId !== orc.clienteId) throw new ErroOrcamentoDoContrato("clienteId", MSG_ORCAMENTO_OUTRO_CLIENTE);
  // Orçamento de ponta a ponta (22/12): o orçamento já faturado (a instalação, cobrada uma vez) não preenche a
  // mensalidade: o valor mensal vem vazio e a pessoa informa o do contrato (senão o contrato cobraria a venda de novo)
  const jaFaturado = !!(await orcamentoJaFaturado(orc.id)) || (await obrasQueCobram(empresaId, [orc.id])).has(orc.id);
  return {
    jaFaturado,
    orcamentoId: orc.id,
    codigo: orc.codigo,
    clienteId: orc.clienteId,
    unidadeIds: orc.unidadeId ? [orc.unidadeId] : [],
    descricaoServicos: descricaoDoOrcamento(orc.nome, orc.descricao),
    valorMensal: !jaFaturado && Number(orc.totalGeral) > 0 ? Number(orc.totalGeral) : null,
    ...(jaFaturado ? { itens: [], desconto: null } : itensDoOrcamentoNoContrato(orc)),
    vendedorId: orc.vendedorId,
  };
}

/** Para a página do contrato novo: o pré-preenchimento, ou null quando o orçamento não serve (a página abre vazia) */
export async function contratoDoOrcamentoNaTela(empresaId: string, orcamentoId: string | undefined, u: Quem): Promise<ContratoDoOrcamento | null> {
  if (!orcamentoId) return null;
  try { return await orcamentoParaContrato(empresaId, orcamentoId, u); }
  catch (e) { if (e instanceof ErroOrcamentoDoContrato) return null; throw e; }
}
