"use client";

import { useEffect, useState } from "react";
import { cn, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { InputData } from "@/components/ui/input-data";
import { FormField, FormGrid } from "@/components/ui/form-field";
import {
  FORMAS_DA_PARCELA, MAX_PARCELAS, MIN_PARCELAS, dividirEmParcelas, motivoPlanoInvalido, rotuloNoConjunto, somaParcelas, type ParcelaPlano,
} from "@/lib/financeiro/parcelas";
import { chaveHojeBR } from "@/lib/fuso";

/** Quantidades oferecidas no seletor (o máximo aceito pelo servidor é MAX_PARCELAS) */
const QTDS = Array.from({ length: 24 - MIN_PARCELAS + 1 }, (_, i) => i + MIN_PARCELAS);

/**
 * Editor do parcelamento (Parcelar, Nova cobrança): quantidade + 1º vencimento geram as parcelas
 * mensais iguais (os centavos que sobram vão na 1ª); cada linha ainda pode ter vencimento e valor
 * ajustados. Mostra a soma × o total e o motivo quando o plano não vale (a mesma regra do servidor).
 */
export function EditorParcelas({ total, primeiroVencimento, onChange }: {
  total: number;
  /** Sugestão para o 1º vencimento (aaaa-mm-dd) — padrão: daqui a 30 dias */
  primeiroVencimento?: string | null;
  /** Plano atual e se ele vale (motivo null) */
  onChange: (plano: ParcelaPlano[], motivo: string | null) => void;
}) {
  const [qtd, setQtd] = useState(MIN_PARCELAS + 1);
  const [primeiro, setPrimeiro] = useState(primeiroVencimento || chaveHojeBR(30));
  const [plano, setPlano] = useState<ParcelaPlano[]>(() => dividirEmParcelas(total, MIN_PARCELAS + 1, primeiroVencimento || chaveHojeBR(30)));

  // Mudou quantidade, 1º vencimento ou o total: refaz as parcelas iguais
  useEffect(() => {
    if (total > 0 && primeiro) setPlano(dividirEmParcelas(total, qtd, primeiro));
  }, [total, qtd, primeiro]);

  const motivo = total > 0 ? motivoPlanoInvalido(total, plano) : "Informe o valor antes de parcelar.";
  useEffect(() => { onChange(plano, motivo); }, [plano, motivo]); // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (i: number, campo: keyof ParcelaPlano, v: string) => setPlano((p) => mudarParcela(p, i, campo, v));

  return (
    <div className="space-y-3" data-editor-parcelas>
      <FormGrid>
        <FormField label="Parcelas">
          <Select value={String(qtd)} onChange={(e) => setQtd(Number(e.target.value))} aria-label="Quantidade de parcelas" data-qtd-parcelas>
            {QTDS.map((n) => <option key={n} value={n}>{n}× de {formatarMoeda(dividirEmParcelas(total, n, primeiro)[n - 1]?.valor ?? 0)}</option>)}
          </Select>
        </FormField>
        <FormField label="1º vencimento" dica="As outras vencem no mesmo dia dos meses seguintes. Ajuste cada uma abaixo, se precisar.">
          <InputData value={primeiro} onChange={setPrimeiro} aria-label="Primeiro vencimento" />
        </FormField>
      </FormGrid>
      <TabelaParcelas plano={plano} total={total} onMudar={mudar} />
      {motivo && plano.length > 0 && <p role="alert" className="text-xs text-atrasado-texto" data-motivo-plano>{motivo}</p>}
      <p className="sr-only">Até {MAX_PARCELAS} parcelas.</p>
    </div>
  );
}

/** Troca o vencimento, o valor ou a forma de uma linha do plano */
export const mudarParcela = (p: ParcelaPlano[], i: number, campo: keyof ParcelaPlano, v: string) =>
  p.map((x, k) => (k === i ? { ...x, [campo]: campo === "valor" ? Number(v) : campo === "forma" ? v || null : v } : x));

/**
 * A tabela das parcelas: "1/3", vencimento e valor editáveis, e a soma × o total. A mesma no Parcelar e na Nova
 * receita (lá com a coluna Descrição, como no Conta Azul).
 */
export function TabelaParcelas({ plano, total, onMudar, descricao, comForma = false, comPercentual = false }: {
  plano: ParcelaPlano[];
  total: number;
  onMudar: (i: number, campo: keyof ParcelaPlano, v: string) => void;
  /** Mostra a coluna Descrição (a mesma em todas as linhas) a partir do tablet */
  descricao?: string | null;
  /** Cada parcela com a sua forma de pagamento (Nova venda); em branco, vale a da venda */
  comForma?: boolean;
  /** A parte de cada parcela no total, em % (só leitura, a partir do tablet) */
  comPercentual?: boolean;
}) {
  const soma = somaParcelas(plano);
  const bate = Math.round(soma * 100) === Math.round(total * 100);
  return (
    <div className="border border-surface-border rounded-lg overflow-hidden">
      <table className="w-full table-fixed text-sm" data-tabela-parcelas>
        <thead className="bg-surface-alt text-[11px] uppercase tracking-wider text-ink-muted">
          <tr>
            <th scope="col" className="text-left font-semibold px-1.5 sm:px-3 py-1.5 w-10 sm:w-14">Nº</th>
            <th scope="col" className="text-left font-semibold px-1.5 sm:px-3 py-1.5">Vencimento</th>
            {descricao != null && <th scope="col" className="hidden md:table-cell text-left font-semibold px-3 py-1.5">Descrição</th>}
            {comForma && <th scope="col" className="hidden sm:table-cell text-left font-semibold px-3 py-1.5 w-[13rem]">Forma</th>}
            {comPercentual && <th scope="col" className="hidden sm:table-cell text-right font-semibold px-3 py-1.5 w-[5.5rem]">Percentual</th>}
            {/* Valor estreito no celular: a data (dd/mm/aaaa) precisa caber inteira */}
            <th scope="col" className="text-right font-semibold px-1.5 sm:px-3 py-1.5 w-[6rem] sm:w-[9rem]">Valor (R$)</th>
          </tr>
        </thead>
        <tbody>
          {plano.map((p, i) => (
            <tr key={i} className="border-t border-surface-border" data-parcela-plano={i + 1}>
              <td className="px-1.5 sm:px-3 py-1 text-ink-muted tabular-nums">{rotuloNoConjunto(i + 1, plano.length)}</td>
              <td className="px-1.5 sm:px-3 py-1">
                <InputData value={p.vencimento} onChange={(v) => onMudar(i, "vencimento", v)} aria-label={`Vencimento da parcela ${i + 1}`} />
                {/* No celular a forma vai embaixo do vencimento: as duas cabem inteiras */}
                {comForma && <div className="mt-1 sm:hidden"><FormaDaParcelaCampo i={i} valor={p.forma} onMudar={onMudar} /></div>}
              </td>
              {descricao != null && <td className="hidden md:table-cell px-3 py-1 text-ink-muted truncate" data-descricao-parcela>{descricao || "—"}</td>}
              {comForma && (
                <td className="hidden sm:table-cell px-3 py-1"><FormaDaParcelaCampo i={i} valor={p.forma} onMudar={onMudar} /></td>
              )}
              {comPercentual && (
                <td className="hidden sm:table-cell px-3 py-1 text-right text-ink-muted tabular-nums" data-percentual-parcela={i + 1}>
                  {(total > 0 ? (p.valor / total) * 100 : 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
                </td>
              )}
              <td className="px-1.5 sm:px-3 py-1">
                <InputDinheiro semPrefixo valor={p.valor} onChange={(v) => onMudar(i, "valor", String(v ?? 0))} aria-label={`Valor da parcela ${i + 1}`} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-surface-border bg-surface-alt/60">
            <td colSpan={2} className="px-3 py-1.5 text-xs text-ink-muted">Soma das parcelas</td>
            {descricao != null && <td className="hidden md:table-cell" />}
            {comForma && <td className="hidden sm:table-cell" />}
            {comPercentual && <td className="hidden sm:table-cell" />}
            <td className={cn("px-1.5 sm:px-3 py-1.5 text-right font-semibold tabular-nums", bate ? "text-ink" : "text-atrasado-texto")} data-soma-parcelas>
              {formatarMoeda(soma)} <span className="block font-normal text-xs text-ink-muted">de {formatarMoeda(total)}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function FormaDaParcelaCampo({ i, valor, onMudar }: { i: number; valor?: string | null; onMudar: (i: number, campo: keyof ParcelaPlano, v: string) => void }) {
  return (
    <Select value={valor ?? ""} onChange={(e) => onMudar(i, "forma", e.target.value)} aria-label={`Forma da parcela ${i + 1}`} data-forma-parcela={i + 1}>
      <option value="">Forma da venda</option>
      {FORMAS_DA_PARCELA.map((f) => <option key={f} value={f}>{LABELS_FORMA_PAGAMENTO[f]}</option>)}
    </Select>
  );
}
