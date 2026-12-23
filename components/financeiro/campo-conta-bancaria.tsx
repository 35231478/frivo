"use client";

import { FormField } from "@/components/ui/form-field";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { CONTA_OBRIGATORIA, ROTULO_CONTA, type LadoFinanceiro } from "@/lib/financeiro/conta-obrigatoria";

/**
 * A conta bancária ao informar pagamento ou recebimento, o mesmo campo nos dois lados (componente comum de
 * Contas a pagar e a receber, docs/contas-pagar/componente-comum.md). Obrigatória onde o lado liga a regra
 * (lib/financeiro/conta-obrigatoria); no lote, `vazio` é a opção "a de cada conta".
 */
export function CampoContaBancaria({ lado, valor, onChange, vazio, rotulo, erro, destacarVazia = false }: {
  lado: LadoFinanceiro;
  valor: string;
  onChange: (id: string) => void;
  /** Opção vazia: no lote, "A de cada conta" (aí o campo não é obrigatório) */
  vazio?: string;
  rotulo?: string;
  /** O erro de validação, no campo (o "Alterar conta" do lote) */
  erro?: string;
  /** Sem conta escolhida, a borda já fica vermelha ao abrir (o Informar do Conta Azul); a mensagem segue no Confirmar */
  destacarVazia?: boolean;
}) {
  const obrigatoria = CONTA_OBRIGATORIA[lado] && !vazio;
  return (
    <FormField label={rotulo ?? ROTULO_CONTA[lado]} required={obrigatoria} error={erro}>
      <SeletorCadastro
        entidade="contas-bancarias" valor={valor} onChange={(v) => onChange(v)} nome="contaBancariaId"
        className={destacarVazia && obrigatoria && !valor ? "[&_[data-busca-select]]:border-atrasado" : undefined}
        {...(obrigatoria ? { placeholder: "Escolha a conta…" } : { vazio: vazio ?? "Não informada" })}
      />
    </FormField>
  );
}
