import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_SITUACAO_CONTRATOS } from "@/lib/financeiro/situacao-contratos";
import { situacaoContratosDaEmpresa } from "@/lib/financeiro/situacao-contratos-server";
import { SituacaoContratosView } from "@/components/financeiro/situacao-contratos-view";

export const metadata: Metadata = { title: TITULO_SITUACAO_CONTRATOS };

/**
 * Situação dos contratos (Relatórios › Vendas; Frente E, item 9): as cobranças de cada contrato no período, em aberto,
 * pagas ou vencidas. A permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function SituacaoContratosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const s = await situacaoContratosDaEmpresa(u.empresaId, sp);
  return <SituacaoContratosView periodo={s.periodo} situacao={s.situacao} linhas={s.linhas} total={s.total} porSituacao={s.porSituacao} />;
}
