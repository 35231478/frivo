"use client";

import { cn, formatarMoeda } from "@/lib/utils";
import type { TotaisNota } from "@/lib/nfse/totais-nota";

/**
 * Peças da NFS-e no layout do Conta Azul (emissão e visualização): blocos "Informações da Nota Fiscal", "Informações
 * do Cliente", "Informações do Serviço", "ISS – Imposto sobre Serviço" e "Impostos Retidos", com o painel "Totais da
 * nota fiscal" ao lado. Os campos são de leitura (caixa cinza com o rótulo em cima), como lá.
 */

export function BlocoNota({ titulo, extra, children, ...dados }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" {...dados}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-3 mb-4">
        <h3 className="text-base font-semibold text-ink">{titulo}</h3>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Um campo de leitura: o rótulo e o valor numa caixa cinza (vazio = "—") */
export function CampoNota({ rotulo, children, className, obrigatorio, ...dados }: {
  rotulo: string; children?: React.ReactNode; className?: string; obrigatorio?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const vazio = children == null || children === "";
  return (
    <div className={cn("min-w-0", className)} {...dados}>
      <p className="text-xs text-ink-muted mb-1">{rotulo}{obrigatorio && <span className="text-atrasado"> *</span>}</p>
      <div className="min-h-9 rounded-lg border border-surface-border bg-surface-alt/60 px-3 py-2 text-sm text-ink break-words">{vazio ? "—" : children}</div>
    </div>
  );
}

/** As duas opções lado a lado com a escolhida em destaque (só leitura): "Física / Jurídica", "Minha empresa / Meu cliente" */
export function OpcoesNota({ opcoes, valor, rotulo, ...dados }: {
  opcoes: { id: string; rotulo: string }[]; valor: string; rotulo: string;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <div className="min-w-0" {...dados}>
      <p className="text-xs text-ink-muted mb-1">{rotulo}</p>
      <div className="inline-flex rounded-lg border border-surface-border overflow-hidden" role="group" aria-label={rotulo}>
        {opcoes.map((o) => (
          <span key={o.id} aria-pressed={o.id === valor} data-opcao={o.id}
            className={cn("px-4 py-2 text-sm whitespace-nowrap", o.id === valor ? "bg-acento text-white font-medium" : "bg-surface-alt/60 text-ink-muted")}>
            {o.rotulo}
          </span>
        ))}
      </div>
    </div>
  );
}

export const TEXTO_RETENCOES_NA_FATURA = "As retenções federais (IR, PIS, COFINS, CSLL, INSS) ficam na fatura de origem.";
export const TEXTO_RETIDOS = "Retidos pelo cliente e descontados do valor a receber.";
export const TEXTO_SEM_RETIDOS = "Nenhum imposto federal retido nesta nota.";
export const OPCOES_PESSOA = [{ id: "FISICA", rotulo: "Física" }, { id: "JURIDICA", rotulo: "Jurídica" }];
export const OPCAO_ESTRANGEIRA = [{ id: "ESTRANGEIRA", rotulo: "Estrangeira" }];
export const OPCOES_RECOLHIMENTO = [{ id: "EMPRESA", rotulo: "Minha empresa" }, { id: "CLIENTE", rotulo: "Meu cliente" }];

/** O painel "Totais da nota fiscal" (à direita no desktop; embaixo no celular) */
export function TotaisDaNota({ t, titulo = "Totais da nota fiscal", semRetencoes }: {
  t: TotaisNota; titulo?: string;
  /** Nota sem fatura (ou que não vale mais): as retenções federais ficam na origem, e o painel não as estima */
  semRetencoes?: boolean;
}) {
  const linha = (rotulo: string, valor: string, o: { forte?: boolean; negativo?: boolean; dado: string }) => (
    <div className={cn("flex items-baseline justify-between gap-3 py-2.5", o.forte && "font-semibold")} data-total-nota={o.dado}>
      <span className={o.forte ? "text-ink" : "text-ink-muted"}>{rotulo}</span>
      <span className={cn("tabular-nums whitespace-nowrap", o.negativo ? "text-atrasado-texto" : "text-ink")}>{valor}</span>
    </div>
  );
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 text-sm" data-totais-nota>
      <h3 className="text-base font-semibold text-ink mb-2">{titulo}</h3>
      <div className="divide-y divide-surface-border">
        {linha("Valor total do serviço", formatarMoeda(t.valorServicos), { forte: true, dado: "servico" })}
        {t.desconto > 0 && linha("Desconto incondicionado", `−${formatarMoeda(t.desconto)}`, { dado: "desconto" })}
        {linha("ISS", formatarMoeda(t.iss), { dado: "iss" })}
        {!semRetencoes && linha("INSS", formatarMoeda(t.inss), { dado: "inss" })}
        {(!semRetencoes || t.subtraem > 0) && linha(semRetencoes ? "ISS retido pelo cliente" : "Impostos que subtraem na nota",
          // Nada a subtrair: R$ 0,00 sem sinal e sem vermelho
          `${t.subtraem > 0 ? "−" : ""}${formatarMoeda(t.subtraem)}`, { negativo: t.subtraem > 0, dado: "subtraem" })}
        {linha("Valor líquido da nota", formatarMoeda(t.liquido), { forte: true, dado: "liquido" })}
      </div>
      {semRetencoes && <p className="text-xs text-ink-muted mt-2" data-totais-sem-retencoes>{TEXTO_RETENCOES_NA_FATURA}</p>}
    </section>
  );
}
