import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { podeAprovarDespesasCampo, podeVerDespesasCampo } from "@/lib/despesas-campo/acesso";
import { DespesasCampoView } from "@/components/financeiro/despesas-campo-view";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { abasContasPagar } from "@/lib/financeiro/abas-contas-pagar";

export const metadata: Metadata = { title: "Despesas de campo" };

/**
 * Financeiro › Despesas de campo. Ver: Financeiro › Visualizar ou "Equipes › Aprovar despesas de campo"; aprovar e
 * recusar: Fluxo de caixa ou a permissão própria; o resto (corrigir, excluir, categorias): só Fluxo de caixa.
 */
export default async function DespesasCampoPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!podeVerDespesasCampo(u.permissoes, u.role)) redirect("/sem-permissao");
  // Somente leitura (Contador): tem Fluxo de caixa para consultar, mas não aprova, recusa nem antecipa (o servidor recusa)
  const grava = !u.somenteLeitura;
  return <DespesasCampoView podeDecidir={grava && podeAprovarDespesasCampo(u.permissoes, u.role)} podeGerir={grava && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)}
    verFinanceiro={pode(u.permissoes, "financeiro", "visualizar", u.role)} podeAnteciparReembolso={grava && pode(u.permissoes, "financeiro", "anteciparReembolso", u.role)} abas={abasContasPagar(u.permissoes, u.role)} />;
}
