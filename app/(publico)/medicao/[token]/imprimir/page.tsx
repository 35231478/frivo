import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { RelatoriosDaMedicaoSecoes } from "@/components/medicao/relatorios-da-medicao";
import { relatoriosDaMedicao } from "@/lib/medicao-relatorios-server";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { metadataImpressaoMedicao } from "@/lib/impressao/titulo-arquivo-server";
import { abertaPeloPortal } from "@/lib/portal/fatura-portal";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { medicaoCancelada } from "@/lib/publico/cancelado";
import { medicaoVencidaNoLink } from "@/lib/publico/validade-server";
import { LinkVencido } from "@/components/public/link-vencido";

type Busca = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }) {
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  return metadataImpressaoMedicao(token, abertaPeloPortal(sp));
}

export default async function ImprimirMedicaoPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }) {
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  const peloPortal = abertaPeloPortal(sp);

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: { empresa: true, cliente: true, itens: { orderBy: { ordem: "asc" } } },
  });
  if (!medicao) notFound();
  // SEG-12: cancelada, a impressão também mostra só "cancelado"
  if (medicaoCancelada(medicao.status)) return <DocumentoCancelado />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await medicaoVencidaNoLink(medicao)) return <LinkVencido />;

  // DOC-42: as mesmas seções da página (consolidado, resumo mensal e relatórios do mês), com as fotos por referência
  // no tamanho de impressão (DOC-44)
  const relatorios = await relatoriosDaMedicao(medicao, true);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-6 print:min-h-0 print:bg-white print:py-0 space-y-6">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <MedicaoDocumento medicao={medicao} empresa={medicao.empresa} cliente={medicao.cliente} fatura={peloPortal} />
        </div>
        <RelatoriosDaMedicaoSecoes dados={relatorios} impressao
          classeCartao="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" />
        <AutoPrint />
      </div>
    </>
  );
}
