import { AlertTriangle, Gauge } from "lucide-react";
import { FormSection } from "@/components/ui/form-field";
import { formatarMoeda } from "@/lib/utils";
import type { Execucao } from "@/lib/contratos/execucao";

/**
 * O quadro "Execução do contrato" (só no contrato com órgão público ou Sistema S): o que o fiscal do contrato pergunta.
 * Só leitura: tudo vem das cobranças e das faturas.
 */
export function ExecucaoDoContrato({ e }: { e: Execucao }) {
  const pct = e.percentual == null ? null : e.percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const linhas: [string, string, string | null][] = [
    ["contratado", e.soma !== undefined ? "Valor global" : "Valor contratado", e.contratado == null ? null : formatarMoeda(e.contratado)],
    ["soma", "Soma das cobranças", e.soma ? formatarMoeda(e.soma.valor) : null],
    ["faturado", "Faturado", formatarMoeda(e.faturado)],
    ["saldo", e.encerrado ? "Saldo não executado" : "Saldo a executar", e.saldo == null ? null : formatarMoeda(e.saldo)],
    ["parcelas", "Parcelas faturadas", e.parcelas.total == null ? String(e.parcelas.faturadas) : `${e.parcelas.faturadas} de ${e.parcelas.total}`],
    ["glosa", "Glosa", e.glosa > 0 ? formatarMoeda(e.glosa) : null],
    ["retido", "Retido na fonte", e.retido > 0 ? formatarMoeda(e.retido) : null],
    ["recebido", "Recebido", formatarMoeda(e.recebido)],
    ["a-receber", "Faturado a receber", formatarMoeda(e.aReceber)],
  ];
  return (
    <FormSection title="Execução do contrato" icon={<Gauge className="w-3.5 h-3.5" />} dica="Cada parcela conta pelo valor dela: aditivo e reajuste não mudam o que já foi faturado.">
      <div className="space-y-4" data-execucao-contrato>
        {e.percentual != null && (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-label="Contrato faturado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, e.percentual)}>
              <div className="h-full rounded-full bg-acento" style={{ width: `${Math.min(100, e.percentual)}%` }} />
            </div>
            <p className="text-xs text-ink-muted" data-execucao="percentual">{pct}% do contrato faturado</p>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-8">
          {linhas.filter(([, , v]) => v != null).map(([id, rotulo, valor]) => (
            <div key={id} className="min-w-0">
              <dt className="text-xs text-ink-muted">{rotulo}</dt>
              <dd className={id === "saldo" ? "text-sm font-semibold text-ink" : "text-sm text-ink"} data-execucao={id}>{valor}</dd>
            </div>
          ))}
        </dl>
        {e.soma?.passou && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-soma-acima-do-global>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> As cobranças somam mais que o valor global. Confira o valor global em Editar.
          </p>
        )}
      </div>
    </FormSection>
  );
}
