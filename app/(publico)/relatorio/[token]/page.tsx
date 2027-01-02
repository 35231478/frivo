import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { destinoDoRelatorioAntigo } from "@/lib/relatorio-os/destino-unico-server";
import { carregarRelatorioComFotosPeloLink } from "@/lib/relatorio-server";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { RelatorioDocumento } from "@/components/relatorio/relatorio-documento";
import { executadoPorDoRelatorio } from "@/lib/relatorio-os/executado-por-server";
import { AprovacaoRelatorio } from "@/components/relatorio/aprovacao-relatorio";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { RelatorioEnvio } from "@/components/relatorio/relatorio-envio";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { getPortalBranding } from "@/lib/portal-server";
import { formatarData } from "@/lib/utils";
import { emailCobranca, whatsappCobranca } from "@/lib/cliente/cobranca-destino";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { escritorioLogado, relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { portalSemValores } from "@/lib/portal/valores-server";
import { metadataDoRelatorioPorToken } from "@/lib/publico/previa-server";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

/** G5: a prévia do link com a empresa da OS ("Relatório de serviço - OS-4479"), nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return metadataDoRelatorioPorToken(token, `/relatorio/${encodeURIComponent(token)}`);
}

async function RelatorioPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await relatorioVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("relatorio", token)} />;
  // Relatório único (c): o endereço antigo abre o relatório da OS (o da atividade, na seção dela); a medição completa fica
  const destino = await destinoDoRelatorioAntigo(token);
  if (destino) redirect(destino);
  // As fotos não vão dentro do HTML: cada uma aponta para /relatorio/<token>/foto/<ref> (miniatura; a cheia no toque)
  const dados = await carregarRelatorioComFotosPeloLink(token);
  if (!dados) notFound();
  // SEG-12: OS cancelada, o link do relatório mostra só "cancelado"
  if (osCancelada(dados.os.status)) return <DocumentoCancelado empresa={await empresaDoToken("relatorio", token)} />;
  const { empresa, equipamentos, os, blocos, adicionais, fotosServico } = dados;
  // SEG-11: o contato do portal sem "Ver valores" vê o relatório sem o valor
  const relatorio = (await portalSemValores(dados.relatorio.empresaId, os.clienteId)) ? { ...dados.relatorio, valorFinanceiro: null } : dados.relatorio;

  const aprovado = relatorio.status === "APROVADO";
  const reprovado = relatorio.status === "REPROVADO";
  const podeAprovar = !aprovado && !reprovado;

  const [emailDestino, whatsappDestino, executadoPor, marca, comEnvio] = await Promise.all([
    emailCobranca(os.cliente), whatsappCobranca(os.cliente), executadoPorDoRelatorio(relatorio), getPortalBranding(relatorio.empresaId),
    escritorioLogado(relatorio.empresaId),
  ]);

  return (
    <div className="min-h-screen flex flex-col print:block print:min-h-0">
      <header className="bg-white border-b border-surface-border py-4 px-6 print:hidden">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          {/* Jornada 20/12: o link vai para o cliente: o topo é o da empresa da OS, nunca o do Frivo */}
          <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
          <RelatorioEnvio token={token} numero={os.numero} empresaNome={nomeExibido(empresa)} comEnvio={comEnvio} emailDestino={comEnvio ? emailDestino : null} whatsappDestino={comEnvio ? whatsappDestino : null} />
        </div>
      </header>

      <main className="flex-1 py-8 px-4 print:p-0">
        <div className="max-w-4xl mx-auto space-y-6">
          {aprovado && (
            <ResultadoDaResposta className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-5 py-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-bold">Relatório aprovado.</p>
                <p className="text-sm">Aprovado por {relatorio.assinadoPor} em {formatarData(relatorio.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}.</p>
              </div>
            </ResultadoDaResposta>
          )}
          {reprovado && (
            <div className="bg-atrasado-claro border-2 border-atrasado/40 text-atrasado-texto rounded-card px-5 py-4 flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div><p className="font-bold">Relatório reprovado</p></div>
            </div>
          )}

          <div className="bg-white rounded-card shadow-card p-6 md:p-10 print:p-0 print:shadow-none">
            <RelatorioDocumento relatorio={comCpfMascarado(relatorio)} empresa={empresa} os={os} equipamentos={equipamentos} blocos={blocos} adicionais={adicionais} fotosServico={fotosServico} executadoPor={executadoPor} />
          </div>

          {podeAprovar && <div className="print:hidden"><AprovacaoRelatorio token={token} /></div>}
        </div>
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}

export default paginaDoLink(RelatorioPublicoPage);
