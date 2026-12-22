import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { dreDaEmpresa } from "@/lib/financeiro/dre-server";
import { podeConfigurarDre } from "@/lib/financeiro/linhas-dre-server";
import { DreView } from "@/components/financeiro/dre-view";

export const metadata: Metadata = { title: "Visão de caixa" };

/**
 * Visão de caixa (docs/financeiro/relatorios.md, decisão 2): a mesma estrutura da DRE, pelo realizado (o que entrou
 * e saiu das contas, as linhas do extrato). A permissão é a do Fluxo de caixa. Só a empresa de quem chama.
 */
export default async function VisaoDeCaixaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const d = await dreDaEmpresa(u.empresaId, "caixa", sp);
  return (
    <DreView base="caixa" ano={d.ano} anos={d.anos} centro={d.centro} centros={d.centros}
      linhas={d.linhas} receitaBruta={d.receitaBruta} quantidade={d.quantidade}
      configurar={podeConfigurarDre(u) ? { categorias: d.categorias, gruposDre: d.gruposDre } : null} />
  );
}
