/**
 * NOVA VENDA — servidor: o que o formulário grava (classificação, conta, vencimentos e observações, sempre da empresa) e o
 * que a fatura leva para a conta a receber. Vazio em tudo = o orçamento de sempre.
 */
import { Prisma } from "@prisma/client";
import { categoriaDaReceitaId } from "@/lib/financeiro/plano-categorias-server";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { garantirNaturezas } from "@/lib/nfe/fiscal-produto-server";
import { validarRefEmpresa } from "@/lib/ref-empresa";
import { espiarProximo } from "@/lib/numeracao-server";
import { formaRecebimentoDoOrcamento } from "@/lib/orcamentos/forma-pagamento";
import { lerPlano, planoNoTotal } from "@/lib/orcamentos/venda";
import type { OrcamentoInput } from "@/lib/validations";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";

interface VendaGravada { categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null; naturezaId?: string | null }

/** Categoria, centro de custo e conta: da empresa e ativos (o que o orçamento já tinha continua valendo) */
export function conferirVenda(empresaId: string, d: OrcamentoInput, atual?: VendaGravada | null) {
  return Promise.all([
    d.categoriaId ? validarRefEmpresa("categoriaFinanceira", d.categoriaId, empresaId, "Categoria financeira", { novoAtivo: true, manter: [atual?.categoriaId] }) : null,
    d.centroCustoId ? validarRefEmpresa("centroCusto", d.centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual?.centroCustoId] }) : null,
    d.contaBancariaId ? validarRefEmpresa("contaBancaria", d.contaBancariaId, empresaId, "Conta de recebimento", { novoAtivo: true, manter: [atual?.contaBancariaId] }) : null,
    d.naturezaId ? validarRefEmpresa("naturezaOperacao", d.naturezaId, empresaId, "Natureza de operação", { novoAtivo: true, manter: [atual?.naturezaId] }) : null,
  ]);
}

/** Só as chaves que vieram (ausente = mantém o gravado; null = limpa). O plano é acertado para o total do servidor */
export function camposDaVenda(d: OrcamentoInput, total: number) {
  const texto = (v: string | null | undefined) => v?.trim() || null;
  const plano = d.tipo === "PROPOSTA_CONTRATO" ? null : lerPlano(d.parcelasPlano);
  // A data que a lista mostra: na venda é a dataVenda; no orçamento, a data dele
  const data = (d.tipo !== "PROPOSTA_CONTRATO" && d.dataVenda) || d.dataOrcamento;
  return {
    ...(data && { dataOrcamento: new Date(`${data}T00:00:00.000Z`) }),
    ...(d.naturezaId !== undefined && { naturezaId: d.naturezaId || null }),
    ...(d.dataVenda !== undefined && { dataVenda: d.dataVenda && d.tipo !== "PROPOSTA_CONTRATO" ? new Date(`${d.dataVenda}T00:00:00.000Z`) : null }),
    ...(d.categoriaId !== undefined && { categoriaId: d.categoriaId || null }),
    ...(d.centroCustoId !== undefined && { centroCustoId: d.centroCustoId || null }),
    ...(d.contaBancariaId !== undefined && { contaBancariaId: d.contaBancariaId || null }),
    ...(d.parcelasPlano !== undefined && {
      parcelasPlano: plano ? (planoNoTotal(plano, total) as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      ...(plano && { parcelas: plano.length > 1 ? plano.length : null }),
    }),
    ...(d.observacaoPagamento !== undefined && { observacaoPagamento: texto(d.observacaoPagamento) }),
    ...(d.observacaoNota !== undefined && { observacaoNota: texto(d.observacaoNota) }),
  };
}

/** O vendedor escolhido ao criar: usuário ativo da empresa (a permissão é conferida na rota) */
export const vendedorAtivo = (empresaId: string, id: string) =>
  prisma.usuario.findFirst({ where: { id, empresaId, ativo: true }, select: { id: true, nome: true } });

type VendaDoOrcamento = VendaGravada & { dataVenda: Date | null; formaPagamento: string | null; observacaoPagamento: string | null };

/** O que a conta a receber leva do orçamento (só o preenchido: o resto segue o padrão do financeiro) */
export function classificacaoDaConta(o: VendaDoOrcamento): Prisma.ContaReceberUncheckedUpdateInput {
  const daVenda = !!(o.dataVenda || o.categoriaId || o.centroCustoId || o.contaBancariaId || o.observacaoPagamento);
  const forma = daVenda ? formaRecebimentoDoOrcamento(o.formaPagamento) : null;
  return {
    ...(o.categoriaId && { categoriaId: o.categoriaId }),
    ...(o.centroCustoId && { centroCustoId: o.centroCustoId }),
    ...(o.contaBancariaId && { contaBancariaId: o.contaBancariaId }),
    ...(forma && { formaPagamento: forma }),
    ...(o.dataVenda && { dataCompetencia: o.dataVenda }),
    ...(o.observacaoPagamento?.trim() && { observacao: o.observacaoPagamento.trim() }),
  };
}

/** A classificação e o pagamento que a venda recorrente leva para o contrato (as cobranças dele seguem isso) */
export function faturamentoDoContrato(o: VendaDoOrcamento & { observacaoNota: string | null }) {
  return {
    categoriaId: o.categoriaId, centroCustoId: o.centroCustoId, contaBancariaId: o.contaBancariaId,
    formaPagamento: formaRecebimentoDoOrcamento(o.formaPagamento),
    observacoesPagamento: o.observacaoPagamento?.trim() || null, observacaoNota: o.observacaoNota?.trim() || null,
  };
}

/** O que o formulário mostra da venda: o próximo número (não reserva) e o vendedor (a lista só para quem pode trocar) */
export async function vendaParaOFormulario(empresaId: string, p: { vendedorId: string | null; podeTrocar: boolean; codigo?: string | null }) {
  const [codigo, vendedores, { financeiro, naturezas, categoriaPadrao, categoriaProduto }] = await Promise.all([
    p.codigo ?? espiarProximo(empresaId, "orcamento"),
    prisma.usuario.findMany({
      where: { empresaId, ...(p.podeTrocar ? { OR: [{ ativo: true }, ...(p.vendedorId ? [{ id: p.vendedorId }] : [])] } : { id: p.vendedorId ?? "" }) },
      select: { id: true, nome: true }, orderBy: { nome: "asc" },
    }),
    // As naturezas da NF-e de produto (as de fábrica nascem na primeira leitura), só com o Financeiro ligado
    temModulo(empresaId, "financeiro").then(async (tem) => {
      if (!tem) return { financeiro: false, naturezas: [], categoriaPadrao: null, categoriaProduto: null };
      await garantirNaturezas(empresaId);
      // A mesma categoria que a cobrança usaria com o campo em branco: o formulário novo já abre com ela
      const [padrao, produto] = await Promise.all([false, true].map((so) => categoriaDaReceitaId(prisma, empresaId, "ORCAMENTO", so)));
      const cats = await prisma.categoriaFinanceira.findMany({ where: { id: { in: [padrao, produto].filter((x): x is string => !!x) }, empresaId }, select: { id: true, nome: true } });
      const [categoriaPadrao, categoriaProduto] = [padrao, produto].map((id) => cats.find((c) => c.id === id) ?? null);
      return { financeiro: true, categoriaPadrao, categoriaProduto, naturezas: await prisma.naturezaOperacao.findMany({
        where: { empresaId, ativo: true, tipo: { not: "DEVOLUCAO" } }, select: { id: true, nome: true, tipo: true, destinatario: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }],
      }) };
    }),
  ]);
  return { codigo, vendedorId: p.vendedorId, vendedores, podeTrocar: p.podeTrocar, naturezas, financeiro, categoriaPadrao, categoriaProduto };
}
export type VendaDoFormulario = Awaited<ReturnType<typeof vendaParaOFormulario>>;

/** Os campos da venda no formato do formulário (editar e clonar) */
export const vendaInicial = (o: VendaDoOrcamento & { parcelasPlano: unknown; observacaoNota: string | null; dataOrcamento: Date | null; criadoEm: Date }) => ({
  dataVenda: o.dataVenda ? chaveDiaCivil(o.dataVenda) : null, categoriaId: o.categoriaId, centroCustoId: o.centroCustoId, contaBancariaId: o.contaBancariaId,
  dataOrcamento: o.dataOrcamento ? chaveDiaCivil(o.dataOrcamento) : chaveDiaBR(o.criadoEm), naturezaId: o.naturezaId ?? null,
  parcelasPlano: lerPlano(o.parcelasPlano), observacaoPagamento: o.observacaoPagamento, observacaoNota: o.observacaoNota,
});
