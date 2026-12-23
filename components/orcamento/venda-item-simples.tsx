"use client";

import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

export type TipoItemSimples = "SERVICO" | "PRODUTO";

/** Detalhar itens, como no Conta Azul: desligado, a venda é só a descrição e o valor; ligado, abre as tabelas de itens */
export function DetalharItens({ ligado, onMudar, motivo }: { ligado: boolean; onMudar: (v: boolean) => void; motivo?: string | null }) {
  return (
    <div className="card-padded py-3 sm:py-3" title={motivo ?? undefined} data-detalhar-itens={ligado ? "1" : "0"}>
      <ToggleSwitch checked={ligado} onChange={onMudar} label="Detalhar itens" disabled={!!motivo} />
    </div>
  );
}

/** A venda sem detalhar: uma linha só, de serviço ou de produto, sem ligação com o cadastro */
export function ItemSimples({ tipo, onTipo, descricao, onDescricao, valor, onValor, erroDescricao, erroValor }: {
  tipo: TipoItemSimples; onTipo: (t: TipoItemSimples) => void;
  descricao: string; onDescricao: (v: string) => void;
  valor: number; onValor: (v: number) => void;
  erroDescricao?: string; erroValor?: string;
}) {
  return (
    <div className="card-padded" data-item-simples={tipo}>
      <FormSection title="Itens">
        <FormGrid cols={3}>
          <FormField label="Tipo" name="tipoItem" valor={tipo}
            dica="Sem detalhar, o produto não baixa estoque nem emite NF-e: para isso, ligue Detalhar itens e escolha no cadastro.">
            <Select value={tipo} onChange={(e) => onTipo(e.target.value as TipoItemSimples)} data-tipo-simples>
              <option value="SERVICO">Serviço</option>
              <option value="PRODUTO">Produto</option>
            </Select>
          </FormField>
          <FormField label="Descrição" required name="itemDescricao" valor={descricao} error={erroDescricao}>
            <Input value={descricao} onChange={(e) => onDescricao(e.target.value)} maxLength={500} data-descricao-simples />
          </FormField>
          <FormField label="Valor" required name="itemValor" valor={valor} error={erroValor}>
            <InputDinheiro valor={valor || null} onChange={(v) => onValor(Number(v ?? 0))} data-valor-simples aria-label="Valor da venda" />
          </FormField>
        </FormGrid>
      </FormSection>
    </div>
  );
}
