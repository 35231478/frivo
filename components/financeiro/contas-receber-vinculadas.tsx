"use client";

import { useMemo, type MouseEvent } from "react";
import Link from "next/link";
import { ExternalLink, Receipt } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { situacaoNaTela, statusVisualReceber, textoVencida } from "@/lib/financeiro-status";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { recebidaEmParte, rotuloParcela, saldoDaConta } from "@/lib/financeiro/parcelas";
import { DetalheContaReceber } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";

export interface ContaVinculada {
  id: string; numero: string; valor: number; status: string; dataVencimento: Date | string | null;
  /** Baixa parcial e parcela (opcionais: telas antigas mandam só o básico) */
  valorRecebido?: number; parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Contratos PR3: "Parcela X de N" do contrato (derivado no servidor) */
  rotulo?: string | null;
  /** Vem de uma fatura: a vencida aparece como vencida mesmo sem a nota */
  faturada?: boolean;
}

/**
 * "Conta a receber: CR-… (valor · situação)" com Abrir — o outro lado do vínculo da conta com a origem
 * (orçamento, medição, OS, contrato). Sem conta, não aparece. `podeAbrir` = permissão de Contas a Receber.
 *
 * "Abrir" abre o MESMO painel "Detalhes da receita" da lista de Contas a receber, aqui mesmo, por cima da página
 * (com `?conta=` no endereço: o voltar fecha e a pessoa continua na OS). Ctrl/⌘ + clique (ou o botão do meio) segue
 * o link da lista, numa aba nova. Só abre as contas desta lista (`aceitar`): um `?conta=` de outra tela não abre aqui.
 */
/** O link leva à página que já está aberta (mesmo caminho; a busca, como ?aba= e ?conta=, não conta)? */
export function linkParaEstaPagina(href: string, atual: string): boolean {
  try {
    const [a, b] = [new URL(href, atual), new URL(atual)];
    return a.origin === b.origin && a.pathname.replace(/\/$/, "") === b.pathname.replace(/\/$/, "");
  } catch { return false; }
}

export function ContasReceberVinculadas({ contas, podeAbrir, className, variante = "vinculo" }: {
  contas: ContaVinculada[]; podeAbrir: boolean; className?: string;
  /** "lista": as cobranças do contrato, uma linha cada (parcela, vencimento, situação e valor à direita); a linha abre */
  variante?: "vinculo" | "lista";
}) {
  const ids = useMemo(() => new Set(contas.map((c) => c.id)), [contas]);
  // O painel troca de conta por dentro (parcela → lançamento, renegociação): depois de aberto, aceita a que vier
  const { id, abrir, fechar, painel, abrirPainel, fecharPainel } = useDetalheNaUrl({ aceitar: (x) => podeAbrir && ids.has(x) });
  const aoClicar = (e: MouseEvent<HTMLAnchorElement>, contaId: string) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    abrir(contaId);
  };
  // O painel mostra de onde a conta veio (Orçamento, OS, Contrato…). O link para a página em que a pessoa já está (a OS
  // aberta, o contrato aberto) não tem para onde ir: fecha o painel e ela continua ali. Os outros links seguem normais.
  // O clique sobe pela árvore do React, mesmo com o painel num portal.
  const aoClicarNoPainel = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (linkParaEstaPagina(a.href, window.location.href)) { e.preventDefault(); fechar(); }
  };
  if (!contas.length) return null;
  return (
    <div className={cn(variante === "vinculo" && "space-y-2", className)} data-contas-vinculadas={variante}>
      {variante === "lista" && (
        <ul className="divide-y divide-surface-linha border-y border-surface-border text-sm" data-lista-cobrancas>
          {contas.map((c) => {
            const sv = statusVisualReceber(c.status, c.dataVencimento, undefined, c.faturada);
            const linha = (
              <>
                <span className="min-w-0 font-medium text-ink" data-parcela-contrato>{c.rotulo ?? rotuloParcela(c) ?? "Cobrança"}</span>
                <span className="order-2 text-right font-semibold tabular-nums text-ink sm:order-5">{formatarMoeda(c.valor)}</span>
                <span className="order-3 min-w-0 text-xs text-ink-muted sm:order-2 sm:text-sm">
                  {c.dataVencimento ? `Vencimento ${formatarData(c.dataVencimento)}` : "Sem vencimento"}
                  {recebidaEmParte({ valor: c.valor, valorRecebido: c.valorRecebido, status: c.status }) && (
                    <span className="block" data-vinculada-parcial>Recebido {formatarMoeda(c.valorRecebido ?? 0)}, falta {formatarMoeda(saldoDaConta({ valor: c.valor, valorRecebido: c.valorRecebido, status: c.status }))}</span>
                  )}
                </span>
                <span className="hidden text-ink-muted sm:order-3 sm:block font-mono text-[12px]">{c.numero}</span>
                <span className="order-4 justify-self-end sm:justify-self-start"><span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", sv.classe)}>{sv.label}</span></span>
              </>
            );
            const classe = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-2 py-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_8rem]";
            return (
              <li key={c.id} data-conta-vinculada={c.id}>
                {podeAbrir
                  ? <Link href={hrefContaReceber(c.id)} onClick={(e) => aoClicar(e, c.id)} className={cn(classe, PLANILHA.linhaHover, PLANILHA.linhaAbre)} data-abrir-conta={c.id}>{linha}</Link>
                  : <div className={classe}>{linha}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {variante === "vinculo" && contas.map((c) => {
        const sv = situacaoNaTela(statusVisualReceber(c.status, c.dataVencimento, undefined, c.faturada));
        return (
          <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-conta-vinculada={c.id}>
            <Receipt className="w-4 h-4 text-acento shrink-0" aria-hidden />
            <p className="text-sm text-ink">
              {c.rotulo ? <span data-parcela-contrato>{c.rotulo}:</span> : rotuloParcela(c) ? <>{rotuloParcela(c)}:</> : <>Conta a receber:</>} <strong className="font-mono">{c.numero}</strong>{" "}
              <span className="text-ink-muted">({formatarMoeda(c.valor)} · </span>
              <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", sv.classe)}>{sv.label}</span>
              {textoVencida(sv) && <span className="text-xs text-atrasado-texto" data-venceu-ha={sv.diasAtraso}> {textoVencida(sv)}</span>}
              {recebidaEmParte({ valor: c.valor, valorRecebido: c.valorRecebido, status: c.status }) && (
                <span className="text-ink-muted" data-vinculada-parcial> · recebido {formatarMoeda(c.valorRecebido ?? 0)}, falta {formatarMoeda(saldoDaConta({ valor: c.valor, valorRecebido: c.valorRecebido, status: c.status }))}</span>
              )}
              <span className="text-ink-muted">)</span>
            </p>
            {podeAbrir && (
              <Link href={hrefContaReceber(c.id)} onClick={(e) => aoClicar(e, c.id)} className="btn-secondary inline-flex items-center gap-1.5 text-sm sm:ml-auto" data-abrir-conta={c.id}>
                Abrir <ExternalLink className="w-3.5 h-3.5" aria-hidden />
              </Link>
            )}
          </div>
        );
      })}
      {/* Montado só aberto: a página da OS não busca nada do painel enquanto ninguém abre */}
      {podeAbrir && id && (
        <div onClickCapture={aoClicarNoPainel} className="contents" data-painel-conta-vinculada>
          <DetalheContaReceber id={id} onFechar={fechar} onAbrirConta={abrir} painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} />
        </div>
      )}
    </div>
  );
}
