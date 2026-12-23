import type { Metadata } from "next";
import { TelaImportarLancamentos } from "@/components/importacao/tela-importar-lancamentos";

export const metadata: Metadata = { title: "Importar receitas e despesas" };

/** O Importar ▾ do Contas a pagar: a mesma planilha e a mesma tela do Contas a receber */
export default async function ImportarDespesasPage() {
  return TelaImportarLancamentos({ voltar: { href: "/financeiro/contas-pagar", rotulo: "Ver contas a pagar", acao: "ver-contas-pagar" } });
}
