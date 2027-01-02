import type { Metadata } from "next";
import { rotuloEquipamentoCoberto } from "@/lib/equipamento-descricao";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { OrcamentoDocumento } from "@/components/orcamento/orcamento-documento";
import { anexosDoDocumento, INCLUDE_DOCUMENTO_ORCAMENTO, metadataDocumentoOrcamento } from "@/lib/orcamentos/documento-server";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { EstiloFolha } from "@/components/documento/estilo-documento";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { DocumentoCancelado, DocumentoEmRevisao, OrcamentoEmRevisao } from "@/components/public/documento-cancelado";
import { orcamentoCancelado } from "@/lib/publico/cancelado";
import { rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { enviosDoOrcamento, linkVencidoParaQuemAbre } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
// Título = nome do arquivo ao salvar em PDF: "Orçamento 2026-0015 - CLIENTE" (antes: "Imprimir Orçamento | Frivo")
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  return { ...(await metadataDocumentoOrcamento((await params).token)), robots: { index: false, follow: false } };
}

async function ImprimirOrcamentoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const orcamento = await prisma.orcamento.findUnique({
    where: { tokenPublico: token },
    include: INCLUDE_DOCUMENTO_ORCAMENTO,
  });

  if (!orcamento) notFound();
  // SEG-12: cancelado, a impressão também mostra só "cancelado"
  if (orcamentoCancelado(orcamento.status)) return <DocumentoCancelado empresa={await empresaDoLink(orcamento.empresaId)} />;
  // Desconto acima do limite sem aprovação: nem o link nem o PDF saem, para ninguém
  if (travaDoDesconto(orcamento)) return <OrcamentoEmRevisao empresa={await empresaDoLink(orcamento.empresaId)} />;
  if (await rascunhoParaQuemAbre(orcamento)) return <DocumentoEmRevisao empresa={await empresaDoLink(orcamento.empresaId)} tipo="orcamento" />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await linkVencidoParaQuemAbre(orcamento, enviosDoOrcamento(orcamento))) return <LinkVencido empresa={await empresaDoLink(orcamento.empresaId)} />;

  const proposta = orcamento.tipo === "PROPOSTA_CONTRATO";
  const equipamentos = proposta && orcamento.equipamentosCobertos.length
    ? (await prisma.equipamento.findMany({
        where: { id: { in: orcamento.equipamentosCobertos }, empresaId: orcamento.empresaId },
        select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } } },
      })).map((e) => ({ id: e.id, rotulo: rotuloEquipamentoCoberto(e) }))
    : [];

  return (
    <>
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas>
          {proposta ? (
            <PropostaDocumento
              orcamento={comCpfMascarado(orcamento)}
              empresa={orcamento.empresa}
              cliente={orcamento.cliente}
              responsavelTecnico={orcamento.responsavelTecnico}
              equipamentos={equipamentos}
            />
          ) : (
            <OrcamentoDocumento
              orcamento={comCpfMascarado(orcamento)}
              empresa={orcamento.empresa}
              cliente={orcamento.cliente}
              anexos={anexosDoDocumento(orcamento.anexos, `/api/publico/orcamentos/${token}/anexos`)}
            />
          )}
        </div>
        <AutoPrint />
      </div>
    </>
  );
}

export default paginaDoLink(ImprimirOrcamentoPage);
