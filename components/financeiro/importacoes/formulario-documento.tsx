"use client";

/**
 * IMPORTAÇÕES › Criar despesa ou Criar receita (auditoria de 23/12, linha 259): o formulário inteiro da Nova despesa e da
 * Nova receita ao lado do documento, já preenchido com o que foi lido e com a regra que casou, mais o "Pago". Salvar cria
 * a conta com o arquivo anexado; com Pago, a baixa sai em seguida, na conta e na forma escolhidas.
 */
import { useRef, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";
import type { EstadoDoLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { NovaDespesa, type DocumentoNoFormulario } from "@/components/financeiro/lancamento/nova-despesa";
import { NovaReceita } from "@/components/financeiro/lancamento/nova-receita";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import type { LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import type { DetalheFila } from "@/lib/importacoes/servidor";
import { chaveHojeBR } from "@/lib/fuso";

export function FormularioDocumento({ d, contaPadraoId, onVoltar, onCriada }: { d: DetalheFila; contaPadraoId: string | null; onVoltar: () => void; onCriada: () => void }) {
  const receita = d.tipoLancamento === "RECEITA";
  const [pago, setPago] = useState({ sim: false, dia: chaveHojeBR() });
  // O Salvar lê o que vale na hora em que a conta nasce, não o de quando a janela abriu
  const agora = useRef(pago);
  agora.current = pago;

  async function criada(id: string, e: EstadoDoLancamento) {
    const p = agora.current;
    if (p.sim && !e.parcelado && !e.repetindo) {
      const comum = { valor: e.valor, formaPagamento: e.forma || null, contaBancariaId: e.contaBancariaId || null };
      const r = await fetch(receita ? `/api/contas-receber/${id}/recebimentos` : `/api/contas-pagar/${id}/pagamentos`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(receita ? { ...comum, data: p.dia } : { ...comum, dataPagamento: p.dia }),
      }).catch(() => null);
      if (!r?.ok) {
        const erro = (await r?.json().catch(() => null))?.erro;
        toast(`A conta foi criada, mas o ${receita ? "recebimento" : "pagamento"} não entrou${erro ? `: ${erro}` : ". Informe na própria conta."}`, "erro");
      }
    }
    onCriada();
  }

  const campoPago = (e: EstadoDoLancamento) => e.parcelado || e.repetindo ? null : (
    <div className="flex flex-wrap items-end gap-4" data-campo-pago>
      <label className="inline-flex h-10 items-center gap-2 text-sm text-ink cursor-pointer">
        <input type="checkbox" checked={pago.sim} onChange={(ev) => setPago((x) => ({ ...x, sim: ev.target.checked }))} />{receita ? "Recebido" : "Pago"}
      </label>
      {pago.sim && (
        <FormField label={receita ? "Data do recebimento" : "Data do pagamento"} name={receita ? "data" : "dataPagamento"} className="w-48">
          <InputData value={pago.dia} onChange={(v) => setPago((x) => ({ ...x, dia: v || chaveHojeBR() }))} aria-label={receita ? "Data do recebimento" : "Data do pagamento"} />
        </FormField>
      )}
    </div>
  );
  const comum = {
    id: d.id, pago: campoPago, painel: { onVoltar, onCriada: criada, inteira: true, estreito: true },
    campos: {
      descricao: d.dados.descricao, valor: d.dados.valor, vencimento: d.dados.vencimento, categoriaId: d.dados.categoriaId ?? undefined,
      centroCustoId: d.regra?.centroCustoId ?? undefined, contraparteId: d.fornecedor?.id ?? d.cliente?.id ?? d.regra?.contraparteId ?? undefined,
    },
  };
  return receita
    ? <NovaReceita contaPadraoId={contaPadraoId} categoriaInicial="" importacao={{ ...comum, leitura: d.completa as LeituraReceitaCompleta | null } satisfies DocumentoNoFormulario<LeituraReceitaCompleta>} />
    : <NovaDespesa contaPadraoId={contaPadraoId} importacao={{ ...comum, leitura: d.completa as LeituraCompleta | null } satisfies DocumentoNoFormulario<LeituraCompleta>} />;
}
