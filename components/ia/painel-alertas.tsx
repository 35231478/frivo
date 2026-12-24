"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, EyeOff, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AlertaIA } from "@/lib/ia/alertas";

/**
 * A aba Alertas do painel da Frivo IA: um cartão por alerta, com a barra na cor da urgência, o que aconteceu e o botão
 * que resolve. Dispensar tira o cartão da lista e da contagem; ele volta só quando chega um registro novo
 * (lib/ia/alertas). Os dispensados ficam recolhidos no fim, com Mostrar de novo.
 */
export function PainelAlertas({ alertas, erro, aoNavegar, aoDispensar, aoTentar }: {
  /** null = carregando */
  alertas: AlertaIA[] | null;
  erro?: boolean;
  aoNavegar: () => void;
  aoDispensar: (a: AlertaIA, dispensar: boolean) => void;
  aoTentar: () => void;
}) {
  const [verDispensados, setVerDispensados] = useState(false);
  if (erro && !alertas) {
    return (
      <div className="p-4 text-sm text-ink-muted" role="status">
        Não foi possível carregar os alertas. Tente de novo.{" "}
        <button type="button" onClick={aoTentar} className="font-medium text-primary-600 hover:underline" data-tentar-alertas>Tentar de novo</button>
      </div>
    );
  }
  if (!alertas) return <p className="p-4 text-sm text-ink-muted" role="status">Carregando…</p>;
  const abertos = alertas.filter((a) => !a.dispensado);
  const dispensados = alertas.filter((a) => a.dispensado);
  return (
    <div className="space-y-3 p-4" data-painel-alertas>
      {abertos.length === 0 && <p className="py-6 text-center text-sm text-ink-muted" data-sem-alertas>Nenhum alerta aberto.</p>}
      {abertos.map((a) => <Cartao key={a.id} a={a} aoNavegar={aoNavegar} aoDispensar={aoDispensar} />)}
      {dispensados.length > 0 && (
        <div className="pt-1">
          <button type="button" onClick={() => setVerDispensados((v) => !v)} aria-expanded={verDispensados} data-ver-dispensados
            className="inline-flex min-h-[36px] items-center gap-1 text-sm text-ink-muted hover:text-ink">
            <ChevronDown className={cn("w-4 h-4 transition-transform", verDispensados && "rotate-180")} aria-hidden />
            Dispensados ({dispensados.length})
          </button>
          {verDispensados && <div className="mt-2 space-y-3">{dispensados.map((a) => <Cartao key={a.id} a={a} aoNavegar={aoNavegar} aoDispensar={aoDispensar} />)}</div>}
        </div>
      )}
    </div>
  );
}

function Cartao({ a, aoNavegar, aoDispensar }: { a: AlertaIA; aoNavegar: () => void; aoDispensar: (a: AlertaIA, dispensar: boolean) => void }) {
  return (
    <article className={cn("relative overflow-hidden rounded-card border border-surface-border bg-white py-3 pl-4 pr-3", a.dispensado && "opacity-75")}
      data-alerta={a.id} data-tom={a.tom} aria-label={a.titulo}>
      <span className={cn("absolute inset-y-0 left-0 w-1", a.dispensado ? "bg-surface-border" : a.tom === "atrasado" ? "bg-atrasado" : "bg-atencao")} aria-hidden />
      <h3 className="text-sm font-semibold text-ink">{a.titulo}</h3>
      <p className="mt-1 text-sm text-ink-muted" data-texto-alerta>{a.texto}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {a.botoes.map((b, i) => (
          <Link key={b.href + b.rotulo} href={b.href} onClick={aoNavegar} data-resolver-alerta={i === 0 ? "principal" : "outro"}
            className={cn("h-9 px-3 py-0 text-sm", i === 0 && !a.dispensado ? "btn-primary" : "btn-secondary")}>{b.rotulo}</Link>
        ))}
        <button type="button" onClick={() => aoDispensar(a, !a.dispensado)} data-dispensar-alerta
          className="ml-auto inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs text-ink-muted hover:bg-surface-alt hover:text-ink">
          {a.dispensado ? <RotateCcw className="w-3.5 h-3.5" aria-hidden /> : <EyeOff className="w-3.5 h-3.5" aria-hidden />}
          {a.dispensado ? "Mostrar de novo" : "Dispensar"}
        </button>
      </div>
    </article>
  );
}
