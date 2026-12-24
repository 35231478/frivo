import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { LugarDasAcoes } from "@/components/ui/acoes-da-pagina";
import { CentrosCustoTela } from "@/components/cadastros/telas/centros-custo";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Centros de custo" };

/**
 * Centros de custo em Financeiro › Cadastros, ao lado das Categorias financeiras, como no Conta Azul
 * (docs/financeiro/paridade-demais-telas.md, Parte 4). A mesma tela de Configurações (cadastro padronizado): ver é de
 * quem está no financeiro; gravar segue registro.ts (Configurações › gerenciar), e os botões somem para quem não pode.
 */
export default async function CentrosCustoFinanceiroPage() {
  await exigirModuloNaPagina("financeiro");
  return (
    <div className="space-y-4">
      <PageHeader title="Centros de custo" dica="Onde a despesa é alocada (obra, frota, administrativo): aparece em toda conta a pagar e no rateio." backHref="/financeiro" actions={<LugarDasAcoes />} />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <CentrosCustoTela noTopo />
      </div>
    </div>
  );
}
