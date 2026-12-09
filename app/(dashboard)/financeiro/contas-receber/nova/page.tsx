import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { CobrancaForm } from "@/components/financeiro/cobranca-form";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";

export const metadata: Metadata = { title: "Nova receita" };

const AJUDA = "Receita avulsa: o que não nasce de fatura de OS, orçamento ou contrato. Em parcelas, cada uma vira uma conta a receber com o seu vencimento. O boleto é emitido depois, na lista de Contas a receber.";

/** Nova receita (o botão da lista abre direto a receita diversa, pergunta 9). Criar cobrança é mexer em dinheiro: Financeiro › contas a receber (a mesma permissão da rota). */
export default async function NovaCobrancaPage() {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader title="Nova receita" dica={AJUDA} backHref="/financeiro/contas-receber" />
      <ProtegerSaida><CobrancaForm contaPadraoId={await contaPadraoDaEmpresa(u.empresaId)} /></ProtegerSaida>
    </div>
  );
}
