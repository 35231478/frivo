import type { Metadata } from "next";
import { voltarDaImportacao } from "@/lib/importacao/receitas";
import { PARAM_MODO_IA } from "@/lib/financeiro/importacao-ia";
import { TelaImportarComIa } from "@/components/importacao/tela-importar-com-ia";
import { TelaImportarLancamentos } from "@/components/importacao/tela-importar-lancamentos";

export const metadata: Metadata = { title: "Importar receitas e despesas" };

/**
 * O Importar ▾ do Contas a receber, do Extrato e da Competência (`?de=`: para onde o voltar leva); com ajuda da IA
 * (?modo=ia), a fila de documentos lidos
 */
export default async function ImportarReceitasPage({ searchParams }: { searchParams: Promise<{ de?: string; modo?: string }> }) {
  const { de, modo } = await searchParams;
  if (modo === PARAM_MODO_IA) return TelaImportarComIa({ tipo: "receita" });
  return TelaImportarLancamentos({ voltar: voltarDaImportacao(de) });
}
