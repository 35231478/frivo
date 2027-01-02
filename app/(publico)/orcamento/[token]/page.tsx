import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { prisma } from "@/lib/prisma";
import { OrcamentoDocumento } from "@/components/orcamento/orcamento-documento";
import { anexosDoDocumento, equipamentosDoDocumento, INCLUDE_DOCUMENTO_ORCAMENTO, metadataDocumentoOrcamento } from "@/lib/orcamentos/documento-server";
import { metadataDoOrcamento } from "@/lib/publico/previa-server";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { RespostaPublica } from "@/components/orcamento/resposta-publica";
import { versaoDoOrcamento } from "@/lib/publico/ja-respondido";
import { LABELS_STATUS_ORCAMENTO, CLASSE_STATUS_ORCAMENTO, formatarData, cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, ChevronLeft, MessageSquareText, Printer, XCircle } from "lucide-react";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { ehAberturaDaPagina, etapaCiclo, ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { registrarVisualizacao } from "@/lib/orcamentos/ciclo-server";
import { getPortalBranding } from "@/lib/portal-server";
import { getPortalSession } from "@/lib/auth-portal";
import { abertaPeloPortal } from "@/lib/portal/paginas-publicas";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { DocumentoCancelado, DocumentoEmRevisao, OrcamentoEmRevisao } from "@/components/public/documento-cancelado";
import { orcamentoCancelado } from "@/lib/publico/cancelado";
import { metadataDoRascunho, rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { ajusteEmAberto } from "@/lib/orcamentos/ajuste";
import { enviosDoOrcamento, linkVencidoParaQuemAbre } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { PagamentoOrcamento } from "@/components/orcamento/pagamento-orcamento";
import { pagamentoParaQuemAbre } from "@/lib/orcamentos/pagamento-publico-server";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { LinkVencido } from "@/components/public/link-vencido";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

// Título = nome do arquivo ao salvar/imprimir em PDF: "Orçamento 2026-0015 - CLIENTE"
/** G5: a prévia do link com a empresa do orçamento (nome e logo), nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const limite = await tituloDoLimite();
  if (limite) return limite;
  const [documento, previa] = await Promise.all([metadataDocumentoOrcamento(token), metadataDoOrcamento(token)]);
  const rascunho = await metadataDoRascunho("orcamento", token);
  if (rascunho) return rascunho;
  // A aba segue com o nome do arquivo do PDF; a prévia do link, com a empresa e sem o nome do cliente
  return { ...previa, title: documento.title };
}

async function OrcamentoPublicoPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  // PC2-19: aberto pelo portal, o topo é o da empresa (logo e nome), não o do Frivo
  const peloPortal = abertaPeloPortal(await searchParams);

  const orcamento = await prisma.orcamento.findUnique({
    where: { tokenPublico: token },
    include: INCLUDE_DOCUMENTO_ORCAMENTO,
  });

  if (!orcamento) notFound();
  // SEG-12: cancelado, o link mostra só "cancelado" (nada do cliente nem dos valores)
  if (orcamentoCancelado(orcamento.status)) return <DocumentoCancelado empresa={await empresaDoLink(orcamento.empresaId)} />;
  // Desconto acima do limite sem aprovação: nem o link nem o PDF saem, para ninguém
  if (travaDoDesconto(orcamento)) return <OrcamentoEmRevisao empresa={await empresaDoLink(orcamento.empresaId)} />;
  // O rascunho mostra só o aviso a quem não é da empresa: o do ajuste que o cliente pediu ou "em revisão"
  const soAviso = await rascunhoParaQuemAbre(orcamento);
  // PC2-13: o cliente pediu ajuste e o orçamento voltou para a revisão da empresa
  const ajuste = orcamento.status === "RASCUNHO"
    ? ajusteEmAberto(orcamento.status, await prisma.orcamentoEvento.findMany({
        where: { orcamentoId: orcamento.id, empresaId: orcamento.empresaId },
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 20, select: { tipo: true, detalhe: true, criadoEm: true },
      }))
    : null;
  if (soAviso && !ajuste) return <DocumentoEmRevisao empresa={await empresaDoLink(orcamento.empresaId)} tipo="orcamento" />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await linkVencidoParaQuemAbre(orcamento, enviosDoOrcamento(orcamento))) return <LinkVencido empresa={await empresaDoLink(orcamento.empresaId)} />;

  const proposta = orcamento.tipo === "PROPOSTA_CONTRATO";
  const equipamentos = await equipamentosDoDocumento(orcamento);

  // O cliente abriu o link: "Visualizado" (não contam: a própria empresa logada, robô de prévia, prefetch e o service worker)
  const sessao = await auth().catch(() => null);
  const cab = await headers();
  if (ehAberturaDaPagina(cab)) {
    await registrarVisualizacao(orcamento, { empresaIdSessao: sessao?.user?.empresaId ?? null, ip: ipDaRequisicao(cab), userAgent: cab.get("user-agent") });
  }

  const etapa = etapaCiclo(orcamento); // validade vale até o fim do dia (Brasília)
  const expirado = etapa === "EXPIRADO";
  const cancelado = etapa === "CANCELADO";
  const aprovado = etapa === "APROVADO" || etapa === "CONVERTIDO";
  const recusado = etapa === "RECUSADO";
  const diasIndicados = aprovado ? textoDosDias(orcamento) : null;
  const podeAprovar = etapa === "ENVIADO" || etapa === "VISUALIZADO";
  const marca = await getPortalBranding(orcamento.empresaId);
  // Quem está logado no portal DESTE cliente já vem com o nome e ganha o caminho de volta (como no aceite do serviço)
  const contato = (await getPortalSession().catch(() => null))?.user;
  const noPortal = !!contato && contato.clienteId === orcamento.clienteId && contato.empresaId === orcamento.empresaId;

  return (
    <div className="min-h-screen flex flex-col print:block print:min-h-0">
      {/* Topo */}
      <header className="bg-white border-b border-surface-border py-4 px-6 print:hidden">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          {/* O link vai para o cliente: o topo é o da empresa, nunca o do Frivo */}
          <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
          {!soAviso && <Link
            href={`/orcamento/${token}/imprimir`}
            target="_blank"
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors"
          >
            <Printer className="w-4 h-4" /> Imprimir / PDF
          </Link>}
        </div>
      </header>

      <main className="flex-1 py-8 px-4 print:p-0">
        <div className="max-w-4xl mx-auto space-y-6">
          {noPortal && (
            <Link href="/portal/dashboard" className="-my-3 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-acento hover:underline print:hidden" data-voltar-portal>
              <ChevronLeft className="w-4 h-4" aria-hidden /> Voltar ao portal
            </Link>
          )}
          {/* Aviso de status */}
          {cancelado && (
            <StatusAviso
              tipo="erro"
              titulo="Orçamento cancelado"
              mensagem="Este orçamento foi cancelado. Para uma nova proposta, fale com a empresa."
            />
          )}
          {expirado && (
            <StatusAviso
              tipo="atencao"
              titulo="Orçamento vencido"
              mensagem={`Válido até ${formatarData(orcamento.validadeEm)}. Para uma nova proposta, fale com a empresa.`}
            />
          )}
          {aprovado && (
            <ResultadoDaResposta className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-5 py-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              {/* DOC-52: banner curto; quem aprovou e quando já estão no bloco de aprovação do documento */}
              <div>
                <p className="font-bold" data-aviso-aprovado>Orçamento aprovado.</p>
                {diasIndicados && <p className="text-sm" data-dias-indicados>Dias indicados: {diasIndicados}. A empresa confirma a data.</p>}
              </div>
            </ResultadoDaResposta>
          )}
          {aprovado && <PagamentoOrcamento pagamento={await pagamentoParaQuemAbre(orcamento, noPortal ? contato : null)} />}

          {recusado && (
            <ResultadoDaResposta className="bg-surface-alt border border-surface-border text-ink rounded-card px-5 py-4 flex items-center gap-3" data-aviso-recusado>
              <XCircle className="w-6 h-6 shrink-0 text-atrasado" aria-hidden />
              <div>
                {/* DOC-53: tom de documento ("Proposta recusada em dd/mm."), sem o "Obrigado pelo retorno. Se mudar de ideia…" */}
                <p className="font-bold">Proposta recusada{orcamento.recusadoEm ? ` em ${formatarData(orcamento.recusadoEm, "dd/MM/yyyy")}` : ""}.</p>
                <p className="text-sm text-ink-muted">
                  {orcamento.recusadoPor && `Recusada por ${orcamento.recusadoPor}. `}Para uma nova proposta, fale com a empresa.
                </p>
              </div>
            </ResultadoDaResposta>
          )}

          {/* Varredura 23/12: o documento é longo no celular e a resposta fica no fim; daqui a pessoa vai direto */}
          {podeAprovar && (
            <div className="bg-white border border-surface-border rounded-card px-5 py-4 flex flex-wrap items-center justify-between gap-3 print:hidden" data-aviso-responder>
              <div>
                <p className="font-bold text-ink">Aguardando resposta</p>
                {orcamento.validadeEm && <p className="text-sm text-ink-muted">Válido até {formatarData(orcamento.validadeEm)}.</p>}
              </div>
              <a href="#responder" className="btn-primary min-h-[44px]" data-ir-responder>Responder</a>
            </div>
          )}
          {/* A situação sempre no topo: quem pediu ajuste vê a confirmação sem descer o documento */}
          {ajuste && (
            <ResultadoDaResposta className="bg-white border border-surface-border rounded-card px-5 py-4 flex items-start gap-3" data-aviso-ajuste>
              <MessageSquareText className="w-6 h-6 shrink-0 text-acento" aria-hidden />
              <div className="min-w-0">
                <p className="font-bold text-ink">Ajuste pedido em {formatarData(ajuste.em, "dd/MM/yyyy")}{ajuste.quem ? ` por ${ajuste.quem}` : ""}.</p>
                <p className="text-sm text-ink-muted">A empresa vai revisar o orçamento e enviar de novo.</p>
                <p className="text-sm text-ink mt-2 whitespace-pre-line" data-ajuste-comentario>“{ajuste.comentario}”</p>
              </div>
            </ResultadoDaResposta>
          )}
          {orcamento.status === "RASCUNHO" && !ajuste && (
            <div className="bg-white border border-surface-border rounded-card px-5 py-4 text-center">
              <span className={cn("inline-flex mb-2", CLASSE_STATUS_ORCAMENTO[orcamento.status])}>
                {LABELS_STATUS_ORCAMENTO[orcamento.status]}
              </span>
              <p className="text-sm text-ink-muted">
                Este orçamento ainda não foi enviado. Fale com a empresa.
              </p>
            </div>
          )}

          {/* Documento */}
          {!soAviso && <div className="bg-white rounded-card shadow-card p-6 md:p-10 print:p-0 print:shadow-none" data-documento-orcamento>
            {proposta ? (
              <PropostaDocumento
                orcamento={comCpfMascarado(orcamento)}
                empresa={orcamento.empresa}
                cliente={orcamento.cliente}
                responsavelTecnico={orcamento.responsavelTecnico}
                equipamentos={equipamentos}
                respondeNaTela={podeAprovar}
              />
            ) : (
              <OrcamentoDocumento
                orcamento={comCpfMascarado(orcamento)}
                empresa={orcamento.empresa}
                cliente={orcamento.cliente}
                anexos={anexosDoDocumento(orcamento.anexos, `/api/publico/orcamentos/${token}/anexos`)}
                equipamentos={equipamentos}
                respondeNaTela={podeAprovar}
              />
            )}
          </div>}

          {/* Aprovação */}
          {podeAprovar && <div id="responder" className="scroll-mt-4 print:hidden"><RespostaPublica token={token} versao={versaoDoOrcamento(orcamento)} nomeSugerido={noPortal ? contato.name : null} comDias={!proposta && orcamento.servicos.length > 0} /></div>}
        </div>
      </main>

      <footer className="bg-white border-t border-surface-border py-6 text-center text-xs text-ink-subtle print:hidden">
        <p>
          {nomeExibido(orcamento.empresa)}
          {orcamento.empresa.email && ` · ${orcamento.empresa.email}`}
        </p>
        <p className="mt-1">Documento eletrônico</p>
      </footer>
    </div>
  );
}

function StatusAviso({ tipo, titulo, mensagem }: { tipo: "erro" | "atencao"; titulo: string; mensagem: string }) {
  const classes = tipo === "erro"
    ? "bg-atrasado-claro border-atrasado/40 text-atrasado-texto"
    : "bg-atencao-claro border-atencao/40 text-atencao-texto";
  return (
    <div className={cn("border-2 rounded-card px-5 py-4 flex items-center gap-3", classes)}>
      <AlertTriangle className="w-6 h-6 shrink-0" />
      <div>
        <p className="font-bold">{titulo}</p>
        <p className="text-sm">{mensagem}</p>
      </div>
    </div>
  );
}

export default paginaDoLink(OrcamentoPublicoPage);
