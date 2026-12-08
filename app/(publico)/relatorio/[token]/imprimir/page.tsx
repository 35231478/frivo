import { notFound } from "next/navigation";
import { carregarRelatorioPorToken } from "@/lib/relatorio-server";
import { linkarDocumento, linkarRespostas } from "@/lib/relatorio-os/foto-link";
import { RelatorioDocumento } from "@/components/relatorio/relatorio-documento";
import { executadoPorDoRelatorio } from "@/lib/relatorio-os/executado-por-server";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { metadataImpressaoRelatorio } from "@/lib/impressao/titulo-arquivo-server";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  return metadataImpressaoRelatorio((await params).token);
}

export default async function ImprimirRelatorioPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // As fotos vêm pela rota de foto do link, já no tamanho de impressão (não dentro do HTML)
  const dados = await carregarRelatorioPorToken(token, { fotos: "referencia" });
  if (!dados) notFound();
  const link = { base: `/relatorio/${encodeURIComponent(token)}/foto` };
  const { relatorio, empresa, equipamentos } = dados;
  const { blocos, adicionais, fotosServico } = linkarDocumento({ blocos: dados.blocos, adicionais: dados.adicionais, fotosServico: dados.fotosServico }, link, true);
  const os = { ...dados.os, atividades: dados.os.atividades.map((a) => ({ ...a, respostas: linkarRespostas(a.respostas, link, true) })) };
  const executadoPor = await executadoPorDoRelatorio(relatorio);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print {
          html, body { background: white !important; }
          .print-hide { display: none !important; }
        }
      `}</style>
      <div className="min-h-screen bg-surface-page py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <RelatorioDocumento relatorio={relatorio} empresa={empresa} os={os} equipamentos={equipamentos} blocos={blocos} adicionais={adicionais} fotosServico={fotosServico} executadoPor={executadoPor} />
        </div>
        <AutoPrint />
      </div>
    </>
  );
}
