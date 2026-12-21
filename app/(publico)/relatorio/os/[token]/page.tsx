import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { relatorioPorToken } from "@/lib/relatorio-os/dados";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { executadoPorDoToken } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { RelatorioEnvio } from "@/components/relatorio/relatorio-envio";
import { SeletorIdioma } from "@/components/relatorio/seletor-idioma";
import { idiomaDoEndereco, linkNoIdioma, textosRelatorio } from "@/lib/relatorio-os/idioma";
import { getPortalBranding } from "@/lib/portal-server";
import { abertaPeloPortal, ROTULO_IMPRIMIR_PORTAL } from "@/lib/portal/paginas-publicas";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { Printer } from "lucide-react";
import { relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { LinkVencido } from "@/components/public/link-vencido";
import { metadataDoRelatorioPorToken } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

/** G5: a prévia do link com a empresa da OS ("Relatório de serviço - OS-4479"), nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return metadataDoRelatorioPorToken(token, `/relatorio/os/${encodeURIComponent(token)}`);
}

/** Link público do relatório da OS = VERSÃO DO CLIENTE (só as seções que o cliente vê). */
export default async function RelatorioOsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Promise<{ idioma?: string | string[]; origem?: string | string[] }> }) {
  const { token } = await params;
  const sp = await searchParams;
  // PC2-19: aberto pelo portal, o topo é o da empresa e só tem "Imprimir / PDF" (idioma e envio são do escritório)
  const peloPortal = abertaPeloPortal(sp);
  // O seletor PT EN ES do Field: o idioma vem no endereço (sem ele, português)
  const idioma = idiomaDoEndereco(sp?.idioma);
  const base = `/relatorio/os/${token}`;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await relatorioVencidoNoLink(token)) return <LinkVencido />;
  // As fotos não vão dentro do HTML: cada uma aponta para /relatorio/os/<token>/foto/<ref> (miniatura; a cheia no toque)
  const r = await relatorioPorToken(token, { fotos: "referencia", atualizarResumo: true });
  if (!r) notFound();
  // SEG-12: OS cancelada, a versão do cliente mostra só "cancelado"
  if (osCancelada(r.dados.status)) return <DocumentoCancelado />;
  const dados = linkarDocumento(r.dados, { base: `/relatorio/os/${encodeURIComponent(token)}/foto` });
  const [config, executadoPor, marca] = await Promise.all([
    getConfigRelatorio(r.empresaId), executadoPorDoToken(token), getPortalBranding(r.empresaId),
  ]);
  const empresaNome = dados.empresa.nomeFantasia ?? dados.empresa.nome;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          {peloPortal ? (
            <>
              <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
              <a href={`${base}/imprimir`} target="_blank" rel="noopener" data-relatorio-imprimir-portal
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 rounded-lg transition-colors">
                <Printer className="w-4 h-4" aria-hidden /> {ROTULO_IMPRIMIR_PORTAL}
              </a>
            </>
          ) : (
            <>
              {/* Jornada 20/12: este é o link que o cliente recebe (Compartilhar › Link do relatório): o topo é o da empresa
                  da OS, como no aceite, nunca o do Frivo. O idioma e o envio continuam ao lado */}
              <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
              <div className="flex items-center gap-2 flex-wrap">
                <SeletorIdioma base={base} atual={idioma} />
                <RelatorioEnvio token={token} numero={dados.numeroRelatorio ?? dados.numeroOs} empresaNome={empresaNome} emailDestino={dados.envio.email} whatsappDestino={dados.envio.whatsapp} publicPath={base} consulta={linkNoIdioma("", idioma)} rotulos={{ imprimir: textosRelatorio(idioma).imprimirPdf, email: textosRelatorio(idioma).enviarEmail }} />
              </div>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 py-6 px-3 sm:px-4">
        <div className="max-w-4xl mx-auto bg-white rounded-card shadow-card p-4 sm:p-6 md:p-10" lang={idioma === "pt" ? "pt-BR" : idioma}>
          <RelatorioOsDocumento dados={dados} config={config} versao="cliente" executadoPor={executadoPor} idioma={idioma} recolher />
        </div>
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}
