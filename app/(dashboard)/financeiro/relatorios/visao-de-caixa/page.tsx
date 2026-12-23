import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import type { ParamsUrl } from "@/lib/listagem";
import { podeConfigurarDre } from "@/lib/financeiro/linhas-dre-server";
import { DreView } from "@/components/financeiro/dre-view";

export const metadata: Metadata = { title: "Visão de caixa" };

/**
 * Visão de caixa (docs/financeiro/relatorios.md, decisão 2): a mesma estrutura da DRE, pelo realizado (o que entrou
 * e saiu das contas, as linhas do extrato). A permissão é a do Fluxo de caixa. Só a empresa de quem chama.
 */
export default async function VisaoDeCaixaPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const { categorias, gruposDre, ...r } = await relatorioDreDaEmpresa(u.empresaId, "caixa", sp, { semFolha: semFolhaPara(u) });
  return <DreView {...r} configurar={podeConfigurarDre(u) ? { categorias, gruposDre } : null} />;
}
