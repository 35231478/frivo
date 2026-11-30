import type { ReactNode } from "react";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { RelatorioObra } from "@/lib/projetos/relatorio-server";

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const TOM_ETAPA: Record<string, string> = {
  CONCLUIDA: "bg-ok-claro text-ok-texto", EM_ANDAMENTO: "bg-acento-claro text-acento", ATRASADA: "bg-atrasado-claro text-atrasado-texto", A_INICIAR: "bg-surface-alt text-ink-muted",
};

/**
 * O corpo do relatório geral da obra para o cliente (a página do link e o portal): a obra, o resumo, as etapas, as
 * medições e o recebido (quando a obra liga a opção) e todas as OS, cada número da concluída com o link do relatório
 * dela. Nunca custos nem margem (os dados já chegam sem eles).
 */
export function RelatorioObraCorpo({ r, depoisDoResumo }: { r: RelatorioObra; depoisDoResumo?: ReactNode }) {
  return (
    <div className="space-y-4" data-relatorio-obra>
      <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink break-words">{r.obra.numero} — {r.obra.titulo}</h1>
            <p className="text-sm text-ink-muted" data-periodo-relatorio>{r.periodoTexto}</p>
          </div>
          <span className="text-xs font-medium rounded-full px-2.5 py-0.5 bg-surface-alt text-ink" data-situacao-obra>{r.obra.situacao}</span>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-ink-muted">Cliente</dt><dd className="text-ink break-words">{r.obra.cliente}</dd></div>
          {r.obra.local && <div><dt className="text-xs text-ink-muted">Local</dt><dd className="text-ink break-words">{r.obra.local}</dd></div>}
          {r.obra.responsavel && <div><dt className="text-xs text-ink-muted">Responsável</dt><dd className="text-ink">{r.obra.responsavel}</dd></div>}
          <div><dt className="text-xs text-ink-muted">Período previsto</dt><dd className="text-ink tabular-nums">{dataBR(r.obra.dataInicio)} a {dataBR(r.obra.dataFim)}</dd></div>
          {r.obra.dataEntrega && <div><dt className="text-xs text-ink-muted">Entregue em</dt><dd className="text-ink tabular-nums">{dataBR(r.obra.dataEntrega)}</dd></div>}
        </dl>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-surface-border pt-3" data-resumo-relatorio>
          <div className="sm:col-span-1">
            <p className="text-xs text-ink-muted mb-1">Avanço</p>
            <BarraAvanco percentual={r.resumo.avanco} esperado={r.resumo.avancoEsperado} />
          </div>
          <div><p className="text-xs text-ink-muted">Prazo</p><p className="text-sm text-ink" data-prazo-relatorio>{r.resumo.prazo}</p></div>
          <div><p className="text-xs text-ink-muted">Ordens de serviço</p><p className="text-sm text-ink tabular-nums">{r.resumo.os.concluidas} de {r.resumo.os.total} concluídas</p></div>
        </div>
      </section>

      {depoisDoResumo}

      <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-etapas-relatorio>
        <h2 className="text-base font-semibold text-ink">Etapas</h2>
        {r.etapas.length ? (
          <ul className="space-y-3">
            {r.etapas.map((e) => (
              <li key={e.nome} className="text-sm" data-etapa-relatorio={e.situacao}>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-ink font-medium min-w-0 break-words">{e.nome}</span>
                  <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${TOM_ETAPA[e.situacao]}`}>{e.situacaoRotulo}</span>
                </div>
                <p className="text-xs text-ink-muted tabular-nums">{dataBR(e.dataInicio)} a {dataBR(e.dataFim)}</p>
                <BarraAvanco percentual={e.avanco} compacta className="mt-1" />
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-muted">A obra não tem etapas.</p>}
      </section>

      {r.financeiro && (
        <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-financeiro-relatorio>
          <h2 className="text-base font-semibold text-ink">Medições e recebimentos</h2>
          {r.financeiro.medicoes.length ? (
            <ul className="text-sm divide-y divide-surface-border/60">
              {r.financeiro.medicoes.map((m) => (
                <li key={m.titulo} className="py-2 flex flex-wrap items-center justify-between gap-2" data-medicao-relatorio>
                  <span className="min-w-0">
                    {m.href ? <a href={m.href} target="_blank" rel="noopener noreferrer" className="font-medium text-acento hover:underline">{m.titulo}</a> : <span className="font-medium">{m.titulo}</span>}
                    <span className="text-ink-muted"> · {m.periodo}</span>
                  </span>
                  <span className="tabular-nums text-ink">{reais(m.valor)} <span className="text-xs text-ink-muted">· {m.situacao}</span></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-muted">Nenhuma medição no período.</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm border-t border-surface-border pt-3">
            <div><dt className="text-xs text-ink-muted">Total medido</dt><dd className="tabular-nums text-ink" data-total-medido>{reais(r.financeiro.medido)}</dd></div>
            <div><dt className="text-xs text-ink-muted">Total recebido</dt><dd className="tabular-nums text-ink" data-total-recebido>{reais(r.financeiro.recebido)}</dd></div>
          </dl>
        </section>
      )}

      <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-os-relatorio>
        <h2 className="text-base font-semibold text-ink">Ordens de serviço</h2>
        {r.os.length ? (
          <ul className="text-sm divide-y divide-surface-border/60">
            {r.os.map((o) => (
              <li key={o.numero} className="py-2 flex flex-wrap items-center justify-between gap-2" data-os={o.numero}>
                <span className="min-w-0">
                  {o.href ? <a href={o.href} target="_blank" rel="noopener noreferrer" className="font-medium text-acento hover:underline" data-os-link>{o.numero}</a> : <span className="font-medium">{o.numero}</span>}
                  {o.etapa && <span className="text-ink-muted"> · {o.etapa}</span>}
                </span>
                <span className="text-ink-muted tabular-nums text-right">
                  {dataBR(o.data)}{o.quantidade !== null ? ` · ${textoNumero(o.quantidade)}${o.unidade ? ` ${o.unidade}` : ""}` : ""} · {o.situacao}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-muted">Nenhuma ordem de serviço no período.</p>}
      </section>
    </div>
  );
}

