import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { voltarDaImportacao } from "@/lib/importacao/receitas";
import { PageHeader } from "@/components/ui/page-header";
import { AssistenteImportacao } from "@/components/importacao/importar-planilha";
import { ImportarComIa } from "@/components/financeiro/lancamento/importar-com-ia";
import { PARAM_MODO_IA, TEXTO_IMPORTACAO } from "@/lib/financeiro/importacao-ia";

export const metadata: Metadata = { title: "Importar receitas" };

const AJUDA = "Cada linha da planilha vira uma receita à vista, como na Nova receita: com o cliente já cadastrado, a categoria de receita e a conta de recebimento (vazia, a conta padrão). Rateio, parcelamento e repetição continuam na Nova receita. Nada é gravado antes da conferência, e a mesma planilha enviada de novo não lança nada em dobro.";

/**
 * Contas a receber › Importar ▾ › Por planilha manualmente (PR 9): o assistente de importação do motor comum
 * (modelo → prévia → confirmação → resultado), com a planilha de receitas. Lançar receita é a permissão do botão Nova
 * receita (Financeiro › Contas a receber), a mesma da rota de importação. O Importar ▾ do Extrato e da Competência
 * também trazem aqui (`?de=extrato|competencia`): o voltar e o botão do fim levam de volta para lá.
 */
export default async function ImportarReceitasPage({ searchParams }: { searchParams: Promise<{ de?: string; modo?: string }> }) {
  const { de, modo } = await searchParams;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  // Importar ▾ › Com ajuda da IA (?modo=ia; prova de 22/12, linha 61): a fila de documentos lidos, com o módulo Frivo IA
  if (modo === PARAM_MODO_IA) {
    await exigirModuloNaPagina("frivoIa");
    const t = TEXTO_IMPORTACAO.receita;
    return (
      <div className="max-w-5xl mx-auto">
        <PageHeader title={t.titulo} dica={t.dica} backHref={t.lista} />
        <ImportarComIa tipo="receita" />
      </div>
    );
  }
  const voltar = voltarDaImportacao(de);
  return (
    <div className="max-w-4xl mx-auto">
      <PageHeader title="Importar receitas" dica={AJUDA} backHref={voltar.href} />
      <AssistenteImportacao entidade="receitas" depois={
        <Link href={voltar.href} className="btn-secondary inline-flex items-center text-sm" data-acao={voltar.acao}>{voltar.rotulo}</Link>
      } />
    </div>
  );
}
