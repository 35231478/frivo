"use client";

import { useState } from "react";
import Link from "next/link";
import { cn, formatarData } from "@/lib/utils";
import type { ParamsUrl } from "@/lib/listagem";
import { avaliacoesTexto } from "@/lib/clientes/satisfacao";
import { hrefLista, textoMedia } from "@/lib/relatorios-operacional/abas";
import type { LinhaAvaliacao, PainelAvaliacoes } from "@/lib/relatorios-operacional/servidor";
import { BarrasDistribuicao, Bloco, Estrelas } from "./pecas";
import { GraficoPontos } from "./grafico-pontos";

/** Uma avaliação: a nota, o cliente, o comentário e quem executou. Abre a OS (para quem vê OS). */
export function ItemAvaliacao({ l, abreOs }: { l: LinhaAvaliacao; abreOs: boolean }) {
  const corpo = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 min-w-0"><Estrelas media={l.nota} tamanho="w-3.5 h-3.5" /><span className="text-sm font-medium text-ink truncate">{l.cliente}</span></span>
        <span className="text-xs text-ink-muted tabular-nums shrink-0">{l.confirmadoEm ? formatarData(l.confirmadoEm) : "—"}</span>
      </div>
      {l.comentario && <p className="text-sm text-ink mt-1 whitespace-pre-line break-words">{l.comentario}</p>}
      <p className="text-xs text-ink-muted mt-1 truncate"><span className="text-acento font-medium tabular-nums">{l.numero}</span>{l.colaboradores.length > 0 && ` · ${l.colaboradores.join(", ")}`}</p>
    </>
  );
  return abreOs
    ? <Link href={`/ordens/${l.osId}`} prefetch={false} data-avaliacao={l.osId} className="block px-4 py-3 hover:bg-surface-alt">{corpo}</Link>
    : <div data-avaliacao={l.osId} className="px-4 py-3">{corpo}</div>;
}

export function AbaAvaliacoes({ painel, sp, abreOs }: { painel: PainelAvaliacoes; sp: ParamsUrl; abreOs: boolean }) {
  const [lado, setLado] = useState<"melhores" | "piores">("melhores");
  const linhas = painel[lado];
  const todas = hrefLista("avaliacoes", sp, { lista: "avaliacoes" });
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
      <Bloco id="media" titulo="Média de avaliações" dica="A nota do cliente no aceite da OS, pelo dia da confirmação." href={todas}>
        <div className="flex flex-col sm:flex-row xl:flex-col sm:items-center xl:items-stretch gap-4">
          <Link href={todas} prefetch={false} className="shrink-0 text-center rounded-lg px-3 py-2 hover:bg-surface-alt" data-media-geral>
            <span className="block font-display text-5xl font-semibold tabular-nums text-ink" data-valor>{textoMedia(painel.media)}</span>
            <Estrelas media={painel.media} />
            <span className="block text-xs text-ink-muted" data-total>{avaliacoesTexto(painel.total)}</span>
          </Link>
          <div className="flex-1 min-w-0">
            <BarrasDistribuicao rotulo="Avaliações por nota" total={painel.total}
              itens={[5, 4, 3, 2, 1].map((n) => ({ id: String(n), texto: `Nota ${n}`, nome: <Estrelas media={n} tamanho="w-3.5 h-3.5" />, quantas: painel.porNota[n], href: hrefLista("avaliacoes", sp, { lista: "avaliacoes", nota: n }) }))} />
          </div>
        </div>
      </Bloco>
      <div className="xl:col-span-2 min-w-0 [&>*]:h-full"><Bloco id="serie" titulo="Avaliações no período" sub={painel.serie.porMes ? "Média por mês" : "Média por dia"} href={todas}>
        <GraficoPontos serie={painel.serie} tipo="linha" nome="Média" formatar={textoMedia} hrefDe={(em) => hrefLista("avaliacoes", sp, { lista: "avaliacoes", em })} />
      </Bloco></div>
      <section className="card xl:col-span-3 overflow-hidden" data-bloco="destaques">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-surface-border">
          <div className="inline-flex rounded-lg border border-surface-border overflow-hidden" role="group" aria-label="Ordem das avaliações">
            {(["melhores", "piores"] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLado(l)} aria-pressed={lado === l} data-lado={l}
                className={cn("px-3 h-9 text-sm font-medium", lado === l ? "bg-primary-50 text-primary-700" : "bg-white text-ink-muted hover:bg-surface-alt")}>
                {l === "melhores" ? "Melhores" : "Piores"}<span className="hidden sm:inline"> avaliações</span>
              </button>
            ))}
          </div>
          {painel.total > 0 && <Link href={todas} prefetch={false} className="text-sm font-medium text-acento hover:underline" data-ver-todas>Ver todas ({painel.total.toLocaleString("pt-BR")})</Link>}
        </div>
        {linhas.length === 0 ? <p className="py-10 text-center text-sm text-ink-muted">Nenhum dado no período.</p>
          : <div className="divide-y divide-surface-linha">{linhas.map((l) => <ItemAvaliacao key={l.osId} l={l} abreOs={abreOs} />)}</div>}
      </section>
    </div>
  );
}
