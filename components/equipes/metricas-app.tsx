import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import {
  baseAtividades, baseEquipamentos, baseFotos, baseOs, DICA_PAINEL, METRICAS, PERIODOS_DIAS, textoMinutos, textoNumero, textoPct,
  type MetricasApp as Metricas,
} from "@/lib/metricas-app/painel";
import type { PainelMetricasApp } from "@/lib/metricas-app/painel-server";
import { PrimeiraVez } from "@/components/ui/sem-dado";

type Chave = keyof Metricas;
const ORDEM: Chave[] = ["toquesPorEquipamento", "minutosPorOs", "osComMateriais", "acompanhanteEAceite", "fotosSemCorrecao", "fimAteConclusaoMin"];

/** O valor de cada métrica, num jeito só para o cartão e a tabela */
function valor(m: Metricas, k: Chave): string {
  switch (k) {
    case "toquesPorEquipamento": return textoNumero(m.toquesPorEquipamento.valor);
    case "minutosPorOs": return m.minutosPorOs.valor === null ? textoNumero(null) : textoMinutos(m.minutosPorOs.valor);
    case "fimAteConclusaoMin": return textoMinutos(m.fimAteConclusaoMin.valor);
    default: return textoPct(m[k].valor);
  }
}
function base(m: Metricas, k: Chave): string {
  switch (k) {
    case "toquesPorEquipamento": return baseEquipamentos(m.toquesPorEquipamento.base);
    case "fotosSemCorrecao": return baseFotos(m.fotosSemCorrecao.base);
    case "fimAteConclusaoMin": return baseAtividades(m.fimAteConclusaoMin.base);
    default: return baseOs(m[k].base);
  }
}

/**
 * ITEM 9 (2ª rodada): o painel interno de métricas do app. Os seis números do período (cartões) e os mesmos por técnico
 * (tabela no computador, um cartão por técnico no celular). Sem base, "Sem medição", nunca zero.
 */
export function MetricasApp({ painel }: { painel: PainelMetricasApp }) {
  const { total, tecnicos, dias } = painel;
  return (
    <div  data-metricas-app>
      <PageHeader title="Métricas do app" dica={DICA_PAINEL} backHref={hrefSecaoConfig("app-colaborador")} />

      <nav aria-label="Período" className="flex flex-wrap items-center gap-2 mb-5" data-periodo>
        <span className="text-sm text-ink-muted">Últimos</span>
        {PERIODOS_DIAS.map((d) => (
          <Link key={d} href={`?dias=${d}`} aria-current={d === dias ? "page" : undefined} data-periodo-dias={d}
            className={cn("px-3 py-1.5 rounded-full border text-sm font-medium transition-colors",
              d === dias ? "bg-acento text-white border-acento" : "bg-white text-ink border-surface-border hover:border-acento/40")}>
            {d} dias
          </Link>
        ))}
      </nav>

      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-8">
        {ORDEM.map((k) => (
          <div key={k} className="bg-white border border-surface-border rounded-card px-4 py-3 min-w-0 shadow-card" data-metrica={k}>
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              {METRICAS[k].rotulo} <Dica texto={METRICAS[k].dica} rotulo={METRICAS[k].rotulo} />
            </dt>
            <dd className={cn("mt-1 font-display font-semibold tabular-nums", total[k].valor === null ? "text-base text-ink-subtle" : "text-2xl text-ink")} data-valor>
              {valor(total, k)}
            </dd>
            <dd className="text-xs text-ink-muted mt-0.5" data-base>
              {base(total, k)}
              {k === "acompanhanteEAceite" && total.acompanhanteEAceite.base > 0 && (
                <span data-partes> · acompanhante {textoPct(total.acompanhanteEAceite.acompanhante)}, aceite {textoPct(total.acompanhanteEAceite.aceite)}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <section className="bg-white rounded-card border border-surface-border" data-por-tecnico>
        <h2 className="text-base font-semibold text-ink px-4 sm:px-6 pt-4 pb-3">Por colaborador</h2>
        {tecnicos.length === 0 ? (
          <PrimeiraVez frase={`Nenhuma atividade concluída nos últimos ${dias} dias.`} data-sem-atividades />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-surface-border bg-surface-alt text-left text-[11px] uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-2 font-medium">Colaborador</th>
                    <th className="px-3 py-2 font-medium text-right">OS</th>
                    {ORDEM.map((k) => (
                      <th key={k} className="px-3 py-2 font-medium text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">{METRICAS[k].curto} <Dica texto={`${METRICAS[k].rotulo}: ${METRICAS[k].dica}`} rotulo={METRICAS[k].rotulo} lado="esquerda" /></span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tecnicos.map((t) => (
                    <tr key={t.tecnicoId} className="border-b border-surface-border last:border-0" data-tecnico={t.tecnicoId}>
                      <td className="px-4 py-2.5 font-medium text-ink whitespace-nowrap">{t.nome}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{t.os}</td>
                      {ORDEM.map((k) => (
                        <td key={k} className={cn("px-3 py-2.5 text-right tabular-nums whitespace-nowrap", t.metricas[k].valor === null ? "text-ink-subtle" : "text-ink")} data-celula={k}>
                          {valor(t.metricas, k)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="md:hidden divide-y divide-surface-border border-t border-surface-border" data-por-tecnico-celular>
              {tecnicos.map((t) => (
                <li key={t.tecnicoId} className="px-4 py-3" data-tecnico-celular={t.tecnicoId}>
                  <p className="font-medium text-ink">{t.nome} <span className="text-xs text-ink-muted font-normal">· {baseOs(t.os).replace(/^em /, "")}</span></p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 mt-2">
                    {ORDEM.map((k) => (
                      <div key={k} className="min-w-0">
                        <dt className="text-[11px] text-ink-muted leading-tight">{METRICAS[k].rotulo}</dt>
                        <dd className={cn("text-sm tabular-nums", t.metricas[k].valor === null ? "text-ink-subtle" : "text-ink font-medium")}>{valor(t.metricas, k)}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
