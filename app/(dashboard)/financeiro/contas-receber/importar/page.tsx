import type { Metadata } from "next";
import { voltarDaImportacao } from "@/lib/importacao/receitas";
import { TelaImportarLancamentos } from "@/components/importacao/tela-importar-lancamentos";

export const metadata: Metadata = { title: "Importar receitas e despesas" };

/** O Importar ▾ do Contas a receber, do Extrato e da Competência (`?de=`: para onde o voltar leva) */
export default async function ImportarReceitasPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  return TelaImportarLancamentos({ voltar: voltarDaImportacao((await searchParams).de) });
}
