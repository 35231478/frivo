import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { NfeProdutoConfig } from "@/components/fiscal/nfe-produto-config";

/**
 * NF-e de produto (PR1): naturezas de operação, regras fiscais e "Conferir regra". Gate: Financeiro › Fiscal (a tela e
 * cada gravação, em lib/cadastros/registro.ts › PERMISSOES_FISCAL).
 */
export async function TelaNfeProduto({ voltar = "/configuracoes" }: { voltar?: string }) {
  const session = await auth();
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  return (
    <div>
      <PageHeader title="NF-e de produto" description="Naturezas de operação e regras fiscais da nota de venda" backHref={voltar}
        dica="Os dados fiscais de cada produto (NCM, CEST, origem, unidade tributável e EAN) ficam no cadastro do produto." />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <NfeProdutoConfig podeEditar />
      </div>
    </div>
  );
}
