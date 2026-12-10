import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlanoCategorias } from "@/components/financeiro/plano-categorias";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Categorias financeiras" };

/** Plano de categorias (Contas a receber, PR 2): Financeiro › Cadastros › Categorias financeiras, como lá. Permissões do cadastro em registro.ts. */
export default async function CategoriasFinanceirasPage() {
  await exigirModuloNaPagina("financeiro");
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <PageHeader title="Categorias financeiras" dica="Os planos de receita e de despesa, com grupos numerados e categorias dentro." backHref="/financeiro" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <PlanoCategorias />
      </div>
    </div>
  );
}
