"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatarMoeda, cn } from "@/lib/utils";
import type { TipoDesconto } from "@prisma/client";
import { ChevronDown } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { FormField, FormSection } from "@/components/ui/form-field";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { round2, type TotaisOrcamento } from "@/lib/orcamentos/calculo";
import type { Desconto } from "@/lib/orcamentos/desconto-unico";
import { lerComMilhar, lerNumeroBR } from "@/components/orcamento/itens-tabela";

export type { Desconto } from "@/lib/orcamentos/desconto-unico";

interface TotaisBlocoProps {
  /** Totais pelo cálculo único (lib/orcamentos/calculo.ts) — os mesmos que o servidor grava */
  totais: TotaisOrcamento;
  /** O desconto da venda inteira; null = registro antigo com um desconto em cada grupo (vale como está até digitar outro) */
  desconto: Desconto | null;
  onDesconto: (d: Desconto) => void;
  /** Com o campo de frete (venda ou orçamento com produto) */
  frete?: { valor: number; onChange: (v: number) => void };
  /** Alíquota de hoje pela regra da cidade (edição): quando difere da congelada neste orçamento, oferece atualizar */
  issAliquotaEmpresa?: number;
  onUsarIssEmpresa?: () => void;
  /** Onde o ISS é devido: "ISS devido em Senador Canedo/GO (município do prestador)" */
  issFrase?: string | null;
  /** "Total do orçamento" ou "Total da venda" */
  rotuloTotal?: string;
  /** Custo e margem (só para quem tem "Orçamentos › Ver custo e margem") */
  margem?: React.ReactNode;
}

const pct = (v: number) => `${String(v).replace(".", ",")}%`;

/**
 * O Valor (como no Conta Azul): um desconto só, em R$ ou %, o frete e a conta inteira numa linha, itens − desconto = total
 * líquido. A conta por grupo (serviços com ISS, produtos) abre na seta. O ISS aparece aqui (tela
 * interna); no documento do cliente vem embutido nos preços.
 */
export function TotaisBloco({
  totais: t, desconto, onDesconto, frete, issAliquotaEmpresa, onUsarIssEmpresa, issFrase, rotuloTotal = "Total do orçamento", margem,
}: TotaisBlocoProps) {
  const [aberta, setAberta] = useState(false);
  const idConta = useId();
  const issDiferente = issAliquotaEmpresa != null && issAliquotaEmpresa !== t.issAliquota;
  const outrasDespesas = round2(t.totalDespesas - (frete?.valor ?? 0));
  return (
    <div className="card-padded" data-totais-orcamento>
      <FormSection title="Valor">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <CampoDesconto valor={desconto} onChange={onDesconto} />
          {frete && (
            <div className="w-full sm:w-44">
              <FormField label="Frete" name="frete" valor={frete.valor} dica="Cobrado do cliente: entra no total, sem desconto e sem ISS, e vai preenchido na NF-e.">
                <InputDinheiro valor={frete.valor || null} onChange={(v) => frete.onChange(v ?? 0)} aria-label="Frete" data-frete />
              </FormField>
            </div>
          )}
        </div>
        {!desconto && (
          <p className="text-xs text-ink-muted" data-descontos-diferentes>
            Serviços com desconto de {formatarMoeda(t.descontoServicos)} e produtos de {formatarMoeda(t.descontoProdutos)}. Um novo desconto vale para os dois.
          </p>
        )}
        {issDiferente && onUsarIssEmpresa && (
          <p className="text-xs text-atencao-texto" data-iss-diferente>
            Este orçamento usa ISS de {pct(t.issAliquota)}; pela regra de hoje, {pct(issAliquotaEmpresa!)}.{" "}
            <button type="button" onClick={onUsarIssEmpresa} className="font-semibold underline underline-offset-2 hover:text-ink">Usar {pct(issAliquotaEmpresa!)}</button>
          </p>
        )}

        {/* A conta inteira numa linha, como no Conta Azul: Itens − Desconto (+ Frete + ISS) = Total líquido. A seta abre por grupo */}
        <div className="rounded-lg border border-surface-border bg-surface-alt" data-conta-total>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
            {/* No celular a seta fica na linha do título; a conta, embaixo */}
            <p className="flex-1 text-sm font-bold text-ink sm:flex-none">{rotuloTotal}</p>
            <dl className="order-last flex w-full sm:order-none sm:ml-auto sm:w-auto flex-wrap items-end justify-end gap-x-3 gap-y-2 text-right">
              <Parte rotulo="Itens (R$)" valor={round2(t.subtotalServicos + t.subtotalProdutos)} dado="itens" />
              <Parte sinal="−" rotulo="Desconto (R$)" valor={t.descontoTotal} dado="desconto" perda />
              {frete && <Parte sinal="+" rotulo="Frete (R$)" valor={frete.valor} dado="frete" />}
              {outrasDespesas > 0 && <Parte sinal="+" rotulo="Despesas (R$)" valor={outrasDespesas} dado="despesas" />}
              {t.valorIss > 0 && <Parte sinal="+" rotulo="ISS (R$)" valor={t.valorIss} dado="iss-total" />}
              <Parte sinal="=" rotulo="Total líquido (R$)" valor={t.totalGeral} dado="total-geral" total />
            </dl>
            <button type="button" onClick={() => setAberta((x) => !x)} aria-expanded={aberta} aria-controls={idConta} aria-label="Ver a conta por grupo" title="Ver a conta por grupo"
              className="-my-1 max-sm:-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-white hover:text-ink sm:h-9 sm:w-9" data-ver-conta-por-grupo>
              <ChevronDown className={cn("h-5 w-5 transition-transform", aberta && "rotate-180")} aria-hidden />
            </button>
          </div>
          <div id={idConta} hidden={!aberta} className="border-t border-surface-border px-4 py-3 text-sm" data-conta-por-grupo>
          <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
            <section className="space-y-2" aria-label="Serviços">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Serviços</h4>
              <Linha label="Subtotal serviços" valor={t.subtotalServicos} dado="subtotal-servicos" />
              {t.descontoServicos > 0 && <Linha label="Desconto" valor={-t.descontoServicos} dado="desconto-servicos" />}
              {t.issAliquota > 0 ? (
                <>
                  <div className="flex items-center justify-between gap-3" data-linha-iss>
                    <span className="flex items-center gap-1.5 text-ink-muted">
                      ISS ({pct(t.issAliquota)})
                      <Dica rotulo="ISS" lado="direita" texto="No documento do cliente, o ISS vem embutido nos preços dos serviços, sem linha própria." />
                    </span>
                    <span className="font-mono text-ink tabular-nums" data-valor="iss">+ {formatarMoeda(t.valorIss)}</span>
                  </div>
                  {issFrase && <p className="text-xs text-ink-subtle" data-iss-incidencia>{issFrase}</p>}
                </>
              ) : (
                <p className="flex items-center gap-1 text-xs text-ink-subtle" data-sem-iss>
                  Sem ISS <Dica rotulo="ISS" lado="direita" texto="A alíquota de ISS da empresa está em 0% (Configurações › Orçamentos). Com alíquota, o ISS entra aqui e vem embutido nos preços dos serviços no documento do cliente." />
                </p>
              )}
              <Linha label={t.issAliquota > 0 ? "Total serviços (com ISS)" : "Total serviços"} valor={t.totalServicos} bold dado="total-servicos" />
            </section>
            <section className="space-y-2" aria-label="Produtos">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Produtos</h4>
              <Linha label="Subtotal produtos" valor={t.subtotalProdutos} dado="subtotal-produtos" />
              {t.descontoProdutos > 0 && <Linha label="Desconto" valor={-t.descontoProdutos} dado="desconto-produtos" />}
              <Linha label="Total produtos" valor={t.totalProdutos} bold dado="total-produtos" />
            </section>
          </div>
          </div>
        </div>
        {margem}
      </FormSection>
    </div>
  );
}

function Parte({ rotulo, valor, sinal, dado, perda, total }: { rotulo: string; valor: number; sinal?: string; dado: string; perda?: boolean; total?: boolean }) {
  return (
    <div className="flex items-end gap-3">
      {sinal && <span className="pb-0.5 text-sm text-ink-muted" aria-hidden>{sinal}</span>}
      <div>
        <dt className="text-xs text-ink-muted">{rotulo}</dt>
        <dd className={cn("tabular-nums", total ? "text-lg font-bold leading-6 text-ink" : "text-sm font-semibold", !total && (perda ? "text-atrasado-texto" : "text-ink"))} data-valor={dado}>
          {total ? formatarMoeda(valor) : textoDesconto(valor) || "0,00"}
        </dd>
      </div>
    </div>
  );
}

/** O número do desconto como se escreve: 1.250,50 em R$; no percentual, só as casas que tem (12,5) */
const textoDesconto = (v: number, tipo: TipoDesconto = "VALOR") =>
  (!v ? "" : v.toLocaleString("pt-BR", tipo === "PERCENTUAL" ? { maximumFractionDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** O desconto da venda inteira: R$ ou %, e o número. Em branco sem desconto (ou com um desconto em cada grupo) */
function CampoDesconto({ valor, onChange }: { valor: Desconto | null; onChange: (d: Desconto) => void }) {
  const estado: Desconto = valor ?? { valor: 0, tipo: "VALOR" };
  const [texto, setTexto] = useState(textoDesconto(estado.valor, estado.tipo));
  const focado = useRef(false);
  useEffect(() => { if (!focado.current) setTexto(textoDesconto(estado.valor, estado.tipo)); }, [estado.valor, estado.tipo]);
  const limitado = estado.tipo === "PERCENTUAL" && estado.valor > 100;
  return (
    <div className="w-full sm:w-56" data-desconto-venda>
      <FormField label="Desconto" name="descontoServicos" valor={estado.valor} dica="Vale para a venda inteira, serviços e produtos.">
        <div className="flex">
          <div className="flex shrink-0 overflow-hidden rounded-l-lg border border-r-0 border-surface-border bg-white" role="group" aria-label="Tipo do desconto">
            {(["VALOR", "PERCENTUAL"] as TipoDesconto[]).map((tipo) => (
              <button key={tipo} type="button" aria-pressed={estado.tipo === tipo} onClick={() => onChange({ ...estado, tipo })} data-desconto-tipo={tipo}
                className={cn("w-10 text-xs font-semibold transition-colors", tipo === "PERCENTUAL" && "border-l border-surface-border",
                  estado.tipo === tipo ? "bg-acento text-white" : "text-ink-muted hover:bg-surface-alt")}>
                {tipo === "VALOR" ? "R$" : "%"}
              </button>
            ))}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={texto}
            placeholder={estado.tipo === "PERCENTUAL" ? "0" : "0,00"}
            aria-label="Desconto"
            onFocus={() => { focado.current = true; }}
            onBlur={() => { focado.current = false; setTexto(textoDesconto(estado.valor, estado.tipo)); }}
            onChange={(e) => {
              const v = e.target.value.replace(/[^\d.,]/g, "");
              setTexto(v);
              onChange({ ...estado, valor: Math.max(0, estado.tipo === "VALOR" ? lerComMilhar(v) : lerNumeroBR(v)) });
            }}
            data-desconto-valor
            className="h-10 w-full min-w-0 rounded-r-lg border border-surface-border bg-white px-3 text-right text-sm text-ink tabular-nums focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15"
          />
        </div>
      </FormField>
      {limitado && <p className="mt-1 text-xs text-atencao-texto">O desconto vai até 100%.</p>}
    </div>
  );
}

function Linha({ label, valor, bold, dado }: { label: string; valor: number; bold?: boolean; dado?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className={cn("text-ink-muted", bold && "font-semibold text-ink")}>{label}</span>
      <span className={cn("font-mono tabular-nums", bold ? "font-bold text-ink" : "text-ink")} data-valor={dado}>
        {valor < 0 ? `− ${formatarMoeda(-valor)}` : formatarMoeda(valor)}
      </span>
    </div>
  );
}
