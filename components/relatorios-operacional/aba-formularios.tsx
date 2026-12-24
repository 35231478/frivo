"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ParamsUrl } from "@/lib/listagem";
import { hrefAba, hrefLista } from "@/lib/relatorios-operacional/abas";
import type { PainelFormularios, PerguntaRelatorio } from "@/lib/relatorios-operacional/formularios-server";
import { BarrasDistribuicao, Olho } from "./pecas";

const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const respondidos = (n: number) => (n === 1 ? "1 formulário respondido" : `${n.toLocaleString("pt-BR")} formulários respondidos`);
const respostas = (n: number) => (n === 1 ? "1 resposta" : `${n.toLocaleString("pt-BR")} respostas`);

/** Uma pergunta: abre as opções contadas, a média ou as últimas respostas */
function Pergunta({ p, form, sp, aberta, abreOs }: { p: PerguntaRelatorio; form: string; sp: ParamsUrl; aberta: boolean; abreOs: boolean }) {
  const lista = (valor?: string) => hrefLista("formularios", sp, { lista: "formularios", form, campo: p.id, valor });
  return (
    <details className="group border-b border-surface-linha last:border-0" open={aberta} data-pergunta={p.id}>
      <summary className="flex items-center gap-2 px-4 py-3 cursor-pointer list-none hover:bg-surface-alt">
        <ChevronDown className="w-4 h-4 text-ink-subtle shrink-0 transition-transform -rotate-90 group-open:rotate-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink break-words">{p.texto}</span>
          <span className="block text-xs text-ink-muted">{p.tipo}{!p.ativa && " · versão anterior"}</span>
        </span>
        {p.respostas > 0
          ? <Link href={lista()} prefetch={false} aria-label={`${p.texto}: ${respostas(p.respostas)}. Abrir a lista`} className="text-xs text-acento tabular-nums whitespace-nowrap hover:underline" data-respostas>{respostas(p.respostas)}</Link>
          : <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap">{respostas(0)}</span>}
      </summary>
      <div className="px-4 pb-4 sm:pl-10">
        {p.respostas === 0 ? <p className="text-sm text-ink-muted">Nenhuma resposta no período.</p> : (
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0 space-y-2">
              {p.formato === "opcoes" && (
                <BarrasDistribuicao rotulo={p.texto} total={p.respostas} itens={p.opcoes.map((o) => ({ id: o.valor, nome: o.valor, texto: o.valor, quantas: o.quantas, href: lista(o.valor) }))} />
              )}
              {p.numeros && (
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {([["Média", p.numeros.media], ["Menor", p.numeros.menor], ["Maior", p.numeros.maior]] as const).map(([r, v]) => (
                    <div key={r} className="flex gap-1.5"><dt className="text-ink-muted">{r}</dt><dd><Link href={lista()} prefetch={false} className="tabular-nums font-semibold text-ink hover:text-acento hover:underline">{num(v)}</Link></dd></div>
                  ))}
                </dl>
              )}
              {p.ultimas.length > 0 && (
                <ul className="text-sm divide-y divide-surface-linha" aria-label="Últimas respostas">
                  {p.ultimas.map((u, i) => (
                    <li key={i} className="flex justify-between gap-3 py-1.5">
                      <span className="text-ink min-w-0 line-clamp-2 break-words">{u.texto}</span>
                      {abreOs ? <Link href={`/ordens/${u.osId}`} prefetch={false} className="text-acento tabular-nums hover:underline shrink-0">{u.numero}</Link> : <span className="text-ink-muted tabular-nums shrink-0">{u.numero}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Olho href={lista()} rotulo={`Abrir a lista: ${p.texto}`} />
          </div>
        )}
      </div>
    </details>
  );
}

export function AbaFormularios({ painel, sp, abreOs }: { painel: PainelFormularios; sp: ParamsUrl; abreOs: boolean }) {
  const { forms, aberto } = painel;
  if (!aberto) return <div className="card py-12 text-center text-sm text-ink-muted" data-lista-vazia>Nenhum formulário respondido no período.</div>;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[20rem_minmax(0,1fr)] gap-3 items-start">
      <section className="card overflow-hidden" data-bloco="formularios">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-surface-border">
          <div className="min-w-0"><h2 className="text-sm font-semibold text-ink">Formulários</h2><p className="text-xs text-ink-muted" data-total={painel.total}>{respondidos(painel.total)}</p></div>
          <Olho href={hrefLista("formularios", sp, { lista: "formularios" })} rotulo="Abrir a lista: Formulários" />
        </div>
        <ul className="max-h-64 lg:max-h-[36rem] overflow-y-auto">
          {forms.map((f) => (
            <li key={f.chave} className={cn("flex items-center gap-1 border-b border-surface-linha last:border-0 pr-3", f.chave === aberto.chave && "bg-acento-claro/40")} data-form={f.chave}>
              <Link href={hrefAba("formularios", sp, f.chave)} scroll={false} aria-current={f.chave === aberto.chave ? "true" : undefined} className="flex-1 min-w-0 px-4 py-2.5 hover:bg-surface-alt">
                <span className="block text-sm font-medium text-ink break-words">{f.nome}</span>
                <span className="block text-xs text-ink-muted tabular-nums" data-valor={f.respondidos}>{respondidos(f.respondidos)}</span>
              </Link>
              <Olho href={hrefLista("formularios", sp, { lista: "formularios", form: f.chave })} rotulo={`Abrir a lista: ${f.nome}`} />
            </li>
          ))}
        </ul>
      </section>
      <section className="card overflow-hidden min-w-0" data-bloco="respostas">
        <div className="px-4 py-3 border-b border-surface-border">
          <h2 className="text-sm font-semibold text-ink">Respostas</h2>
          <p className="text-xs text-ink-muted break-words">{aberto.nome}</p>
        </div>
        {aberto.perguntas.map((p, i) => <Pergunta key={`${aberto.chave}:${p.id}`} p={p} form={aberto.chave} sp={sp} aberta={i < 3} abreOs={abreOs} />)}
      </section>
    </div>
  );
}
