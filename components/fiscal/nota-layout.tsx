"use client";

import Link from "next/link";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import type { TotaisNota } from "@/lib/nfse/totais-nota";
import { percentualIbsCbs } from "@/lib/nfse/ibscbs-valores";
import { hrefIbsCbsPadrao } from "@/lib/navegacao/configuracoes";

const rotuloIbs = (uf: number, mun: number) => `IBS destacado (estadual ${percentualIbsCbs(uf)} + municipal ${percentualIbsCbs(mun)})`;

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
export const OPCOES_PESSOA = [{ id: "FISICA", rotulo: "Física" }, { id: "JURIDICA", rotulo: "Jurídica" }];
export const OPCOES_RECOLHIMENTO = [{ id: "EMPRESA", rotulo: "Minha empresa" }, { id: "CLIENTE", rotulo: "Meu cliente" }];

/** A explicação do IBS e da CBS embaixo do painel (por fora do líquido; o valor oficial é o da Sefin Nacional) */
function TextoIbsCbs({ t }: { t: TotaisNota }) {
  const v = t.ibscbs!;
  if (v.tipo === "sem-aliquotas") {
    return (
      <p className="text-xs text-ink-muted mt-2" data-totais-ibscbs-texto="sem-aliquotas">
        A nota tem IBS e CBS (regime regular), mas faltam as alíquotas nos Dados fiscais.{" "}
        <Link href={hrefIbsCbsPadrao()} className="font-medium text-primary-700 hover:underline" data-totais-ibscbs-link>Informar alíquotas</Link>
      </p>
    );
  }
  if (v.tipo === "sefin") {
    return <p className="text-xs text-ink-muted mt-2" data-totais-ibscbs-texto="sefin">O CST {v.cst} tem regra própria de cálculo: o IBS e a CBS são os que a Sefin Nacional calcular na autorização.</p>;
  }
  const reducao = v.reducaoIbs || v.reducaoCbs
    ? ` Alíquotas com a redução da classificação (IBS ${v.reducaoIbs}%, CBS ${v.reducaoCbs}%).` : "";
  return (
    <p className="text-xs text-ink-muted mt-2" data-totais-ibscbs-texto="valores">
      Só destaque: o IBS e a CBS não entram no valor líquido, na fatura nem no boleto.{" "}
      <Dica rotulo="IBS e CBS destacados" texto={`Base: ${formatarMoeda(v.base)} (serviço − desconto − ISS).${reducao} O valor oficial é o que a Sefin Nacional calcular na autorização. Cobrar o IBS e a CBS do cliente depende da confirmação do contador.`} />
    </p>
  );
}

/** O painel "Totais da nota fiscal" (à direita no desktop; embaixo no celular) */
export function TotaisDaNota({ t, titulo = "Totais da nota fiscal", semRetencoes }: {
  t: TotaisNota; titulo?: string;
  /** Visualização da nota emitida: ela não guarda as retenções federais (ficam na fatura); o painel não as estima */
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
        {(!semRetencoes || t.subtraem > 0) && linha(semRetencoes ? "ISS retido pelo cliente" : "Impostos que subtraem na nota", `−${formatarMoeda(t.subtraem)}`, { negativo: true, dado: "subtraem" })}
        {linha("Valor líquido da nota", formatarMoeda(t.liquido), { forte: true, dado: "liquido" })}
        {t.ibscbs?.tipo === "valores" && <>
          {linha(rotuloIbs(t.ibscbs.aliquotaIbsUf, t.ibscbs.aliquotaIbsMun), formatarMoeda(t.ibscbs.ibs), { dado: "ibs" })}
          {linha(`CBS destacada (${percentualIbsCbs(t.ibscbs.aliquotaCbs)})`, formatarMoeda(t.ibscbs.cbs), { dado: "cbs" })}
        </>}
        {t.ibscbs?.tipo === "sefin" && linha("IBS e CBS", "Calculados pela Sefin", { dado: "ibscbs-sefin" })}
      </div>
      {semRetencoes && <p className="text-xs text-ink-muted mt-2" data-totais-sem-retencoes>{TEXTO_RETENCOES_NA_FATURA}</p>}
      {t.ibscbs && <TextoIbsCbs t={t} />}
    </section>
  );
}
