import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import type { Metadata } from "next";
import { formatarDocumento } from "@/lib/documento";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { CheckCircle2, Download } from "lucide-react";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { prisma } from "@/lib/prisma";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import { tituloMedicao } from "@/lib/projetos/medicao";
import { formatarData } from "@/lib/utils";
import { AprovacaoMedicaoObra } from "@/components/projetos/aprovacao-medicao-obra";
import { DiarioCliente } from "@/components/projetos/diario-cliente";
import { caminhoFotoClienteDiario } from "@/lib/projetos/diario";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { DocumentoCancelado, DocumentoEmRevisao } from "@/components/public/documento-cancelado";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { metadataDoRascunho, rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { LinkVencido } from "@/components/public/link-vencido";
import { medicaoCancelada } from "@/lib/publico/cancelado";
import { medicaoObraVencidaNoLink } from "@/lib/publico/validade-server";
import { metadataCancelado, metadataDaEmpresa, metadataLinkVencido } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const rascunho = await metadataDoRascunho("medicao", (await params).token);
  if (rascunho) return rascunho;
  const { token } = await params;
  const m = /^[A-Za-z0-9_-]{20,80}$/.test(token) ? await prisma.projetoMedicao.findUnique({ where: { tokenPublico: token }, select: { numero: true, situacao: true, projeto: { select: { numero: true, empresaId: true, ativo: true } } } }) : null;
  const caminho = `/obra/medicao/${encodeURIComponent(token)}`;
  // A página que não abre também não diz de qual obra é
  if (!m?.projeto.ativo) return metadataDaEmpresa(null, { titulo: "Medição" });
  if (medicaoCancelada(m.situacao)) return metadataCancelado(m.projeto.empresaId, caminho);
  if (await medicaoObraVencidaNoLink(token)) return metadataLinkVencido(m.projeto.empresaId, caminho);
  // G5: a prévia do link com a empresa da obra, nunca o Frivo
  return metadataDaEmpresa(m.projeto.empresaId, { titulo: `${tituloMedicao(m.numero)} da obra ${m.projeto.numero}`, caminho });
}

/** Uma célula de valor: no celular, o rótulo em cima e o valor inteiro numa linha; no computador, a coluna da tabela */
function Celula({ rotulo, valor, forte }: { rotulo: string; valor: number; forte?: boolean }) {
  return (
    <span className="flex flex-col md:block md:text-right">
      <span className="md:hidden text-xs text-ink-muted">{rotulo}</span>
      <span className={`tabular-nums whitespace-nowrap${forte ? " font-semibold" : ""}`}>{reais(valor)}</span>
    </span>
  );
}

/**
 * O boletim de medição da obra que o cliente abre pelo link: a medição, os valores, o relatório do período e a
 * aprovação. O diário de obra do período só entra com as opções assinadas do envio (`o`).
 */
async function MedicaoObraPublicaPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  const q = await searchParams;
  const o = (Array.isArray(q.o) ? q.o[0] : q.o) ?? null;
  const op = lerOpcoesDiario(o, token);
  const diario = op.diario && o ? { anotacoes: op.anotacoes, srcFoto: (f: { id: string }) => caminhoFotoClienteDiario(f.id, { medicao: token }, o) } : null;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origem = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : null;
  const b = await carregarBoletim({ token }, origem, new Date(), { diario });
  if (!b) notFound();
  if (medicaoCancelada(b.situacao)) return <DocumentoCancelado empresa={await empresaDoToken("medicaoObra", token)} />;
  if (await rascunhoParaQuemAbre({ status: b.situacao, empresaId: b.empresaId })) return <DocumentoEmRevisao empresa={await empresaDoToken("medicaoObra", token)} tipo="medicao" />;
  if (await medicaoObraVencidaNoLink(token)) return <LinkVencido empresa={await empresaDoToken("medicaoObra", token)} />;
  const v = b.valores;
  const responde = b.situacao === "ENVIADA" && b.ativo;
  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <header className="bg-white border-b border-surface-border py-4 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            {b.empresa.logo && /^data:image\//.test(b.empresa.logo) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.empresa.logo} alt="" className="h-10 w-auto max-w-[8rem] object-contain" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{b.empresa.nome}</p>
              <p className="text-xs text-ink-muted truncate">{[b.empresa.cnpj && `CNPJ ${formatarDocumento(b.empresa.cnpj)}`, b.empresa.telefone, b.empresa.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <a href={`/obra/medicao/${token}/pdf${diario && o ? `?${new URLSearchParams({ o })}` : ""}`} target="_blank" rel="noopener noreferrer" data-baixar-boletim
            className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium">
            <Download className="w-4 h-4" aria-hidden /> PDF
          </a>
        </div>
      </header>

      <main className="flex-1 py-6 px-4">
        <div className="max-w-5xl mx-auto space-y-4">
          {b.aprovacao && (
            <ResultadoDaResposta className="flex items-center gap-2 bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-4 py-3" data-aviso-aprovada>
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> Aprovada por {b.aprovacao.nome} em {formatarData(b.aprovacao.em, "dd/MM/yyyy 'às' HH:mm")}.
            </ResultadoDaResposta>
          )}
          {b.situacao === "RASCUNHO" && (
            <p className="bg-white border border-surface-border rounded-card px-4 py-3 text-sm text-ink" data-aviso-revisao>Medição em revisão pela empresa.</p>
          )}

          <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-xl font-bold text-ink">Boletim de medição · {b.medicao.titulo}</h1>
                <p className="text-sm text-ink-muted">Período {b.medicao.periodo}</p>
              </div>
              <span className="text-xs font-medium rounded-full px-2.5 py-0.5 bg-surface-alt text-ink" data-situacao={b.situacao}>{b.situacao === "ENVIADA" ? "Aguardando aprovação" : b.situacaoRotulo}</span>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Obra</dt><dd className="text-ink">{b.obra.numero} · {b.obra.titulo}</dd></div>
              <div><dt className="text-xs text-ink-muted">Cliente</dt><dd className="text-ink">{b.obra.cliente}</dd></div>
              {b.obra.local && <div><dt className="text-xs text-ink-muted">Local</dt><dd className="text-ink">{b.obra.local}</dd></div>}
            </dl>

            <div className="text-sm" data-tabela-boletim>
              <div className="hidden md:grid grid-cols-[1fr_7rem_7rem_7rem_7rem_7rem] gap-2 text-xs text-ink-muted font-medium pb-1 border-b border-surface-border">
                <span>Item</span><span className="text-right">Contratado</span><span className="text-right">Anterior</span><span className="text-right">Período</span><span className="text-right">Acumulado</span><span className="text-right">Saldo</span>
              </div>
              {b.capitulos.map((c, k) => (
                <div key={`${k}-${c.nome}`} data-capitulo-boletim={c.nome}>
                  {b.capitulos.length > 1 && <p className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink">{c.nome}</p>}
                  {c.linhas.map((l, i) => (
                    <div key={i} className="grid grid-cols-2 md:grid-cols-[1fr_7rem_7rem_7rem_7rem_7rem] gap-x-3 gap-y-1.5 border-t border-surface-border/60 py-2">
                      <span className="col-span-2 md:col-span-1 text-ink">
                        {l.codigo && <span className="text-ink-muted tabular-nums">{l.codigo} </span>}{l.descricao}
                        {l.quantidadePeriodo > 0 && <span className="block text-xs text-ink-muted">{textoNumero(l.quantidadePeriodo)} {l.unidade ?? ""} no período · acumulado {pct(l.percentualAcumulado)}</span>}
                      </span>
                      <Celula rotulo="Contratado" valor={l.contratado} />
                      <Celula rotulo="Anterior" valor={l.anterior} />
                      <Celula rotulo="Período" valor={l.periodo} forte />
                      <Celula rotulo="Acumulado" valor={l.acumulado} />
                      <Celula rotulo="Saldo" valor={l.saldo} />
                    </div>
                  ))}
                </div>
              ))}
              <div className="grid grid-cols-2 md:grid-cols-[1fr_7rem_7rem_7rem_7rem_7rem] gap-x-3 gap-y-1.5 border-t-2 border-surface-border py-2 font-semibold" data-total-boletim>
                <span className="col-span-2 md:col-span-1">Total da obra</span>
                <Celula rotulo="Contratado" valor={b.total.contratado} />
                <Celula rotulo="Anterior" valor={b.total.anterior} />
                <Celula rotulo="Período" valor={b.total.periodo} forte />
                <Celula rotulo="Acumulado" valor={b.total.acumulado} />
                <Celula rotulo="Saldo" valor={b.total.saldo} />
              </div>
            </div>

            <dl className="ml-auto max-w-sm text-sm space-y-1.5" data-valores-boletim>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Valor medido no período</dt><dd className="tabular-nums">{reais(v.valorBruto)}</dd></div>
              {v.descontoEntrada > 0 && <div className="flex justify-between gap-3"><dt className="text-ink-muted">Desconto da entrada</dt><dd className="tabular-nums">- {reais(v.descontoEntrada)}</dd></div>}
              {(v.retencaoValor > 0 || v.retencaoPercentual) && <div className="flex justify-between gap-3"><dt className="text-ink-muted">Retenção contratual ({pct(v.retencaoPercentual ?? 0)})</dt><dd className="tabular-nums">- {reais(v.retencaoValor)}</dd></div>}
              <div className="flex justify-between gap-3 border-t border-surface-border pt-1.5 font-bold text-base"><dt>Valor a faturar</dt><dd className="tabular-nums" data-liquido-boletim>{reais(v.valorLiquido)}</dd></div>
            </dl>
            {b.medicao.observacao && <p className="text-sm text-ink whitespace-pre-line border-t border-surface-border pt-3">{b.medicao.observacao}</p>}
          </section>

          <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4" data-relatorio-periodo>
            <h2 className="text-base font-semibold text-ink">Relatório do período</h2>
            {b.os.length ? (
              <ul className="text-sm divide-y divide-surface-border/60" data-os-periodo>
                {b.os.map((o) => (
                  <li key={o.numero} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {o.href ? <a href={o.href} target="_blank" rel="noopener noreferrer" className="font-medium text-acento hover:underline" data-os-link>{o.numero}</a> : <span className="font-medium">{o.numero}</span>}
                      {o.etapa && <span className="text-ink-muted"> · {o.etapa}</span>}
                    </span>
                    <span className="text-ink-muted tabular-nums">{dataBR(o.data)}{o.quantidade !== null ? ` · ${textoNumero(o.quantidade)}` : ""}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-muted">Nenhuma OS concluída no período.</p>}
            {b.etapas.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-ink mb-2">Avanço por etapa em {dataBR(b.medicao.fim)}</h3>
                <ul className="space-y-2" data-avanco-etapas>
                  {b.etapas.map((e) => (
                    <li key={e.nome} className="text-sm">
                      <div className="flex justify-between gap-2"><span className="text-ink">{e.nome}</span><span className="tabular-nums text-ink-muted">{pct(e.avanco)}</span></div>
                      <div className="h-1.5 rounded-full bg-surface-alt overflow-hidden mt-1"><div className="h-full bg-acento" style={{ width: `${Math.min(100, e.avanco)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {b.diario && <DiarioCliente dias={b.diario} />}

          {responde && <AprovacaoMedicaoObra token={token} pedeAssinatura={b.pedeAssinatura} titulo={b.medicao.titulo} />}
        </div>
      </main>
      <footer className="bg-white border-t border-surface-border py-5 text-center text-xs text-ink-subtle">
        <p>{b.empresa.nome}{b.empresa.email && ` · ${b.empresa.email}`}</p>
        <p className="mt-1">Documento eletrônico</p>
      </footer>
    </div>
  );
}

export default paginaDoLink(MedicaoObraPublicaPage);
