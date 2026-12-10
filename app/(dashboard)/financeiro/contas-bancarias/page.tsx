import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

/**
 * "Contas bancárias" virou "Contas financeiras" (docs/fluxo-extrato/proposta.md, Parte 6): os links antigos seguem
 * valendo. Antes, o módulo Financeiro (sem ele, a mesma tela de sem permissão de toda página do financeiro); a
 * permissão da lista quem confere é a página nova.
 */
export default async function ContasBancariasPage() {
  await exigirModuloNaPagina("financeiro");
  redirect("/financeiro/contas-financeiras");
}
