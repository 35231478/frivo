"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";
import { FORMAS_RECEBIMENTO, LABEL_FORMA_RECEBIMENTO, labelFormaRecebimento } from "@/lib/projetos/regras";
import type { ProjetoTela } from "@/lib/projetos/servidor";

/**
 * A aba Financeiro da obra (O-1): o valor fechado (editado no cadastro) e COMO a obra é recebida. A O-1 só guarda; o plano
 * de recebimento, as medições e o orçado × realizado × faturado × recebido entram nas fases seguintes, nesta mesma aba.
 */
export function ProjetoFinanceiro({ projeto, podeEditar }: { projeto: ProjetoTela; podeEditar: boolean }) {
  const router = useRouter();
  const [forma, setForma] = useState(projeto.formaRecebimento ?? "");
  const [obs, setObs] = useState(projeto.recebimentoObs ?? "");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  const mudou = forma !== (projeto.formaRecebimento ?? "") || obs !== (projeto.recebimentoObs ?? "");

  async function salvar() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/recebimento`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ formaRecebimento: forma || null, recebimentoObs: obs || null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o recebimento."); return; }
      toast("Recebimento salvo."); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" data-aba-financeiro>
      <section className="card p-4 space-y-1" data-bloco-valor>
        <h2 className="text-sm font-semibold text-ink">Valor fechado</h2>
        <p className="text-lg font-semibold text-ink tabular-nums" data-valor-fechado>{projeto.valorFechado === null ? "—" : formatarMoeda(projeto.valorFechado)}</p>
      </section>
      <section className="card p-4 lg:col-span-2" data-bloco-recebimento>
        <h2 className="text-sm font-semibold text-ink mb-3">Recebimento</h2>
        {podeEditar ? (
          <ErrosDoFormulario valor={erros}>
            <div ref={erros.ref} className="space-y-4">
              {erros.temErros && <ResumoDeErros />}
              <FormField label="Forma de recebimento" name="formaRecebimento">
                <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label="Forma de recebimento" className="sm:max-w-xs" data-campo-recebimento>
                  <option value="">Não definida</option>
                  {FORMAS_RECEBIMENTO.map((x) => <option key={x} value={x}>{LABEL_FORMA_RECEBIMENTO[x]}</option>)}
                </Select>
              </FormField>
              <FormField label="Observação" name="recebimentoObs">
                <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} maxLength={1000} placeholder="Ex.: 10% de entrada e o saldo por medição mensal" data-campo-recebimento-obs />
              </FormField>
              <div className="flex justify-end">
                <Button onClick={salvar} loading={salvando} disabled={!mudou} data-salvar-recebimento>Salvar</Button>
              </div>
            </div>
          </ErrosDoFormulario>
        ) : (
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-ink-muted">Forma de recebimento</dt><dd className="text-ink">{labelFormaRecebimento(projeto.formaRecebimento)}</dd></div>
            {projeto.recebimentoObs && <div><dt className="text-xs text-ink-muted">Observação</dt><dd className="text-ink whitespace-pre-line break-words">{projeto.recebimentoObs}</dd></div>}
          </dl>
        )}
      </section>
    </div>
  );
}
