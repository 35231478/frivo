"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Maximize2, Minimize2 } from "lucide-react";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ValorQueCabe } from "@/components/ui/valor-que-cabe";
import type { PeriodoTela } from "@/lib/periodo";
import { Dica } from "@/components/ui/dica";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";
import { AcessarOutroRelatorio } from "@/components/relatorios/acessar-outro";
import { useTelaCheia } from "@/components/relatorios/usar-tela-cheia";

/**
 * O topo de todo relatório aberto (diferenças do Conta Azul, linhas 116 a 123): o título com a estrela e o Salvar
 * filtros, a volta e "Acessar outro relatório" embaixo dele, e a Tela cheia. É filho direto do quadro do relatório: na
 * tela cheia, quem enche a tela é esse quadro (app/globals.css › data-cabecalho-relatorio), que também prende o
 * cabeçalho das colunas de cada tabela.
 */
export function CabecalhoRelatorio({ id, icone, titulo, sub, ajuda, acoes, semVolta, semSalvar }: {
  /** O id no catálogo (lib/financeiro/relatorios): a estrela e o "Acessar outro relatório" */
  id: string;
  icone: ReactNode; titulo: string;
  /** Uma linha curta embaixo do título (menos de 110 caracteres) */
  sub?: ReactNode;
  /** O texto da ⓘ do título */
  ajuda?: string;
  /** Botões do relatório que já ficavam no topo */
  acoes?: ReactNode;
  /** A tela é item do menu (Inadimplentes): sem o link de volta para Relatórios */
  semVolta?: boolean;
  /** O endereço da tela não é o do catálogo (Cumprimento de prazos): sem o Salvar filtros, que não teria o que guardar */
  semSalvar?: boolean;
}) {
  const topo = useRef<HTMLDivElement>(null);
  // A página Relatórios é do Financeiro: quem só vê o estoque (o almoxarife) caía em Sem permissão ao voltar
  const { permissoes, podeVer } = usePermissoes();
  const volta = !permissoes || podeVer("financeiro") ? { href: URL_RELATORIOS, rotulo: "Relatórios" } : podeVer("estoque") ? { href: "/estoque", rotulo: "Situação de estoque" } : null;
  const { cheia, alternar } = useTelaCheia(() => topo.current?.parentElement ?? null);
  useEffect(() => {
    const quadro = topo.current?.parentElement;
    if (!cheia || !quadro) return;
    const atributos = { role: "dialog", "aria-modal": "true", "aria-label": titulo };
    for (const [k, v] of Object.entries(atributos)) quadro.setAttribute(k, v);
    return () => { for (const k of Object.keys(atributos)) quadro.removeAttribute(k); };
  }, [cheia, titulo]);
  return (
    <div ref={topo} className="flex items-start justify-between gap-3 flex-wrap" data-cabecalho-relatorio={cheia ? "tela-cheia" : "pagina"}>
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2 bg-surface-alt rounded-lg max-sm:hidden">{icone}</div>
        <div className="min-w-0">
          <TituloComEstrela id={id} nome={titulo} salvar={!semSalvar}>
            <h1 className="page-title flex items-center gap-2">{titulo}{ajuda && <Dica texto={ajuda} />}</h1>
          </TituloComEstrela>
          {sub && <p className="text-sm text-ink-muted">{sub}</p>}
          <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm mt-1 print:hidden">
            {!semVolta && volta && (
              <Link prefetch={false} href={volta.href} className="inline-flex items-center gap-1 text-primary-700 hover:underline" data-voltar-relatorios>
                <ArrowLeft className="w-4 h-4" aria-hidden /> {volta.rotulo}
              </Link>
            )}
            {volta?.href === URL_RELATORIOS && <AcessarOutroRelatorio atual={id} />}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap print:hidden">
        {acoes}
        <button type="button" onClick={alternar} aria-pressed={cheia} aria-label={cheia ? "Sair da tela cheia" : "Tela cheia"} title={cheia ? "Sair da tela cheia" : "Tela cheia"}
          className="p-2 rounded-lg text-primary-700 hover:bg-surface-alt" data-tela-cheia>
          {cheia ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}

/** Troca parâmetros da URL da tela (null ou "" tira) e navega */
export function useNavegarRelatorio(base: string) {
  const router = useRouter();
  const sp = useSearchParams();
  return (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    q.delete("pagina"); // outro filtro: volta para a primeira página da lista
    const s = q.toString();
    router.push(`${base}${s ? `?${s}` : ""}`);
  };
}

/** O período da tela como parâmetros da URL (para o Exportar levar o mesmo) */
export const paramsDoPeriodo = (p: PeriodoTela) => ({
  mes: p.mes, de: p.de, ate: p.ate, periodo: p.tipo === "mes" || p.tipo === "intervalo" ? null : p.tipo, ref: p.ref ?? null,
});

/** Um cartão do resumo */
export function CartaoResumo({ rotulo, valor, sub, forte, ativo, onClick, ...dados }: {
  rotulo: string; valor: string; sub?: string; forte?: boolean; ativo?: boolean; onClick?: () => void; [k: `data-${string}`]: string;
}) {
  const corpo = (
    <>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={`text-lg font-semibold tabular-nums ${forte ? "text-acento" : "text-ink"}`}><ValorQueCabe texto={valor} /></p>
      {sub && <p className="text-xs text-ink-muted">{sub}</p>}
    </>
  );
  if (!onClick) return <div className="card px-4 py-3" {...dados}>{corpo}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={!!ativo} {...dados}
      className={`card px-4 py-3 text-left transition-colors hover:bg-surface-alt/50 ${ativo ? "ring-2 ring-acento" : ""}`}>
      {corpo}
    </button>
  );
}
