import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { PageHeader } from "@/components/ui/page-header";
import { ModelosEncargosTela } from "@/components/cadastros/telas/modelos-encargos";
import { AVISO_GESTAO } from "@/lib/folha/calculo";

export const metadata: Metadata = { title: "Modelos de encargos" };

/**
 * FIN-100: o aviso de "ferramenta de gestão" e a referência dos percentuais ficam na (i) do título, e não numa faixa
 * no meio da tela.
 */
const AJUDA = "Percentuais por tipo de contrato, aplicados sobre salário, adicionais e horas extras. "
  + "Os valores iniciais são de referência para o regime geral (Lucro Presumido ou Real): ajuste com o contador. "
  + "No Simples Nacional, por exemplo, o INSS patronal costuma não incidir (Anexo III). "
  + "A estrela marca o padrão do tipo de contrato, usado por quem não escolheu outro modelo. "
  + AVISO_GESTAO;

export default async function ModelosEncargosPage() {
  const session = await exigirModuloNaPagina("folha");
  const user = session!.user!;
  if (!pode(user.permissoes, "financeiro", "folha", user.role)) redirect("/sem-permissao");

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <PageHeader title="Modelos de encargos" dica={AJUDA} backHref="/financeiro/custo-pessoal" />
      {/* Cadastro padronizado (lib/cadastros): os modelos padrão são criados na primeira listagem */}
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <ModelosEncargosTela />
      </div>
    </div>
  );
}
