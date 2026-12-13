import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { chaveHojeBR } from "@/lib/fuso";
import { relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import {
  filtroPeriodoDaUrl, ladosDaUrl, mesDaUrl, TITULO_RELACAO_CONTAS, type Lado,
} from "@/lib/financeiro/relacao-contas";
import { RelacaoContasView } from "@/components/financeiro/relacao-contas-view";

export const metadata: Metadata = { title: TITULO_RELACAO_CONTAS };

/**
 * Relação de contas a receber/pagar (Relatórios › Análise financeira), como a do Conta Azul: um relatório só das duas
 * listas. Cada lado só para quem pode abrir a lista dele (o receber pela permissão do Contas a receber, o pagar pela do
 * Contas a pagar); quem não pode nenhum vai para "sem permissão". Só a empresa de quem chama.
 */
export default async function RelacaoContasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  const permitidos: Lado[] = [
    ...(pode(u.permissoes, "financeiro", "visualizar", u.role) ? (["pagar"] as const) : []),
    ...(pode(u.permissoes, "financeiro", "contasReceber", u.role) ? (["receber"] as const) : []),
  ];
  if (!permitidos.length) redirect("/sem-permissao");
  const agora = new Date();
  const hoje = chaveHojeBR(0, agora);
  const filtro = filtroPeriodoDaUrl(sp.filtro);
  const mes = mesDaUrl(sp.mes, hoje);
  const pedidos = ladosDaUrl(sp.lados).filter((l) => permitidos.includes(l));
  const lados = pedidos.length ? pedidos : permitidos;
  const relacao = await relacaoContasDaEmpresa(u.empresaId, { mes, filtro, lados }, agora);
  return <RelacaoContasView relacao={relacao} params={{ mes, filtro, lados }} permitidos={permitidos} hoje={hoje} />;
}
