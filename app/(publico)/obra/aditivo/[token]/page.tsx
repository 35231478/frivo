import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import type { Metadata } from "next";
import { formatarDocumento } from "@/lib/documento";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { carregarDocumentoAditivo } from "@/lib/projetos/aditivo-server";
import { textoTipos, tokenAditivoValido } from "@/lib/projetos/aditivo";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import { prisma } from "@/lib/prisma";
import { formatarData } from "@/lib/utils";
import { AprovacaoMedicaoObra } from "@/components/projetos/aprovacao-medicao-obra";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { metadataDoRascunho, rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { DocumentoEmRevisao } from "@/components/public/documento-cancelado";
import { LinkVencido } from "@/components/public/link-vencido";
import { aditivoVencidoNoLink } from "@/lib/publico/validade-server";
import { metadataDaEmpresa, metadataLinkVencido } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const sinal = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${reais(Math.abs(v))}`;

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const rascunho = await metadataDoRascunho("aditivo", (await params).token);
  if (rascunho) return rascunho;
  const { token } = await params;
  const a = tokenAditivoValido(token) ? await prisma.projetoAditivo.findUnique({ where: { tokenPublico: token }, select: { numero: true, situacao: true, projeto: { select: { numero: true, empresaId: true, ativo: true } } } }) : null;
  const caminho = `/obra/aditivo/${encodeURIComponent(token)}`;
  // A página que não abre também não diz de qual obra é
  if (!a?.projeto.ativo || a.situacao === "CANCELADO") return metadataDaEmpresa(null, { titulo: "Aditivo" });
  if (await aditivoVencidoNoLink(token)) return metadataLinkVencido(a.projeto.empresaId, caminho);
  // G5: a prévia do link com a empresa da obra, nunca o Frivo
  return metadataDaEmpresa(a.projeto.empresaId, { titulo: `Aditivo ${a.numero} da obra ${a.projeto.numero}`, caminho });
}

/**
 * O aditivo do contrato que o cliente abre pelo link (O-6): o motivo, os itens novos, os acréscimos e supressões, o valor
 * do contrato antes e depois e o prazo; aprova com nome e assinatura, ou recusa com o motivo. Nunca custos.
 */
async function AditivoObraPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await carregarDocumentoAditivo({ token });
  if (!a) notFound();
  if (await rascunhoParaQuemAbre({ status: a.situacao, empresaId: a.empresaId })) return <DocumentoEmRevisao empresa={await empresaDoToken("aditivo", token)} tipo="aditivo" />;
  if (await aditivoVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("aditivo", token)} />;
  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <header className="bg-white border-b border-surface-border py-4 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            {a.empresa.logo && /^data:image\//.test(a.empresa.logo) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.empresa.logo} alt="" className="h-10 w-auto max-w-[8rem] object-contain" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{a.empresa.nome}</p>
              <p className="text-xs text-ink-muted truncate">{[a.empresa.cnpj && `CNPJ ${formatarDocumento(a.empresa.cnpj)}`, a.empresa.telefone, a.empresa.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <a href={`/obra/aditivo/${token}/pdf`} target="_blank" rel="noopener noreferrer" data-baixar-aditivo
            className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium">
            <Download className="w-4 h-4" aria-hidden /> PDF
          </a>
        </div>
      </header>

      <main className="flex-1 py-6 px-4">
        <div className="max-w-5xl mx-auto space-y-4">
          {a.aprovacao && (
            <ResultadoDaResposta className="flex items-center gap-2 bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-4 py-3" data-aviso-aprovado>
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> Aprovado por {a.aprovacao.nome} em {formatarData(a.aprovacao.em, "dd/MM/yyyy 'às' HH:mm")}.
            </ResultadoDaResposta>
          )}
          {a.recusaMotivo && (
            <ResultadoDaResposta className="flex items-center gap-2 bg-white border border-surface-border rounded-card px-4 py-3 text-sm text-ink" data-aviso-recusado>
              <AlertTriangle className="w-5 h-5 shrink-0 text-atencao" aria-hidden /> Recusado: {a.recusaMotivo}
            </ResultadoDaResposta>
          )}
          {a.situacao === "RASCUNHO" && (
            <p className="flex items-center gap-2 bg-white border border-surface-border rounded-card px-4 py-3 text-sm text-ink" data-aviso-revisao>
              <AlertTriangle className="w-5 h-5 shrink-0 text-atencao" aria-hidden /> Aditivo em revisão pela empresa.
            </p>
          )}

          <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4">
            <h1 className="text-xl font-bold text-ink">{a.aditivo.titulo} ao contrato</h1>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Obra</dt><dd className="text-ink">{a.obra.numero} · {a.obra.titulo}</dd></div>
              <div><dt className="text-xs text-ink-muted">Cliente</dt><dd className="text-ink">{a.obra.cliente}</dd></div>
              <div><dt className="text-xs text-ink-muted">Data</dt><dd className="text-ink">{dataBR(a.aditivo.data)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Tipo</dt><dd className="text-ink">{textoTipos(a.aditivo.tipos)}</dd></div>
            </dl>
            <div><h2 className="text-base font-semibold text-ink">Motivo</h2><p className="text-sm text-ink whitespace-pre-line break-words">{a.aditivo.motivo}</p></div>

            {a.novos.length > 0 && (
              <div className="space-y-2" data-itens-novos>
                <h2 className="text-base font-semibold text-ink">Itens novos</h2>
                <ul className="divide-y divide-surface-border/60 text-sm">
                  {a.novos.map((l, i) => (
                    <li key={i} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="text-ink break-words">{l.codigo ? <span className="text-ink-muted">{l.codigo} </span> : null}{l.descricao}</p>
                        <p className="text-xs text-ink-muted tabular-nums">{l.capitulo} · {textoNumero(l.quantidade)} {l.unidade} × {reais(l.valorUnitario)}</p></div>
                      <span className="tabular-nums font-medium shrink-0">{reais(l.valor)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {a.alteracoes.length > 0 && (
              <div className="space-y-2" data-alteracoes>
                <h2 className="text-base font-semibold text-ink">Acréscimos e supressões</h2>
                <ul className="divide-y divide-surface-border/60 text-sm">
                  {a.alteracoes.map((l, i) => (
                    <li key={i} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="text-ink break-words">{l.codigo ? <span className="text-ink-muted">{l.codigo} </span> : null}{l.descricao}</p>
                        <p className="text-xs text-ink-muted tabular-nums">{textoNumero(l.quantidadeAnterior)} → {textoNumero(l.quantidadeNova)} {l.unidade} × {reais(l.valorUnitario)}</p></div>
                      <span className="tabular-nums font-medium shrink-0">{sinal(l.valor)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm border-t border-surface-border pt-3" data-valores-aditivo>
              {a.valores.contratoAntes !== null && <div><dt className="text-xs text-ink-muted">Contrato antes</dt><dd className="text-ink tabular-nums">{reais(a.valores.contratoAntes)}</dd></div>}
              <div><dt className="text-xs text-ink-muted">Este aditivo</dt><dd className="text-ink font-semibold tabular-nums" data-valor-aditivo>{sinal(a.valores.aditivo)}</dd></div>
              {a.valores.contratoDepois !== null && <div><dt className="text-xs text-ink-muted">Contrato com este aditivo</dt><dd className="text-ink tabular-nums">{reais(a.valores.contratoDepois)}</dd></div>}
              {a.prazo && <div><dt className="text-xs text-ink-muted">Prazo final</dt><dd className="text-ink tabular-nums" data-prazo-aditivo>{a.prazo.anterior ? `De ${dataBR(a.prazo.anterior)} para ${dataBR(a.prazo.novo)}` : dataBR(a.prazo.novo)}</dd></div>}
            </dl>
            {a.aditivo.observacao && <p className="text-sm text-ink-muted whitespace-pre-line break-words">{a.aditivo.observacao}</p>}
          </section>

          {a.podeResponder && (
            <AprovacaoMedicaoObra token={token} pedeAssinatura titulo={a.aditivo.titulo}
              documento={{ api: `/api/publico/obras/aditivos/${token}`, tituloAprovar: `Aprovar o ${a.aditivo.titulo.toLowerCase()}`, tituloRecusar: `Recusar o ${a.aditivo.titulo.toLowerCase()}`, botaoAprovar: "Aprovar aditivo", botaoRecusar: "Recusar aditivo" }} />
          )}
        </div>
      </main>
      <footer className="bg-white border-t border-surface-border py-5 text-center text-xs text-ink-subtle">
        <p>{a.empresa.nome}{a.empresa.email && ` · ${a.empresa.email}`}</p>
        <p className="mt-1">Documento eletrônico</p>
      </footer>
    </div>
  );
}

export default paginaDoLink(AditivoObraPublicoPage);
