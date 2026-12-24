import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { LugarDasAcoes } from "@/components/ui/acoes-da-pagina";
import { PlanoCategorias } from "@/components/financeiro/plano-categorias";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Categorias financeiras" };

/** Plano de categorias (Contas a receber, PR 2): Financeiro › Cadastros › Categorias financeiras, como lá. Permissões do cadastro em registro.ts. */
export default async function CategoriasFinanceirasPage({ searchParams }: { searchParams: Promise<{ padrao?: string }> }) {
  await exigirModuloNaPagina("financeiro");
  // D1: ?padrao=1 abre direto a janela das categorias padrão (o atalho do contrato sem categoria)
  const { padrao } = await searchParams;
  return (
    <div className="space-y-4">
      <PageHeader title="Categorias financeiras" dica="Os planos de receita e de despesa, com grupos numerados e categorias dentro." backHref="/financeiro" actions={<LugarDasAcoes />} />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <PlanoCategorias noTopo abrirPadrao={padrao === "1"} />
      </div>
    </div>
  );
}
