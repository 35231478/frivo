"use client";

import { useEffect, useState } from "react";
import { cn, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { numeroDigitado } from "@/lib/forms/erros";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { dividirEmParcelas, MIN_PARCELAS, rotuloNoConjunto, somaParcelas } from "@/lib/financeiro/parcelas";
import {
  MAX_PARCELAS_RENEGOCIACAO, percentualDaParcela, redistribuirDepois, valorDaParcela, valorDoPercentual, type ParcelaRenegociada,
} from "@/lib/financeiro/renegociacao";

const QTDS = Array.from({ length: MAX_PARCELAS_RENEGOCIACAO - MIN_PARCELAS + 1 }, (_, i) => i + MIN_PARCELAS);
/** As colunas do computador; abaixo disso, cada parcela é um cartão com os rótulos */
const GRADE = "xl:grid xl:grid-cols-[2.5rem_8.5rem_4.5rem_6.5rem_5.5rem_5.5rem_5.5rem_6.5rem_7.5rem_7.5rem_minmax(6.5rem,1fr)] xl:gap-2 xl:items-center";
const CABECALHO = ["Nº", "Vencimento", "%", "Valor (R$)", "Juros (R$)", "Multa (R$)", "Desconto (R$)", "A receber", "Forma", "Conta", "Descrição"];

/** As parcelas iguais de novo, sem perder o que cada uma já tinha de próprio (a data só muda se `datas`) */
export function refazerParcelas(atual: ParcelaRenegociada[], total: number, qtd: number, primeiro: string, datas: boolean): ParcelaRenegociada[] {
  return dividirEmParcelas(total, qtd, primeiro).map((p, i) => ({ ...atual[i], ...p, vencimento: !datas && atual[i] ? atual[i].vencimento : p.vencimento }));
}

/** O percentual digitado vale ao sair do campo (a cada tecla, as outras parcelas mudariam no meio da digitação) */
function CampoPercentual({ valor, onChange, rotulo }: { valor: number; onChange: (v: number) => void; rotulo: string }) {
  const textoDe = (n: number) => String(n).replace(".", ",");
  const [texto, setTexto] = useState(textoDe(valor));
  useEffect(() => { setTexto(textoDe(valor)); }, [valor]);
  return (
    <Input type="text" inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label={rotulo} className="text-right tabular-nums"
      onBlur={() => { const n = numeroDigitado(texto) ?? 0; if (n > 0 && n <= 100 && n !== valor) onChange(n); else setTexto(textoDe(valor)); }} />
  );
}

/**
 * As parcelas da renegociação, como no Conta Azul: quantidade (até 60) e 1º vencimento montam as parcelas iguais, e cada
 * uma tem o seu percentual ou valor, juros, multa, desconto, forma, conta e descrição.
 */
export function ParcelasDaRenegociacao({ total, plano, onChange, qtd, onQtd, primeiro, onPrimeiro, contas }: {
  total: number; plano: ParcelaRenegociada[]; onChange: (p: ParcelaRenegociada[]) => void;
  qtd: number; onQtd: (n: number) => void; primeiro: string; onPrimeiro: (d: string) => void;
  contas: { id: string; nome: string }[];
}) {
  const mudar = (i: number, p: Partial<ParcelaRenegociada>) => onChange(plano.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const soma = somaParcelas(plano);
  const aReceber = somaParcelas(plano.map((p) => ({ valor: valorDaParcela(p) })));
  const bate = Math.round(soma * 100) === Math.round(total * 100);
  return (
    <div className="space-y-3" data-editor-parcelas>
      <FormGrid>
        <FormField label="Parcelas">
          <Select value={String(qtd)} onChange={(e) => onQtd(Number(e.target.value))} aria-label="Quantidade de parcelas" data-qtd-parcelas>
            {QTDS.map((n) => <option key={n} value={n}>{n}x de {formatarMoeda(dividirEmParcelas(total, n, primeiro)[n - 1]?.valor ?? 0)}</option>)}
          </Select>
        </FormField>
        <FormField label="1º vencimento" dica="As outras vencem no mesmo dia dos meses seguintes.">
          <InputData value={primeiro} onChange={onPrimeiro} aria-label="Primeiro vencimento" />
        </FormField>
      </FormGrid>
      <div className="border border-surface-border rounded-lg bg-white" data-tabela-parcelas>
        <div className={cn("hidden px-3 py-2 bg-surface-alt text-xs font-semibold text-ink-muted rounded-t-lg", GRADE)} aria-hidden>
          {CABECALHO.map((c, i) => <span key={c} className={cn(i >= 2 && i <= 7 && "text-right")}>{c}</span>)}
        </div>
        {plano.map((p, i) => {
          const n = i + 1;
          const campo = (rotulo: string, el: React.ReactNode, classe?: string) => (
            <label className={cn("block min-w-0", classe)}><span className="block text-xs text-ink-muted mb-1 xl:hidden">{rotulo}</span>{el}</label>
          );
          const dinheiro = (k: "juros" | "multa" | "desconto", rotulo: string) => campo(`${rotulo} (R$)`,
            <InputDinheiro semPrefixo valor={p[k] || null} onChange={(v) => mudar(i, { [k]: v ?? 0 })} aria-label={`${rotulo} da parcela ${n}`} />);
          return (
            <div key={i} className={cn("grid grid-cols-2 sm:grid-cols-4 gap-3 px-3 py-3 xl:py-1.5 border-t border-surface-border first:border-t-0", GRADE)} data-parcela-plano={n}>
              <p className="col-span-2 sm:col-span-4 xl:col-span-1 text-sm font-semibold xl:font-normal text-ink xl:text-ink-muted tabular-nums"><span className="xl:hidden">Parcela </span>{rotuloNoConjunto(n, plano.length)}</p>
              {campo("Vencimento", <InputData value={p.vencimento} onChange={(v) => mudar(i, { vencimento: v })} aria-label={`Vencimento da parcela ${n}`} />, "col-span-2 sm:col-span-1")}
              {campo("% do total", <CampoPercentual valor={percentualDaParcela(p.valor, total)} rotulo={`Percentual da parcela ${n}`} onChange={(v) => onChange(redistribuirDepois(plano, i, valorDoPercentual(v, total), total))} />)}
              {campo("Valor (R$)", <InputDinheiro semPrefixo valor={p.valor} onChange={(v) => mudar(i, { valor: v ?? 0 })} aria-label={`Valor da parcela ${n}`}
                onBlur={() => { if (p.valor > 0 && !bate) onChange(redistribuirDepois(plano, i, p.valor, total)); }} />)}
              {dinheiro("juros", "Juros")}
              {dinheiro("multa", "Multa")}
              {dinheiro("desconto", "Desconto")}
              <p className="xl:text-right text-sm font-semibold text-ink tabular-nums self-end xl:self-center pb-2 xl:pb-0" data-liquido-parcela={n}>
                <span className="block text-xs font-normal text-ink-muted mb-1 xl:hidden">A receber</span>{formatarMoeda(valorDaParcela(p))}
              </p>
              {campo("Forma", (
                <Select value={p.formaPagamento ?? ""} onChange={(e) => mudar(i, { formaPagamento: e.target.value || null })} aria-label={`Forma da parcela ${n}`}>
                  <option value="">A mesma</option>
                  {Object.entries(LABELS_FORMA_PAGAMENTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              ))}
              {campo("Conta", (
                <Select value={p.contaBancariaId ?? ""} onChange={(e) => mudar(i, { contaBancariaId: e.target.value || null })} aria-label={`Conta da parcela ${n}`}>
                  <option value="">A mesma</option>
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              ))}
              {campo("Descrição", <Input value={p.descricao ?? ""} maxLength={400} placeholder="A mesma" onChange={(e) => mudar(i, { descricao: e.target.value })} aria-label={`Descrição da parcela ${n}`} />, "col-span-2 sm:col-span-4 xl:col-span-1")}
            </div>
          );
        })}
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-t border-surface-border bg-surface-alt rounded-b-lg text-sm">
          <span className="text-ink-muted">Soma das parcelas</span>
          <span className={cn("font-semibold tabular-nums", bate ? "text-ink" : "text-atrasado-texto")} data-soma-parcelas>{formatarMoeda(soma)}{!bate && ` de ${formatarMoeda(total)}`}{bate && aReceber !== soma && ` · a receber ${formatarMoeda(aReceber)}`}</span>
        </div>
      </div>
    </div>
  );
}
