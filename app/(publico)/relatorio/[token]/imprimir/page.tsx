import { notFound, redirect } from "next/navigation";
import { destinoDoRelatorioAntigo } from "@/lib/relatorio-os/destino-unico-server";
import { carregarRelatorioComFotosPeloLink } from "@/lib/relatorio-server";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { RelatorioDocumento } from "@/components/relatorio/relatorio-documento";
import { executadoPorDoRelatorio } from "@/lib/relatorio-os/executado-por-server";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { metadataImpressaoRelatorio } from "@/lib/impressao/titulo-arquivo-server";
import { relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { portalSemValores } from "@/lib/portal/valores-server";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  return metadataImpressaoRelatorio((await params).token);
}

async function ImprimirRelatorioPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await relatorioVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("relatorio", token)} />;
  // Relatório único (c): o endereço antigo abre o relatório da OS (o da atividade, na seção dela); a medição completa fica
  const destino = await destinoDoRelatorioAntigo(token, { imprimir: true });
  if (destino) redirect(destino);
  // As fotos vêm pela rota de foto do link, já no tamanho de impressão (não dentro do HTML)
  const dados = await carregarRelatorioComFotosPeloLink(token, true);
  if (!dados) notFound();
  if (osCancelada(dados.os.status)) return <DocumentoCancelado empresa={await empresaDoToken("relatorio", token)} />; // SEG-12
  const { empresa, equipamentos, os, blocos, adicionais, fotosServico } = dados;
  // SEG-11: o contato do portal sem "Ver valores" vê o relatório sem o valor
  const relatorio = (await portalSemValores(dados.relatorio.empresaId, os.clienteId)) ? { ...dados.relatorio, valorFinanceiro: null } : dados.relatorio;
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
          <RelatorioDocumento relatorio={comCpfMascarado(relatorio)} empresa={empresa} os={os} equipamentos={equipamentos} blocos={blocos} adicionais={adicionais} fotosServico={fotosServico} executadoPor={executadoPor} />
        </div>
        <AutoPrint />
      </div>
    </>
  );
}

export default paginaDoLink(ImprimirRelatorioPage);
