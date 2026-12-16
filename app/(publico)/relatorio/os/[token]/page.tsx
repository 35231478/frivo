import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { relatorioPorToken } from "@/lib/relatorio-os/dados";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { executadoPorDoToken } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { RelatorioEnvio } from "@/components/relatorio/relatorio-envio";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { SeletorIdioma } from "@/components/relatorio/seletor-idioma";
import { idiomaDoEndereco, linkNoIdioma, textosRelatorio } from "@/lib/relatorio-os/idioma";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Relatório da OS", robots: { index: false, follow: false } };

/** Link público do relatório da OS = VERSÃO DO CLIENTE (só as seções que o cliente vê). */
export default async function RelatorioOsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Promise<{ idioma?: string | string[] }> }) {
  const { token } = await params;
  // O seletor PT EN ES do Field: o idioma vem no endereço (sem ele, português)
  const idioma = idiomaDoEndereco((await searchParams)?.idioma);
  const base = `/relatorio/os/${token}`;
  // As fotos não vão dentro do HTML: cada uma aponta para /relatorio/os/<token>/foto/<ref> (miniatura; a cheia no toque)
  const r = await relatorioPorToken(token, { fotos: "referencia" });
  if (!r) notFound();
  const dados = linkarDocumento(r.dados, { base: `/relatorio/os/${encodeURIComponent(token)}/foto` });
  const [config, executadoPor] = await Promise.all([getConfigRelatorio(r.empresaId), executadoPorDoToken(token)]);
  const empresaNome = dados.empresa.nomeFantasia ?? dados.empresa.nome;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <FrivoLogo size="sm" showSubtitle={false} variant="dark" />
          <div className="flex items-center gap-2 flex-wrap">
            <SeletorIdioma base={base} atual={idioma} />
            <RelatorioEnvio token={token} numero={dados.numeroRelatorio ?? dados.numeroOs} empresaNome={empresaNome} emailDestino={dados.envio.email} whatsappDestino={dados.envio.whatsapp} publicPath={base} consulta={linkNoIdioma("", idioma)} rotulos={{ imprimir: textosRelatorio(idioma).imprimirPdf, email: textosRelatorio(idioma).enviarEmail }} />
          </div>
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
