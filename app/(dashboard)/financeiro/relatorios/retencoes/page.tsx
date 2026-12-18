import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { anoBR } from "@/lib/fuso";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { anosDoSeletor } from "@/lib/financeiro/fluxo-mensal";
import { TITULO_RETENCOES } from "@/lib/financeiro/relatorio-retencoes";
import { relatorioRetencoesDaEmpresa } from "@/lib/financeiro/relatorio-retencoes-server";
import { RetencoesView } from "@/components/financeiro/retencoes-view";

export const metadata: Metadata = { title: TITULO_RETENCOES };

/**
 * Retenções na fonte (Relatórios › Análise financeira; 17/12, item 6): o que os clientes retiveram nas faturas, por
 * mês, imposto e cliente, com a lista das faturas e o Excel. A permissão é a do Contas a receber. Só a empresa de quem
 * chama.
 */
export default async function RetencoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const r = await relatorioRetencoesDaEmpresa(u.empresaId, sp);
  return <RetencoesView relatorio={r} anos={anosDoSeletor(anoBR(), r.ano)} />;
}
