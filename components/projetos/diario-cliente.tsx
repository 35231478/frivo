import { textoNumero } from "@/lib/projetos/planilha";
import { miniaturaFotoDiario, type DiaCliente } from "@/lib/projetos/diario";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/**
 * O DIÁRIO DE OBRA na versão do cliente (O-5, o diário no envio), na página do relatório da obra e na do boletim de medição: por
 * dia, quem trabalhou, o que foi feito em cada atividade (com a OS e a etapa), a quantidade executada, as pausas e os
 * impedimentos só com o motivo, até 4 fotos por atividade e, quando o envio incluiu, a anotação do escritório. Os dados
 * já chegam filtrados (lib/projetos/diario.ts › diarioParaCliente). Sem hooks: renderiza no servidor.
 */
export function DiarioCliente({ dias }: { dias: DiaCliente[] }) {
  return (
    <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4" data-diario-cliente>
      <h2 className="text-base font-semibold text-ink">Diário de obra</h2>
      {dias.length ? (
        <div className="space-y-4">
          {dias.map((d) => (
            <article key={d.dia} className="border-t border-surface-border pt-3 first:border-t-0 first:pt-0 space-y-2" data-dia-cliente={d.dia}>
              <h3 className="text-sm font-semibold text-ink">{d.titulo}</h3>
              {d.pessoas.length > 0 && <p className="text-xs text-ink-muted break-words" data-pessoas-cliente>{d.pessoas.join(", ")}</p>}
              {d.nota && (
                <div className="rounded-lg bg-surface-alt px-3 py-2 text-sm space-y-1" data-nota-cliente>
                  {d.nota.clima && <p className="text-ink"><span className="text-ink-muted">Clima:</span> {d.nota.clima}</p>}
                  {d.nota.visitaCliente && <p className="text-ink break-words"><span className="text-ink-muted">Visita do cliente:</span> {d.nota.visitaCliente}</p>}
                  {d.nota.observacao && <p className="text-ink whitespace-pre-line break-words">{d.nota.observacao}</p>}
                </div>
              )}
              {d.itens.length > 0 && (
                <ul className="divide-y divide-surface-border/60">
                  {d.itens.map((i, n) => (
                    <li key={`${i.osNumero}-${n}`} className="py-2 space-y-1 text-sm" data-item-cliente>
                      <p className="min-w-0 break-words">
                        <span className="font-medium text-ink">{i.osNumero}</span>
                        <span className="text-ink"> · {i.titulo}</span>
                        {i.etapa && <span className="text-ink-muted"> · {i.etapa}</span>}
                        {i.situacao && <span className="text-xs text-ink-muted"> · {i.situacao}</span>}
                      </p>
                      {i.feito && <p className="text-ink whitespace-pre-line break-words" data-feito-cliente>{i.feito}</p>}
                      {i.quantidade !== null && (
                        <p className="text-ink" data-quantidade-cliente>Executado: <span className="tabular-nums font-medium">{textoNumero(i.quantidade)}</span>{i.unidade ? ` ${i.unidade}` : ""}</p>
                      )}
                      {i.pausas.map((p, k) => (
                        <p key={k} className={p.tipo === "PAUSA" ? "text-ink-muted break-words" : "text-atencao-texto break-words"} data-pausa-cliente={p.tipo}>{p.rotulo}: {p.motivo}</p>
                      ))}
                      {i.fotos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1" data-fotos-cliente={i.fotos.length}>
                          {i.fotos.map((f) => (
                            <a key={f.id} href={f.src} target="_blank" rel="noopener noreferrer" className="block w-20 h-20 rounded-md overflow-hidden bg-surface-alt border border-surface-border">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={miniaturaFotoDiario(f.src)} alt={`Foto da ${i.osNumero}`} loading="lazy" className="w-full h-full object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      ) : <PrimeiraVez compacto frase="Nenhum registro no período." data-diario-cliente-vazio />}
    </section>
  );
}
