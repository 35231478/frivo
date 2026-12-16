import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { AJUDA_IMPORTAR_DESPESAS } from "@/lib/importacao/despesas";
import { PageHeader } from "@/components/ui/page-header";
import { AssistenteImportacao } from "@/components/importacao/importar-planilha";

export const metadata: Metadata = { title: "Importar despesas" };

/**
 * Contas a pagar › Importar ▾ › Por planilha manualmente (como no Conta Azul): o assistente de importação do motor
 * comum (modelo → prévia → confirmação → resultado), com a planilha de despesas. Lançar despesa é a permissão do botão
 * Nova despesa (Financeiro › Fluxo de caixa), a mesma da rota de importação. O molde é a importação de receitas.
 */
export default async function ImportarDespesasPage() {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  return (
    <div className="max-w-4xl mx-auto">
      <PageHeader title="Importar despesas" dica={AJUDA_IMPORTAR_DESPESAS} backHref="/financeiro/contas-pagar" />
      <AssistenteImportacao entidade="despesas" depois={
        <Link href="/financeiro/contas-pagar" className="btn-secondary inline-flex items-center text-sm" data-acao="ver-contas-pagar">Ver contas a pagar</Link>
      } />
    </div>
  );
}
