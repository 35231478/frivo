import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/page-header";
import { FormLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { PARAM_RECEITA_PRODUTO, categoriaDeProduto } from "@/lib/financeiro/lancamento";

export const metadata: Metadata = { title: "Nova receita" };

const AJUDA = "Receita avulsa: o que não nasce de fatura de OS, orçamento ou contrato. Em parcelas, cada uma vira uma conta a receber com o seu vencimento. O boleto é emitido depois, na lista de Contas a receber.";

/**
 * Nova receita: a "Receita diversa" do botão Nova receita ▾ (pergunta 9). A "Receita de produto" abre aqui também,
 * com `?receita=produto`: a categoria de venda de produtos já vem escolhida (o Frivo não emite nota de produto).
 * Criar cobrança é mexer em dinheiro: Financeiro › contas a receber (a mesma permissão da rota).
 */
export default async function NovaCobrancaPage({ searchParams }: { searchParams: Promise<{ receita?: string }> }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");

  const { receita } = await searchParams;
  const categoriaInicial = receita === PARAM_RECEITA_PRODUTO
    ? categoriaDeProduto(await prisma.categoriaFinanceira.findMany({ where: { empresaId: u.empresaId, ativo: true }, select: { id: true, nome: true, ativo: true, tipo: true, grupo: true } }))?.id ?? ""
    : "";

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader title="Nova receita" dica={AJUDA} backHref="/financeiro/contas-receber" />
      <ProtegerSaida><FormLancamento tipo="receita" contaPadraoId={await contaPadraoDaEmpresa(u.empresaId)} categoriaInicial={categoriaInicial} /></ProtegerSaida>
    </div>
  );
}
