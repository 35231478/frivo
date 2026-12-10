import { redirect } from "next/navigation";

/** "Contas bancárias" virou "Contas financeiras" (docs/fluxo-extrato/proposta.md, Parte 6): o endereço antigo leva ao novo */
export default function ContasBancariasPage() {
  redirect("/financeiro/contas-financeiras");
}
