import { redirect } from "next/navigation";

/** "Contas bancárias" virou "Contas financeiras" (docs/fluxo-extrato/proposta.md, Parte 6): os links antigos seguem valendo */
export default function ContasBancariasPage() {
  redirect("/financeiro/contas-financeiras");
}
