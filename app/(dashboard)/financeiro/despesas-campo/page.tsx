import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { DespesasCampoView } from "@/components/financeiro/despesas-campo-view";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { abasContasPagar } from "@/lib/financeiro/abas-contas-pagar";

export const metadata: Metadata = { title: "Despesas de campo" };

/** Financeiro › Despesas de campo. Ver: Financeiro › Visualizar; aprovar e recusar: quem lança contas a pagar (Fluxo de caixa). */
export default async function DespesasCampoPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  // Somente leitura (Contador): tem Fluxo de caixa para consultar, mas não aprova, recusa nem antecipa (o servidor recusa)
  const grava = !u.somenteLeitura;
  return <DespesasCampoView podeDecidir={grava && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)} podeAnteciparReembolso={grava && pode(u.permissoes, "financeiro", "anteciparReembolso", u.role)} abas={abasContasPagar(u.permissoes, u.role)} />;
}
