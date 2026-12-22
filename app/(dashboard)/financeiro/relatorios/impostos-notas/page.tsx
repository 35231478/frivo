import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_IMPOSTOS_NOTAS } from "@/lib/financeiro/impostos-notas";
import { impostosNotasDaEmpresa } from "@/lib/financeiro/impostos-notas-server";
import { ImpostosNotasView } from "@/components/financeiro/impostos-notas-view";

export const metadata: Metadata = { title: TITULO_IMPOSTOS_NOTAS };

/**
 * Impostos por nota fiscal (Relatórios › Análise financeira; Frente E, item 8): o ISS e as retenções federais de cada
 * NFS-e autorizada no período. O módulo Fiscal e a permissão Financeiro › Fiscal (as da central de notas); só a
 * empresa de quem chama.
 */
export default async function ImpostosNotasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("fiscal");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  const r = await impostosNotasDaEmpresa(u.empresaId, sp);
  return <ImpostosNotasView periodo={r.periodo} filtro={r.filtro} situacao={r.situacao} clientes={r.clientes} cliente={r.cliente} linhas={r.linhas} total={r.total} />;
}
