import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_LADO_BAIXAS } from "@/lib/financeiro/baixas";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { BaixasView } from "@/components/financeiro/baixas-view";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ lado?: string }> }): Promise<Metadata> {
  return { title: TITULO_LADO_BAIXAS[(await searchParams).lado === "pagar" ? "pagar" : "receber"] };
}

/**
 * Análise de pagamentos e recebimentos (Relatórios › Análise financeira; fila do Edione, 21/12, item 4): as baixas do
 * período pela data, com a conta, os juros, a multa, o desconto e a tarifa. Os recebimentos com a permissão do Contas
 * a receber; os pagamentos, com a do Contas a pagar. Só a empresa de quem chama.
 */
export default async function BaixasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const lados = ladosDasBaixas(u);
  if (!lados.length) redirect("/sem-permissao");
  const b = await baixasDaEmpresa(u.empresaId, sp, lados, undefined, undefined, semFolhaPara(u));
  // A lista vai por página; o total, as contas e o Exportar continuam com todas as baixas
  const pg = paginaDoRelatorio(b.linhas, sp);
  return (<>
    <NomeNaTrilha id="baixas" nome={TITULO_LADO_BAIXAS[b.lado]} />
    <BaixasView
      periodo={b.periodo} lado={b.lado} lados={lados} conta={b.conta} contas={b.contas} linhas={pg.linhas} total={b.total} porConta={b.porConta} base={b.base} filtros={b.filtros}
      pagina={{ pagina: pg.pagina, porPagina: pg.porPagina, total: pg.total }}
    />
  </>);
}
