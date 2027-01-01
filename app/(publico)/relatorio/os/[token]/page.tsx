import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { relatorioPorToken } from "@/lib/relatorio-os/dados";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { executadoPorDoToken } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { RelatorioEnvio } from "@/components/relatorio/relatorio-envio";
import { SeletorIdioma } from "@/components/relatorio/seletor-idioma";
import { idiomaDoEndereco, linkNoIdioma, textosRelatorio } from "@/lib/relatorio-os/idioma";
import { getPortalBranding } from "@/lib/portal-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { abertaPeloPortal, ROTULO_IMPRIMIR_PORTAL } from "@/lib/portal/paginas-publicas";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { LogIn, Printer } from "lucide-react";
import { AcoesRelatorioAtividade } from "@/components/relatorio/acoes-relatorio-atividade";
import { codigoVerificacao } from "@/lib/relatorio-atividade-link";
import { linkPdfDoRelatorioOs } from "@/lib/relatorio-os/pdf-os-server";
import { confirmacaoNoRelatorio } from "@/lib/relatorio-os/confirmar-recebimento-server";
import { ConfirmarRecebimento } from "@/components/relatorio/confirmar-recebimento";
import { ManterAncora } from "@/components/relatorio/manter-ancora";
import { entradaDoPortalNoLink } from "@/lib/relatorio-os/destino-unico-server";
import { escritorioLogado, relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { RelatorioEmRevisao } from "@/components/public/relatorio-em-revisao";
import { metadataDoRelatorioPorToken } from "@/lib/publico/previa-server";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

/** G5: a prévia do link com a empresa da OS ("Relatório de serviço - OS-4479"), nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return metadataDoRelatorioPorToken(token, `/relatorio/os/${encodeURIComponent(token)}`);
}

/** Link público do relatório da OS = VERSÃO DO CLIENTE (só as seções que o cliente vê). */
async function RelatorioOsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Promise<{ idioma?: string | string[]; origem?: string | string[] }> }) {
  const { token } = await params;
  const sp = await searchParams;
  // PC2-19: aberto pelo portal, o topo é o da empresa e só tem "Imprimir / PDF" (idioma e envio são do escritório)
  const peloPortal = abertaPeloPortal(sp);
  // O seletor PT EN ES do Field: o idioma vem no endereço (sem ele, português)
  const idioma = idiomaDoEndereco(sp?.idioma);
  const base = `/relatorio/os/${token}`;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await relatorioVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("relatorio", token)} />;
  // As fotos não vão dentro do HTML: cada uma aponta para /relatorio/os/<token>/foto/<ref> (miniatura; a cheia no toque)
  const r = await relatorioPorToken(token, { fotos: "referencia", atualizarResumo: true });
  if (!r) notFound();
  // SEG-12: OS cancelada, a versão do cliente mostra só "cancelado"
  if (osCancelada(r.dados.status)) return <DocumentoCancelado empresa={await empresaDoToken("relatorio", token)} />;
  // O modelo exige responsável técnico: sem a assinatura dele, o relatório não sai
  if (r.rt?.situacao === "PENDENTE") return <RelatorioEmRevisao empresa={await empresaDoToken("relatorio", token)} />;
  const dados = linkarDocumento(r.dados, { base: `/relatorio/os/${encodeURIComponent(token)}/foto` });
  const [executadoPor, marca, confirmacao, portal, comEnvio] = await Promise.all([
    executadoPorDoToken(token), getPortalBranding(r.empresaId),
    // Relatório único (c): o link da atividade leva para cá, então o que ele tinha embaixo do relatório vem junto:
    // R14 "Confirmar recebimento" (o mesmo aceite da OS) e R4 a entrada para o portal (aberto pelo portal, já está nele)
    confirmacaoNoRelatorio(r.osId, r.empresaId),
    peloPortal ? null : entradaDoPortalNoLink(r.osId, r.empresaId),
    peloPortal ? false : escritorioLogado(r.empresaId),
  ]);
  const empresaNome = nomeExibido(dados.empresa);

  return (
    <div className="min-h-screen flex flex-col print:block print:min-h-0">
      <header className="bg-white border-b border-surface-border py-4 px-6 print:hidden">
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
                  da OS, como no aceite, nunca o do Frivo. O idioma continua ao lado; o envio, só para o escritório */}
              {/* No celular: a empresa e o idioma numa linha, os botões na de baixo */}
              <div className="min-w-0 max-sm:flex-1 max-sm:basis-0"><TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} /></div>
              <div className="flex items-center gap-2 flex-wrap max-sm:contents">
                <SeletorIdioma base={base} atual={idioma} />
                <RelatorioEnvio token={token} numero={dados.numeroOs} empresaNome={empresaNome} comEnvio={comEnvio} emailDestino={comEnvio ? dados.envio.email : null} whatsappDestino={comEnvio ? dados.envio.whatsapp : null} publicPath={base} consulta={linkNoIdioma("", idioma)} rotulos={{ imprimir: textosRelatorio(idioma).imprimirPdf, email: textosRelatorio(idioma).enviarEmail }} />
              </div>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 py-6 px-3 sm:px-4 print:p-0">
        <div className="max-w-4xl mx-auto bg-white rounded-card shadow-card p-4 sm:p-6 md:p-10 print:p-0 print:shadow-none" lang={idioma === "pt" ? "pt-BR" : idioma}>
          <RelatorioOsDocumento dados={dados} config={r.config} executadoPor={executadoPor} idioma={idioma} recolher />
          {/* O link antigo da atividade chega com #atividade-<id>: a seção fica no topo enquanto as fotos acomodam a página */}
          <ManterAncora />
        </div>
        {confirmacao && <div className="print:hidden"><ConfirmarRecebimento {...confirmacao} /></div>}
        {/* Relatório único (e): o PDF do servidor é o da OS, um só (todas as atividades concluídas), com o código que o
            PDF imprime ao lado do QR. Em português, como o PDF; em outro idioma, o "Imprimir / PDF" do topo */}
        {idioma === "pt" ? (
          <div className="print:hidden"><AcoesRelatorioAtividade pdf={linkPdfDoRelatorioOs(token)} portal={portal} imprimir={false} codigo={codigoVerificacao(token)} /></div>
        ) : portal && (
          <div className="max-w-4xl mx-auto mt-4 flex justify-center print:hidden">
            <a href={portal} target="_blank" rel="noopener noreferrer" data-entrar-portal
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-alt">
              <LogIn className="w-4 h-4" aria-hidden /> Portal do cliente
            </a>
          </div>
        )}
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}

export default paginaDoLink(RelatorioOsPage);
