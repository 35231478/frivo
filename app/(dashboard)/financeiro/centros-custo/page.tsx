import type { Metadata } from "next";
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
  return <CentrosCustoTela titulo="Centros de custo" voltar="/financeiro" />;
}
