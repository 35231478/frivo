import { notFound } from "next/navigation";
import { relatorioPorToken } from "@/lib/relatorio-os/dados";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { executadoPorDoToken } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { idiomaDoEndereco } from "@/lib/relatorio-os/idioma";
import { metadataImpressaoRelatorio } from "@/lib/impressao/titulo-arquivo-server";
import { relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { RelatorioEmRevisao } from "@/components/public/relatorio-em-revisao";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  return metadataImpressaoRelatorio((await params).token);
}

/** PDF/impressão do link público = VERSÃO DO CLIENTE. */
async function ImprimirRelatorioOsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Promise<{ idioma?: string | string[] }> }) {
  const { token } = await params;
  const idioma = idiomaDoEndereco((await searchParams)?.idioma);
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await relatorioVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("relatorio", token)} />;
  // As fotos vêm pela rota de foto do link, já no tamanho de impressão (não dentro do HTML)
  const r = await relatorioPorToken(token, { fotos: "referencia", atualizarResumo: true });
  if (!r) notFound();
  if (osCancelada(r.dados.status)) return <DocumentoCancelado empresa={await empresaDoToken("relatorio", token)} />; // SEG-12
  // O modelo exige responsável técnico: sem a assinatura dele, o relatório não sai
  if (r.rt?.situacao === "PENDENTE") return <RelatorioEmRevisao empresa={await empresaDoToken("relatorio", token)} />;
  const dados = linkarDocumento(r.dados, { base: `/relatorio/os/${encodeURIComponent(token)}/foto` }, true);
  const executadoPor = await executadoPorDoToken(token);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <RelatorioOsDocumento dados={dados} config={r.config} executadoPor={executadoPor} idioma={idioma} />
        </div>
        <AutoPrint />
      </div>
    </>
  );
}

export default paginaDoLink(ImprimirRelatorioOsPage);
