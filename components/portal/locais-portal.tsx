"use client";

import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { PortalSecao, diaBR } from "@/components/portal/portal-ui";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { useFiltroPortal } from "@/components/portal/use-filtro-portal";
import { contarFiltros, filtrarLocais, pendenciasDoLocal, ROTULO_FILTRO, type LocalDoPortal } from "@/lib/portal/locais";
import { cn } from "@/lib/utils";

const PADRAO = { q: "", f: "" };

/** Portal › Locais: a busca, os filtros com a contagem e uma linha por local (o nome abre o Início só dele) */
export function LocaisPortal({ locais, inicial }: { locais: LocalDoPortal[]; inicial: { q?: string; f?: string } }) {
  const { valores, definir, limpar } = useFiltroPortal("locais", inicial, PADRAO);
  const filtros = contarFiltros(locais);
  const visiveis = filtrarLocais(locais, { busca: valores.q, filtro: valores.f });
  if (!locais.length) return <div className="bg-white rounded-card border border-surface-border shadow-card"><PrimeiraVez icone={MapPin} frase="Nenhum local." /></div>;
  return (
    <div className="space-y-3">
      <div data-busca-local-resumo><CampoBusca valor={valores.q} onChange={(v) => definir("q", v)} placeholder="Pesquisar local" rotulo="Pesquisar local" /></div>
      {filtros.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por pendência" data-filtros-locais>
          {filtros.map(({ filtro, locais: n }) => {
            const ativo = valores.f === filtro;
            return (
              <button key={filtro} type="button" aria-pressed={ativo} onClick={() => definir("f", ativo ? "" : filtro)} data-filtro-local={filtro}
                className={cn("inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm transition-colors sm:min-h-[36px]",
                  ativo ? "border-primary-300 bg-primary-50" : "border-surface-border bg-white hover:border-primary-200")}>
                <span className="font-semibold tabular-nums text-ink">{n}</span><span className="text-ink-muted">{ROTULO_FILTRO[filtro]}</span>
              </button>
            );
          })}
        </div>
      )}
      <PortalSecao titulo="Locais" apoio={visiveis.length === locais.length ? locais.length : `${visiveis.length} de ${locais.length}`} corpo="lista" data-lista-de-locais>
        {!visiveis.length ? <SemResultado busca={valores.q} onLimpar={limpar} /> : visiveis.map((l) => <Linha key={l.id} l={l} />)}
      </PortalSecao>
    </div>
  );
}

function Linha({ l }: { l: LocalDoPortal }) {
  const pendencias = pendenciasDoLocal(l);
  const apoio = [
    l.equipamentos !== null ? `${l.equipamentos} ${l.equipamentos === 1 ? "equipamento" : "equipamentos"}` : null,
    l.visita ? `Próxima visita ${diaBR(l.visita).slice(0, 5)}` : null,
  ].filter((t): t is string => !!t);
  return (
    <div className="border-b border-surface-linha px-5 py-3 last:border-0 md:flex md:items-center md:justify-between md:gap-6" data-unidade-resumo={l.id}>
      <Link href={`/portal/dashboard?local=${l.id}`} className="group flex min-h-[44px] min-w-0 items-center justify-between gap-3 md:w-[320px] md:shrink-0 md:justify-start" data-abrir-local>
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium text-ink group-hover:text-acento">{l.nome}</span>
          {apoio.length > 0 && <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs tabular-nums text-ink-muted">{apoio.map((t) => <span key={t}>{t}</span>)}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle md:hidden" aria-hidden />
      </Link>
      <div className="flex min-w-0 flex-wrap gap-x-4 text-xs md:flex-1 md:justify-end" data-pendencias={pendencias.length}>
        {pendencias.length === 0 ? <span className="text-ink-muted">Nenhuma pendência</span> : pendencias.map((p) => (
          <Link key={p.chave} href={p.href} className="inline-flex min-h-[44px] items-center text-ink hover:underline md:min-h-[28px]" data-pendencia={p.chave}>
            <PontoEstado tom={p.tom} rotulo={p.texto} />
          </Link>
        ))}
      </div>
    </div>
  );
}
