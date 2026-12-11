import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { inadimplentesDaEmpresa } from "@/lib/financeiro/inadimplentes-server";
import { ehFaixaAtraso } from "@/lib/financeiro/inadimplentes";
import { InadimplentesView } from "@/components/financeiro/inadimplentes-view";

export const metadata: Metadata = { title: "Análise de inadimplentes" };

/**
 * Análise de inadimplentes (docs/financeiro/relatorios.md): as contas a receber vencidas em aberto por cliente, com os
 * dias de atraso. A mesma permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function InadimplentesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const agora = new Date();
  const a = await inadimplentesDaEmpresa(u.empresaId, agora);
  return (
    <InadimplentesView analise={a} hoje={chaveDiaCivil(hojeDiaCivil(agora))}
      faixaInicial={ehFaixaAtraso(sp.faixa) ? sp.faixa : null} buscaInicial={sp.busca ?? ""} />
  );
}
