"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { descricaoDaParcela, numeroDaParcela, type AplicarValor, type ProximaParcela } from "@/lib/contratos/valor-contrato";
import { type Repeticao } from "@/lib/financeiro/contrato-previsao";

const AVISO_JA_GERADAS = "Parcelas já recebidas, faturadas ou com boleto emitido não mudam. A mudança fica no Histórico do contrato.";

/**
 * D2 (como no CA, "Contratos: como editar"): o valor da cobrança mudou num contrato Ativo com parcela prevista. A pergunta
 * é a do CA: vale "apenas para a parcela prevista para dd/mm/aaaa" ou "para todas as próximas parcelas do contrato".
 * Nenhuma vem marcada: quem salva escolhe.
 */
export function DialogoAplicarValor({ aberto, proxima, valorAntes, valorDepois, repeticao, referencia, salvando = false, onEscolher, onFechar }: {
  aberto: boolean;
  proxima: ProximaParcela;
  valorAntes: number;
  valorDepois: number;
  repeticao?: Repeticao | null;
  referencia?: string | null;
  salvando?: boolean;
  onEscolher: (aplicar: AplicarValor) => void;
  onFechar: () => void;
}) {
  const [escolha, setEscolha] = useState<AplicarValor | null>(null);
  const parcela = descricaoDaParcela(proxima, repeticao, referencia);
  const numero = numeroDaParcela(proxima);
  const opcoes: { valor: AplicarValor; titulo: string; dica: string }[] = [
    {
      valor: "PROXIMA",
      titulo: proxima.vencimento ? `Apenas a parcela prevista para ${formatarData(proxima.vencimento)}` : "Apenas a próxima parcela prevista",
      dica: `Só a ${parcela} passa a ${formatarMoeda(valorDepois)}. O contrato e as demais parcelas seguem com ${formatarMoeda(valorAntes)}.`,
    },
    {
      valor: "TODAS",
      titulo: "Todas as próximas parcelas do contrato",
      dica: `O contrato passa a ${formatarMoeda(valorDepois)} e as parcelas previstas acompanham${numero ? `, a partir da ${numero}` : ""}.`,
    },
  ];
  const fechar = () => { if (!salvando) { setEscolha(null); onFechar(); } };

  return (
    <Modal aberto={aberto} onFechar={fechar} tamanho="sm" titulo="Editar o valor do contrato">
      <div className="space-y-4" data-dialogo-aplicar-valor>
        <p className="text-sm text-ink">
          O valor de cada cobrança muda de <span className="font-semibold">{formatarMoeda(valorAntes)}</span> para{" "}
          <span className="font-semibold">{formatarMoeda(valorDepois)}</span>. Onde vale o valor novo?
        </p>
        <div className="space-y-2" role="radiogroup" aria-label="Onde vale o valor novo">
          {opcoes.map((o) => (
            <label key={o.valor} data-aplicar-valor={o.valor}
              className={cn("flex gap-3 items-start border rounded-lg p-3 cursor-pointer transition-colors", escolha === o.valor ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-primary-200")}>
              <input type="radio" name="aplicar-valor" value={o.valor} checked={escolha === o.valor} onChange={() => setEscolha(o.valor)} className="mt-1 accent-current" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{o.titulo}</span>
                <span className="block text-xs text-ink-muted mt-0.5">{o.dica}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-muted">{AVISO_JA_GERADAS}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={fechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" variant="primary" loading={salvando} disabled={!escolha} onClick={() => escolha && onEscolher(escolha)} data-confirmar-aplicar-valor>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
