"use client";

import { PlanoCategorias } from "@/components/financeiro/plano-categorias";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";

/** O mesmo plano de categorias de Financeiro › Cadastros (PR 2), aberto também por Configurações. */
export function TelaCategoriasFinanceiras() {
  return (
    <TelaCadastroApoio titulo="Categorias financeiras" descricao="Planos de receita e de despesa, com grupos numerados">
      <PlanoCategorias />
    </TelaCadastroApoio>
  );
}
