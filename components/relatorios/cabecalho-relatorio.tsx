"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Maximize2, Minimize2, MoreHorizontal } from "lucide-react";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { URL_SITUACAO_ORCAMENTOS } from "@/lib/financeiro/situacao-orcamentos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useVoltaDosRelatorios } from "@/components/relatorios/volta-relatorios";
import { ValorQueCabe } from "@/components/ui/valor-que-cabe";
import type { PeriodoTela } from "@/lib/periodo";
import { Dica } from "@/components/ui/dica";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";
import { AcessarOutroRelatorio } from "@/components/relatorios/acessar-outro";
import { cn } from "@/lib/utils";
import { useTelaCheia } from "@/components/relatorios/usar-tela-cheia";

/**
 * O topo do relatório no celular: a volta, o título e os três pontos. Salvar filtros, Acessar outro relatório, Exportar e
 * os outros botões ficam recolhidos até tocar nos três pontos: abertos, eram quatro linhas antes do primeiro número.
 */
export const RECOLHIDO = "max-md:hidden";
/** Esconde também o Editar e o Salvar filtros, que moram ao lado do título */
export const TITULO_RECOLHIDO = "max-md:[&_[data-acoes-titulo]]:hidden";
/** Quem vê só o estoque (o almoxarife) não abre nenhuma lista de relatórios: volta à Situação de estoque. O vendedor, à de orçamentos */
function useVoltaDoRelatorio(): { href: string; rotulo: string } | null {
  const { podeVer } = usePermissoes();
  const lista = useVoltaDosRelatorios();
  const caminho = usePathname();
  if (lista !== URL_RELATORIOS && caminho === URL_SITUACAO_ORCAMENTOS) return { href: "/orcamentos", rotulo: "Orçamentos" };
  if (lista) return { href: lista, rotulo: "Relatórios" };
  return podeVer("estoque") ? { href: "/estoque", rotulo: "Situação de estoque" } : null;
}
export function VoltaDoRelatorio() {
  const volta = useVoltaDoRelatorio();
  if (!volta) return null;
  return (
    <Link prefetch={false} href={volta.href} aria-label={volta.rotulo === "Relatórios" ? "Voltar aos relatórios" : `Voltar a ${volta.rotulo}`} className="md:hidden alvo-44 shrink-0 p-1 -ml-1 text-ink-muted print:hidden" data-voltar-celular>
      <ArrowLeft className="w-5 h-5" aria-hidden />
    </Link>
  );
}
export function MaisDoRelatorio({ aberto, alternar }: { aberto: boolean; alternar: () => void }) {
  return (
    <button type="button" onClick={alternar} aria-expanded={aberto} aria-label="Mais opções" title="Mais opções" data-mais-do-relatorio
      className="md:hidden shrink-0 inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border border-surface-border bg-white text-ink print:hidden">
      <MoreHorizontal className="w-4 h-4" aria-hidden />
    </button>
  );
}

/**
 * O topo de todo relatório aberto (diferenças do Conta Azul, linhas 116 a 123): o título com a estrela e o Salvar
 * filtros, a volta e "Acessar outro relatório" embaixo dele, e a Tela cheia. É filho direto do quadro do relatório: na
 * tela cheia, quem enche a tela é esse quadro (app/globals.css › data-cabecalho-relatorio), que também prende o
 * cabeçalho das colunas de cada tabela.
 */
export function CabecalhoRelatorio({ id, icone, titulo, sub, ajuda, acoes, semVolta, semSalvar, cartaoUnico = !icone, compacto }: {
  /** O id no catálogo (lib/financeiro/relatorios): a estrela e o "Acessar outro relatório" */
  id: string;
  /** Só nos relatórios do operacional; no financeiro o título vem sozinho, como no Conta Azul */
  icone?: ReactNode; titulo: string;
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
  /**
   * O quadro do relatório vira um cartão só: título, filtros, quadros e tabelas (app/globals.css › data-cartao-unico).
   * Desligado nos relatórios do operacional e nas telas que são item do menu, com o título fora do cartão
   */
  cartaoUnico?: boolean;
  /** No computador, os links ficam na linha do texto do título ou, sem texto, na do próprio título */
  compacto?: boolean;
}) {
  const topo = useRef<HTMLDivElement>(null);
  const volta = useVoltaDoRelatorio();
  const { cheia, alternar } = useTelaCheia(() => topo.current?.parentElement ?? null);
  const [mais, setMais] = useState(false);
  useEffect(() => {
    const quadro = topo.current?.parentElement;
    if (!cheia || !quadro) return;
    const atributos = { role: "dialog", "aria-modal": "true", "aria-label": titulo };
    for (const [k, v] of Object.entries(atributos)) quadro.setAttribute(k, v);
    return () => { for (const k of Object.keys(atributos)) quadro.removeAttribute(k); };
  }, [cheia, titulo]);
  return (
    <div ref={topo} className="flex items-start justify-between gap-3 flex-wrap max-md:gap-2" data-cabecalho-relatorio={cheia ? "tela-cheia" : "pagina"} data-cartao-unico={cartaoUnico ? "" : undefined}>
      <div className={cn("flex items-start gap-3 max-md:gap-2 max-md:items-center min-w-0 max-md:w-full", compacto && "md:flex-1 md:basis-[30rem]", !mais && TITULO_RECOLHIDO)}>
        {!semVolta && <VoltaDoRelatorio />}
        {icone && <div className="p-2 bg-surface-alt rounded-lg max-sm:hidden">{icone}</div>}
        <div className={cn("min-w-0 max-md:flex-1", compacto && !sub && "md:flex md:flex-wrap md:items-center md:gap-x-4")}>
          <div className="min-w-0">
            <TituloComEstrela id={id} nome={titulo} salvar={!semSalvar}>
              <h1 className="page-title flex items-center gap-2">{titulo}{ajuda && <Dica texto={ajuda} />}</h1>
            </TituloComEstrela>
          </div>
          <div className={cn(compacto && sub && "md:flex md:flex-wrap md:items-center md:gap-x-4")}>
          {sub && <p className="text-sm text-ink-muted">{sub}</p>}
          <div className={cn("flex items-center gap-x-4 gap-y-1 flex-wrap text-sm mt-1 print:hidden", compacto && "md:mt-0", !mais && RECOLHIDO)}>
            {!semVolta && volta && (
              <Link prefetch={false} href={volta.href} className="max-md:hidden inline-flex items-center gap-1 text-primary-700 hover:underline" data-voltar-relatorios>
                <ArrowLeft className="w-4 h-4" aria-hidden /> {volta.rotulo}
              </Link>
            )}
            {volta?.href === URL_RELATORIOS && <AcessarOutroRelatorio atual={id} />}
          </div>
          </div>
        </div>
        <MaisDoRelatorio aberto={mais} alternar={() => setMais((v) => !v)} />
      </div>
      <div className={cn("flex items-center gap-2 flex-wrap print:hidden", !mais && RECOLHIDO)} data-acoes-relatorio>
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
export function CartaoResumo({ rotulo, valor, sub, dica, forte, ativo, onClick, ...dados }: {
  rotulo: string; valor: string; sub?: string; /** A conta do número, na ⓘ (só no cartão que não é botão) */ dica?: string; forte?: boolean; ativo?: boolean; onClick?: () => void; [k: `data-${string}`]: string;
}) {
  const corpo = (
    <>
      <p className="flex items-center gap-1 text-xs text-ink-muted">{rotulo}{dica && !onClick && <Dica rotulo={rotulo} texto={dica} />}</p>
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
