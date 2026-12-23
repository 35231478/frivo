import type { Metadata } from "next";
import { PARAM_MODO_IA } from "@/lib/financeiro/importacao-ia";
import { TelaImportarComIa } from "@/components/importacao/tela-importar-com-ia";
import { TelaImportarLancamentos } from "@/components/importacao/tela-importar-lancamentos";

export const metadata: Metadata = { title: "Importar receitas e despesas" };

/**
 * O Importar ▾ do Contas a pagar: por planilha, a mesma tela do Contas a receber; com ajuda da IA (?modo=ia), a fila de
 * documentos lidos
 */
export default async function ImportarDespesasPage({ searchParams }: { searchParams: Promise<{ modo?: string }> }) {
  if ((await searchParams).modo === PARAM_MODO_IA) return TelaImportarComIa({ tipo: "despesa" });
  return TelaImportarLancamentos({ voltar: { href: "/financeiro/contas-pagar", rotulo: "Ver contas a pagar", acao: "ver-contas-pagar" } });
}
