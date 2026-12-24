"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ParamsUrl } from "@/lib/listagem";
import { Dica } from "@/components/ui/dica";
import { PaginacaoUrl } from "@/components/listagem/lista-url";
import { TabelaCumprimento } from "@/components/prazos/tabela-cumprimento";
import { SemResultado } from "@/components/ui/sem-dado";
import { AJUDA_PRAZO, comViolacao, LEGENDA_ESTADO, medidos, PRAZOS, ROTULO_SITUACAO_PRAZO, SEM_PRAZO_DEFINIDO, SITUACOES_A_PARTE, SITUACOES_CARTAO, textoDaContagem, textoPercentual, type PrazoRelatado, type SituacaoPrazoRelatado } from "@/lib/prazos/cumprimento";
import { hrefLista, hrefPdfDoCliente } from "@/lib/relatorios-operacional/abas";
import type { PainelPrazos } from "@/lib/relatorios-operacional/prazos-server";
import { TITULO_PRAZO } from "@/lib/relatorios-operacional/tabelas";
import { BarrasDistribuicao } from "./pecas";

/** O painel com a página da tabela já recortada no servidor */
export type PainelPrazosNaTela = PainelPrazos & { total: number; pagina: number };

const n = (v: number) => v.toLocaleString("pt-BR");
const COR: Partial<Record<SituacaoPrazoRelatado, string>> = { EM_RISCO: "text-atencao-texto", VIOLADO: "text-atrasado-texto", CONCLUIDO: "text-ok-texto", CONCLUIDO_VIOLADO: "text-atrasado-texto" };

function QuadroPrazo({ prazo, painel, sp }: { prazo: PrazoRelatado; painel: PainelPrazos; sp: ParamsUrl }) {
  const s = painel.situacoes[prazo], conta = painel.resumo[prazo], motivos = painel.motivos[prazo];
  const violados = comViolacao(s);
  const href = (r: { sit?: string; motivo?: string }) => hrefLista("prazos", sp, { lista: "prazos", prazo, ...r });
  const vazio = Object.values(s).every((v) => v === 0);
  const comDado = SITUACOES_CARTAO.filter((c) => s[c] > 0);
  return (
    <section className="card p-4 min-w-0" data-quadro-prazo={prazo}>
      <div className={cn("flex items-start justify-between gap-3", !vazio && "mb-3")}>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1">{TITULO_PRAZO[prazo]}<Dica texto={AJUDA_PRAZO[prazo]} rotulo={TITULO_PRAZO[prazo]} /></h2>
          <p className="text-xs text-ink-muted" data-detalhe>{vazio ? "Nenhum prazo no período." : textoDaContagem(conta)}</p>
        </div>
        {vazio ? null : medidos(conta) > 0
          ? <Link href={href({ sit: "MEDIDOS" })} prefetch={false} aria-label={`${TITULO_PRAZO[prazo]}: ${textoPercentual(conta)} de cumprimento. Abrir a lista`} className="font-display text-2xl font-semibold tabular-nums text-acento hover:underline shrink-0" data-percentual>{textoPercentual(conta)}</Link>
          : <span className="font-display text-2xl font-semibold text-ink-subtle shrink-0" data-percentual>{textoPercentual(conta)}</span>}
      </div>
      {!vazio && (
        <div className="space-y-4">
          <div>
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2" aria-label={`Situação: ${TITULO_PRAZO[prazo]}`}>
              {SITUACOES_CARTAO.map((c) => {
                const corpo = (
                  <>
                    <span className="block text-[11px] leading-tight text-ink-muted">{ROTULO_SITUACAO_PRAZO[c]}</span>
                    <span className={cn("mt-1 block font-display text-xl font-semibold tabular-nums leading-tight", s[c] ? COR[c] ?? "text-ink" : "text-ink-subtle")} data-valor>{n(s[c])}</span>
                  </>
                );
                const classe = "block h-full rounded-lg border border-surface-border px-3 py-2";
                return (
                  <li key={c} data-situacao-prazo={c}>
                    {s[c] ? <Link href={href({ sit: c })} prefetch={false} aria-label={`${ROTULO_SITUACAO_PRAZO[c]}: ${s[c]}. Abrir a lista`} className={cn(classe, "hover:border-acento/40 hover:bg-acento-claro/30")}>{corpo}</Link> : <span className={classe}>{corpo}</span>}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs empty:hidden">
              {SITUACOES_A_PARTE.map((c) => s[c] > 0 && (
                <span key={c} className="inline-flex items-center gap-1" data-situacao-prazo={c}>
                  <Link href={href({ sit: c })} prefetch={false} className="text-acento hover:underline tabular-nums">{ROTULO_SITUACAO_PRAZO[c]}: <span data-valor>{n(s[c])}</span></Link>
                  <Dica texto={LEGENDA_ESTADO[c]} rotulo={ROTULO_SITUACAO_PRAZO[c]} />
                </span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4">
            {/* No celular os quadros de cima já dizem o mesmo */}
            {comDado.length > 0 && <div className="hidden lg:block" data-grafico-situacao={prazo}>
              <h3 className="text-xs font-semibold text-ink mb-1.5">Situação do prazo</h3>
              <BarrasDistribuicao rotulo={`Situação do prazo: ${TITULO_PRAZO[prazo]}`} total={comDado.reduce((x, c) => x + s[c], 0)}
                itens={comDado.map((c) => ({ id: c, nome: ROTULO_SITUACAO_PRAZO[c], texto: ROTULO_SITUACAO_PRAZO[c], quantas: s[c], href: href({ sit: c }) }))} />
            </div>}
            <div data-motivos={prazo}>
              <h3 className="text-xs font-semibold text-ink mb-1.5 flex items-center gap-1">Motivos de violação<Dica texto="O motivo gravado em Justificar atraso, na OS. Inclui os por causa do cliente. Os 10 mais frequentes." rotulo="Motivos de violação" /></h3>
              {violados === 0 ? <p className="py-1 text-sm text-ink-muted">Nenhuma violação no período.</p> : (
                <BarrasDistribuicao rotulo={`Motivos de violação: ${TITULO_PRAZO[prazo]}`} total={violados}
                  itens={motivos.map((m) => ({ id: m.motivo, nome: m.rotulo, texto: m.rotulo, quantas: m.quantas, href: href({ sit: "VIOLADOS", motivo: m.motivo }) }))} />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** O Cumprimento de prazos: cada prazo do período com a situação e os motivos, a tabela das OS e o PDF do cliente */
export function AbaPrazos({ painel, sp, abreOs, podeExportar, porPagina }: { painel: PainelPrazosNaTela; sp: ParamsUrl; abreOs: boolean; podeExportar: boolean; porPagina: number }) {
  const { resumo, semPrazo, total } = painel;
  return (
    <div className="space-y-3" data-aba-prazos>
      <div className="card px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-quadro-prazo="geral">
        <span className={cn("font-display text-2xl font-semibold tabular-nums", medidos(resumo.geral) ? "text-acento" : "text-ink-subtle")}>
          {medidos(resumo.geral) ? <Link href={hrefLista("prazos", sp, { lista: "prazos", sit: "MEDIDOS" })} prefetch={false} className="hover:underline" data-percentual>{textoPercentual(resumo.geral)}</Link> : <span data-percentual>{textoPercentual(resumo.geral)}</span>}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink flex items-center gap-1">Cumprimento no período<Dica texto="Cumpridos sobre os medidos, nos três prazos. Causa do cliente, sem registro e prazo ainda correndo ficam fora." rotulo="Cumprimento no período" /></p>
          <p className="text-xs text-ink-muted" data-detalhe>{textoDaContagem(resumo.geral)}</p>
        </div>
        {podeExportar && (
          <a href={hrefPdfDoCliente(sp)} target="_blank" rel="noopener" data-baixar-pdf
            className="ml-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt"><Download className="w-4 h-4" aria-hidden /> PDF do cliente</a>
        )}
      </div>
      {PRAZOS.map((p) => <QuadroPrazo key={p} prazo={p} painel={painel} sp={sp} />)}
      <section className="card overflow-hidden" data-bloco="os-com-prazo">
        <div className="px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">OS com prazo</h2>
          <p className="text-xs text-ink-muted tabular-nums" data-contador>{n(total)} OS{semPrazo > 0 && <> · <Link href={hrefLista("prazos", sp, { lista: "prazos", sit: SEM_PRAZO_DEFINIDO })} prefetch={false} className="text-acento hover:underline" data-sem-prazo>{n(semPrazo)} sem prazo definido</Link></>}</p>
        </div>
        {total === 0
          ? <SemResultado periodo frase={semPrazo > 0 ? "Nenhuma OS do período tem prazo definido." : "Nenhuma OS aberta no período."} />
          : (
            <>
              <TabelaCumprimento linhas={painel.linhas} abreOs={abreOs} />
              <div className="px-4 sm:px-5 py-3 border-t border-surface-border"><PaginacaoUrl total={total} pagina={painel.pagina} porPagina={porPagina} rotulo="OS" estilo="field" padrao={porPagina} /></div>
            </>
          )}
      </section>
    </div>
  );
}
