"use client";

import Link from "next/link";
import { Mail, Paperclip } from "lucide-react";
import { textoVencida, type StatusVisual } from "@/lib/financeiro-status";
import { formatarData } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";

/**
 * A linha das listas de contas a receber e a pagar no desenho do Conta Azul (docs/financeiro/diferencas-conta-azul.csv):
 * a barra vermelha da vencida (linha 11) e os ícones ao lado de "Ações" (linhas 7 e 8), no máximo dois.
 */

/**
 * A vencida: barra vermelha de 3px à esquerda, linha branca (exceção registrada em docs/design-system.md, decisão do
 * dono). É sombra interna, para não mexer na largura das colunas nem no fundo da célula presa.
 */
export const LINHA_VENCIDA = "[&>td:first-child]:shadow-[inset_3px_0_0_theme(colors.atrasado.DEFAULT)]";
export const CARTAO_VENCIDO = "shadow-[inset_3px_0_0_theme(colors.atrasado.DEFAULT)]";

/** O vencimento e, embaixo, há quantos dias venceu */
export const SEM_JUROS_HOJE = "sem juros até hoje";
export function Vencimento({ data, sv, semJuros = false }: { data: string | null; sv: StatusVisual; /** Contas a pagar: venceu sem banco aberto e o boleto ainda sai sem juros */ semJuros?: boolean }) {
  const vencida = textoVencida(sv);
  return (
    <>
      {data ? formatarData(data) : "—"}
      {vencida && <span className="block text-[11px] leading-tight text-atrasado-texto" data-venceu-ha={sv.diasAtraso}>{vencida}</span>}
      {vencida && semJuros && <span className="block text-[11px] leading-tight text-ink-muted" data-sem-juros-hoje>{SEM_JUROS_HOJE}</span>}
    </>
  );
}

export interface AnexoDaLinha { href: string; nome: string }

const ICONE = "inline-flex items-center justify-center w-7 h-7 rounded-md text-ink-muted hover:text-primary-700 hover:bg-primary-50";

/** O clipe da conta com anexo: um só abre o arquivo; mais de um abre os detalhes, onde está a lista */
export function ClipeDoAnexo({ anexos, onDetalhes }: { anexos: readonly AnexoDaLinha[]; onDetalhes: () => void }) {
  if (!anexos.length) return null;
  if (anexos.length > 1) {
    const texto = `Ver ${plural(anexos.length, "anexo", "anexos")}`;
    return <button type="button" onClick={onDetalhes} className={ICONE} title={texto} aria-label={texto} data-clipe-anexo={anexos.length}><Paperclip className="w-3.5 h-3.5" aria-hidden /></button>;
  }
  const texto = `Abrir o anexo ${anexos[0].nome}`;
  return <a href={anexos[0].href} target="_blank" rel="noreferrer" className={ICONE} title={texto} aria-label={texto} data-clipe-anexo="1"><Paperclip className="w-3.5 h-3.5" aria-hidden /></a>;
}

/** A cobrança já enviada ao cliente (o Frivo guarda o envio, não a leitura) */
export function CobrancaEnviada({ em }: { em: string }) {
  const texto = `Cobrança enviada em ${formatarData(em)}`;
  return <span className="inline-flex items-center justify-center w-7 h-7 text-ink-muted" title={texto} role="img" aria-label={texto} data-cobranca-enviada><Mail className="w-3.5 h-3.5" aria-hidden /></span>;
}

/** Um texto com link, ou o traço (Origem do lançamento, Nota fiscal) */
export function TextoOuLink({ texto, href }: { texto: string | null; href?: string | null }) {
  if (!texto) return <span className="text-ink-subtle">—</span>;
  return href
    ? <Link prefetch={false} href={href} title={texto} className="text-acento hover:underline">{texto}</Link>
    : <span className="text-ink" title={texto}>{texto}</span>;
}
