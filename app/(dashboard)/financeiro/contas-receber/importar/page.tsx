import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { voltarDaImportacao } from "@/lib/importacao/receitas";
import { PageHeader } from "@/components/ui/page-header";
import { AssistenteImportacao } from "@/components/importacao/importar-planilha";

export const metadata: Metadata = { title: "Importar receitas" };

const AJUDA = "Cada linha vira uma receita à vista, com cliente já cadastrado, categoria e conta de recebimento. Nada é salvo antes da conferência, e a mesma planilha enviada de novo não lança em dobro.";

/**
 * Contas a receber › Importar ▾ › Por planilha manualmente (PR 9): o assistente de importação do motor comum
 * (modelo → prévia → confirmação → resultado), com a planilha de receitas. Lançar receita é a permissão do botão Nova
 * receita (Financeiro › Contas a receber), a mesma da rota de importação. O Importar ▾ do Extrato e da Competência
 * também trazem aqui (`?de=extrato|competencia`): o voltar e o botão do fim levam de volta para lá.
 */
export default async function ImportarReceitasPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const { de } = await searchParams;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const voltar = voltarDaImportacao(de);
  return (
    <div >
      <PageHeader title="Importar receitas" dica={AJUDA} backHref={voltar.href} />
      <AssistenteImportacao entidade="receitas" depois={
        <Link href={voltar.href} className="btn-secondary inline-flex items-center text-sm" data-acao={voltar.acao}>{voltar.rotulo}</Link>
      } />
    </div>
  );
}
