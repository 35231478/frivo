import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { dreDaEmpresa } from "@/lib/financeiro/dre-server";
import { podeConfigurarDre } from "@/lib/financeiro/linhas-dre-server";
import { DreView } from "@/components/financeiro/dre-view";

export const metadata: Metadata = { title: "DRE" };

/**
 * DRE (docs/financeiro/relatorios.md, decisão 2): o resultado do ano pela competência, na estrutura da DRE do Conta
 * Azul. A permissão é a do Fluxo de caixa (a mesma da Visão de competência). Só a empresa de quem chama.
 */
export default async function DrePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const d = await dreDaEmpresa(u.empresaId, "competencia", sp);
  return (
    <DreView base="competencia" ano={d.ano} anos={d.anos} centro={d.centro} centros={d.centros}
      linhas={d.linhas} receitaBruta={d.receitaBruta} quantidade={d.quantidade} abrirLinhas={sp.linhas === "1"}
      configurar={podeConfigurarDre(u) ? { categorias: d.categorias, gruposDre: d.gruposDre } : null} />
  );
}
