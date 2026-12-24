import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_SITUACAO_ORCAMENTOS } from "@/lib/financeiro/situacao-orcamentos";
import { situacaoOrcamentosDaEmpresa } from "@/lib/financeiro/situacao-orcamentos-server";
import { SituacaoOrcamentosView } from "@/components/financeiro/situacao-orcamentos-view";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";

export const metadata: Metadata = { title: TITULO_SITUACAO_ORCAMENTOS };

/**
 * Situação dos orçamentos (Relatórios › Vendas; Frente E, item 9): os orçamentos do período por etapa, com o valor e a
 * taxa de aprovação. Módulo Orçamentos ligado e Orçamentos › Visualizar; "Ver só os próprios" limita aos do vendedor.
 */
export default async function SituacaoOrcamentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("orcamentos");
  const u = session.user;
  if (!pode(u.permissoes, "orcamentos", "visualizar", u.role)) redirect("/sem-permissao");
  const s = await situacaoOrcamentosDaEmpresa(u.empresaId, u, sp);
  // A lista vai por página; as etapas, o total e o Exportar continuam com todos os orçamentos
  const pg = paginaDoRelatorio(s.orcamentos, sp);
  return (
    <SituacaoOrcamentosView
      periodo={s.periodo} etapa={s.etapa} etapas={s.etapas} total={s.total} aprovacao={s.aprovacao} motivos={s.motivos} orcamentos={pg.linhas}
      pagina={{ pagina: pg.pagina, porPagina: pg.porPagina, total: pg.total }}
    />
  );
}
