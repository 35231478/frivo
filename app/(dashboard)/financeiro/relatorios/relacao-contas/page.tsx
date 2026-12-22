import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { chaveHojeBR } from "@/lib/fuso";
import { ladosDoPedido, ladosPermitidos, relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import { chipsDaUrl, filtroPeriodoDaUrl, mesDaUrl, niveisDaUrl, TITULO_RELACAO_CONTAS } from "@/lib/financeiro/relacao-contas";
import { RelacaoContasView } from "@/components/financeiro/relacao-contas-view";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: TITULO_RELACAO_CONTAS };

/**
 * Relação de contas a receber/pagar (Relatórios › Análise financeira), como a do Conta Azul: um relatório só das duas
 * listas. Cada lado só para quem pode abrir a lista dele (o receber pela permissão do Contas a receber, o pagar pela do
 * Contas a pagar); quem não pode nenhum vai para "sem permissão". Só a empresa de quem chama.
 */
export default async function RelacaoContasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const todos = await searchParams;
  // Um valor por parâmetro; só a engrenagem (ocultar0…) usa a lista
  const sp = Object.fromEntries(Object.entries(todos).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const permitidos = ladosPermitidos(u);
  if (!permitidos.length) redirect("/sem-permissao");
  const agora = new Date();
  const hoje = chaveHojeBR(0, agora);
  const filtro = filtroPeriodoDaUrl(sp.filtro);
  const mes = mesDaUrl(sp.mes, hoje);
  const lados = ladosDoPedido(sp.lados, permitidos);
  const params = { mes, filtro, lados, ...chipsDaUrl(sp), ...niveisDaUrl(todos) };
  const relacao = await relacaoContasDaEmpresa(u.empresaId, params, agora, semFolhaPara(u));
  return <RelacaoContasView relacao={relacao} params={params} permitidos={permitidos} hoje={hoje} />;
}
