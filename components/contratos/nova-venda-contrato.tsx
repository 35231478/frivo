"use client";

import type { ComponentProps } from "react";
import { ContratoForm } from "@/components/forms/contrato-form";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import type { DadosDoNovoContrato } from "@/lib/contratos/novo-server";

/**
 * Orçamento, venda avulsa e contrato num formulário só (23/12, como no Conta Azul): o Novo contrato é a Nova venda com
 * Venda recorrente marcada. `contrato` vem de lib/contratos/novo-server; sem ele (quem não cria contratos), a Venda
 * recorrente segue como proposta.
 */
export function NovaVendaOuContrato({ contrato, ...venda }: Omit<ComponentProps<typeof OrcamentoForm>, "contrato"> & { contrato: DadosDoNovoContrato | null }) {
  return <OrcamentoForm {...venda} contrato={contrato ? (naVenda) => <ContratoForm {...contrato} naVenda={naVenda} /> : undefined} />;
}
