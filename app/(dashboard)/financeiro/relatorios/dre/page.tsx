import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import type { ParamsUrl } from "@/lib/listagem";
import { podeConfigurarDre } from "@/lib/financeiro/linhas-dre-server";
import { DreView } from "@/components/financeiro/dre-view";

export const metadata: Metadata = { title: "DRE Gerencial" };

/**
 * DRE Gerencial (docs/financeiro/relatorios.md, decisão 2): o resultado do ano pela competência, na estrutura da DRE do Conta
 * Azul. A permissão é a do Fluxo de caixa (a mesma da Visão de competência). Só a empresa de quem chama.
 */
export default async function DrePage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const { categorias, gruposDre, ...r } = await relatorioDreDaEmpresa(u.empresaId, "competencia", sp, { semFolha: semFolhaPara(u) });
  return <DreView {...r} configurar={podeConfigurarDre(u) ? { categorias, gruposDre } : null} />;
}
