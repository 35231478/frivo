import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { chaveHojeBR } from "@/lib/fuso";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import type { ParamsUrl } from "@/lib/listagem";
import { podeConfigurarDre } from "@/lib/financeiro/dre-config-server";
import { DreView } from "@/components/financeiro/dre-view";

export const metadata: Metadata = { title: "DRE Gerencial" };

/**
 * DRE Gerencial (docs/financeiro/relatorios.md, decisão 2): o resultado pela competência, na estrutura da DRE do Conta Azul. Sem
 * período no endereço, abre no mês de hoje, como lá. A permissão é a do Fluxo de caixa (a mesma da Visão de competência). Só a empresa de quem chama.
 */
export default async function DrePage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  // O endereço antigo da janela Linhas da DRE
  if (sp.linhas === "1" && podeConfigurarDre(u)) redirect("/financeiro/relatorios/dre/configurar");
  const periodo = sp.ano || sp.mes ? {} : { mes: chaveHojeBR().slice(0, 7) };
  const r = await relatorioDreDaEmpresa(u.empresaId, "competencia", { ...sp, ...periodo }, { semFolha: semFolhaPara(u) });
  return <DreView {...r} configurar={podeConfigurarDre(u)} />;
}
