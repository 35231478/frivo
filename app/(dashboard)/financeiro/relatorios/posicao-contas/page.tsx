import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_POSICAO } from "@/lib/financeiro/posicao-contas";
import { ladosDaPosicao, posicaoDaEmpresa } from "@/lib/financeiro/posicao-contas-server";
import { PosicaoContasView } from "@/components/financeiro/posicao-contas-view";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: TITULO_POSICAO };

/**
 * Posição de contas por cliente/fornecedor (Relatórios › Análise financeira; Frente E, item 6): o em aberto, o vencido,
 * o a vencer e o baixado de cada cliente ou fornecedor. Clientes com a permissão do Contas a receber; fornecedores, com
 * a do Contas a pagar. Só a empresa de quem chama.
 */
export default async function PosicaoContasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const lados = ladosDaPosicao(u);
  if (!lados.length) redirect("/sem-permissao");
  const p = await posicaoDaEmpresa(u.empresaId, sp, lados, undefined, semFolhaPara(u));
  // A lista vai por página; o resumo, o total e o Exportar continuam com todas as linhas
  const pg = paginaDoRelatorio(p.linhas, sp);
  return (
    <PosicaoContasView
      periodo={p.periodo} lado={p.lado} lados={lados} busca={p.busca} linhas={pg.linhas} total={p.total} base={p.base} valor={p.valor} filtros={p.filtros}
      pagina={{ pagina: pg.pagina, porPagina: pg.porPagina, total: pg.total }}
    />
  );
}
