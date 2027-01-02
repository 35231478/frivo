import { parcelasDaFatura } from "@/lib/faturamento/parcelas-da-fatura";
import { notFound } from "next/navigation";
import { orgaoDaFatura } from "@/lib/contratos/publico-server";
import { prisma } from "@/lib/prisma";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { RelatoriosDaMedicaoSecoes } from "@/components/medicao/relatorios-da-medicao";
import { relatoriosDaMedicao } from "@/lib/medicao-relatorios-server";
import { EstiloFolha } from "@/components/documento/estilo-documento";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { metadataImpressaoMedicao } from "@/lib/impressao/titulo-arquivo-server";
import { abertaPeloPortal } from "@/lib/portal/fatura-portal";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { medicaoCancelada } from "@/lib/publico/cancelado";
import { medicaoVencidaNoLink } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { DocumentoEmRevisao } from "@/components/public/documento-cancelado";
import { metadataDoRascunho, rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { LinkVencido } from "@/components/public/link-vencido";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

type Busca = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }) {
  const rascunho = await metadataDoRascunho("fatura", (await params).token);
  if (rascunho) return rascunho;
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  const limite = await tituloDoLimite();
  if (limite) return limite;
  return metadataImpressaoMedicao(token, abertaPeloPortal(sp));
}

async function ImprimirMedicaoPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }) {
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  const peloPortal = abertaPeloPortal(sp);

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: { empresa: true, cliente: true, itens: { orderBy: { ordem: "asc" }, include: { servico: { select: { retInss: true } } } } },
  });
  if (!medicao) notFound();
  // SEG-12: cancelada, a impressão também mostra só "cancelado"
  if (medicaoCancelada(medicao.status)) return <DocumentoCancelado empresa={await empresaDoLink(medicao.empresaId)} />;
  if (await rascunhoParaQuemAbre(medicao)) return <DocumentoEmRevisao empresa={await empresaDoLink(medicao.empresaId)} tipo="fatura" />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await medicaoVencidaNoLink(medicao)) return <LinkVencido empresa={await empresaDoLink(medicao.empresaId)} />;

  // DOC-42: as mesmas seções da página (consolidado, resumo mensal e relatórios do mês), com as fotos por referência
  // no tamanho de impressão (DOC-44)
  const [relatorios, orgao, parcelas] = await Promise.all([relatoriosDaMedicao(medicao, true), orgaoDaFatura(medicao.empresaId, medicao.contratoId), parcelasDaFatura(medicao)]);

  return (
    <>
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-6 print:min-h-0 print:bg-white print:py-0 space-y-6">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas>
          <MedicaoDocumento medicao={comCpfMascarado(medicao)} empresa={medicao.empresa} cliente={medicao.cliente} fatura={peloPortal} orgao={orgao} parcelas={parcelas} />
        </div>
        <RelatoriosDaMedicaoSecoes dados={relatorios} impressao
          classeCartao="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" />
        <AutoPrint />
      </div>
    </>
  );
}

export default paginaDoLink(ImprimirMedicaoPage);
