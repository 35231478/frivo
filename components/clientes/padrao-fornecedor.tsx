"use client";

import { FormField } from "@/components/ui/form-field";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";

export interface PadraoDoFornecedor { categoriaId: string; centroCustoId: string }
export const DICA_PADRAO_FORNECEDOR = "Já vêm preenchidos na compra e na nota deste fornecedor. A nota lançada com outra categoria ou outro centro atualiza o padrão.";

/** A categoria e o centro de custo que a compra e a nota deste fornecedor já sugerem: gravam com o cadastro */
export function PadraoFornecedor({ valor, onChange, podeEditar }: { valor: PadraoDoFornecedor; onChange: (v: PadraoDoFornecedor) => void; podeEditar: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-padrao-fornecedor>
      <FormField label="Categoria padrão" name="categoriaPadraoId">
        <SeletorCategoria tipo="DESPESA" valor={valor.categoriaId} vazio="Sem categoria" disabled={!podeEditar} nome="categoriaPadraoId" onChange={(categoriaId) => onChange({ ...valor, categoriaId })} />
      </FormField>
      <FormField label="Centro de custo padrão" name="centroCustoPadraoId">
        <SeletorCadastro entidade="centros-custo" valor={valor.centroCustoId} vazio="Sem centro de custo" disabled={!podeEditar} nome="centroCustoPadraoId" onChange={(centroCustoId) => onChange({ ...valor, centroCustoId })} />
      </FormField>
    </div>
  );
}
