import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { motivoNaoFecharMes } from "@/lib/folha/fechamento";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";
import { folhaDoMes, mesDaTela } from "@/lib/folha/mes-server";
import { FolhaDoMesView } from "@/components/folha/folha-do-mes-view";

export const metadata: Metadata = { title: "Folha do mês" };

/** ?mes=AAAA-MM; sem ele, o mês passado enquanto falta gerar e o salário não venceu; depois, o atual. Mês futuro não */
export default async function FolhaDoMesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const session = await exigirModuloNaPagina("folha");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "folha", u.role)) redirect("/sem-permissao");
  const pedido = (await searchParams).mes ?? "";
  const competencia = motivoNaoFecharMes(pedido, competenciaAtual()) ? await mesDaTela(u.empresaId) : pedido;
  const [dados, contaPadraoId] = await Promise.all([folhaDoMes(u.empresaId, competencia, u.id!), contaPadraoDaEmpresa(u.empresaId)]);
  return <FolhaDoMesView dados={dados} contaPadraoId={contaPadraoId} periodo={periodoTela(lerPeriodo({ mes: competencia }))} />;
}
