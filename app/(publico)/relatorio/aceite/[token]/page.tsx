import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { CheckCircle2, ChevronDown, ClipboardCheck } from "lucide-react";
import { relatorioInterno } from "@/lib/relatorio-os/dados";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { executadoPorDaOs } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { AceitePublico } from "@/components/os/aceite-publico";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { getPortalBranding } from "@/lib/portal-server";
import { getPortalSession } from "@/lib/auth-portal";
import { aceitePorToken, pedeAvaliacao } from "@/lib/os/aceite-server";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { osCancelada } from "@/lib/publico/cancelado";
import { rotuloDaOs, temRessalva } from "@/lib/os/aceite";
import { formatarData } from "@/lib/utils";
import { aceiteVencidoNoLink } from "@/lib/publico/validade-server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { RelatorioEmRevisao } from "@/components/public/relatorio-em-revisao";
import { metadataCancelado, metadataDaOs, metadataLinkVencido } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

/** G5: a prévia do link no WhatsApp com a empresa da OS ("Relatório de serviço - OS-4479"), nunca o Frivo */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const aceite = await aceitePorToken(token);
  const caminho = `/relatorio/aceite/${encodeURIComponent(token)}`;
  if (aceite && osCancelada(aceite.ordemServico.status)) return metadataCancelado(aceite.empresaId, caminho);
  if (aceite && await aceiteVencidoNoLink(token)) return metadataLinkVencido(aceite.empresaId, caminho);
  return metadataDaOs(aceite?.ordemServico.id, { caminho });
}

/**
 * Link público do ACEITE: o cliente vê de qual OS se trata (número, data, o que foi feito, os
 * equipamentos atendidos — o próprio relatório da OS, versão do cliente) e SÓ ENTÃO confirma.
 * Sem login: quem tem o token confirma. Depois de confirmado, a página mostra quem confirmou e quando.
 */
async function AceitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await aceiteVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("aceite", token)} />;
  const aceite = await aceitePorToken(token);
  if (!aceite) notFound();
  const os = aceite.ordemServico;
  // SEG-12: OS cancelada, o link do aceite mostra só "cancelado" (antes: o resumo e o relatório inteiro, sem o botão)
  if (osCancelada(os.status)) return <DocumentoCancelado empresa={await empresaDoToken("aceite", token)} />;
  // DOC-23: as fotos não vão dentro do HTML; cada uma aponta para /relatorio/aceite/<token>/foto/<ref> (miniatura; a cheia no toque)
  const r = await relatorioInterno(os.id, aceite.empresaId, { fotos: "referencia", atualizarResumo: true });
  if (!r) notFound();
  // O modelo exige responsável técnico: sem a assinatura dele, o relatório não sai
  if (r.rt?.situacao === "PENDENTE") return <RelatorioEmRevisao empresa={await empresaDoToken("aceite", token)} />;
  const dados = linkarDocumento(r.dados, { base: `/relatorio/aceite/${encodeURIComponent(token)}/foto` });
  const [executadoPor, marca] = await Promise.all([executadoPorDaOs(os.id, aceite.empresaId), getPortalBranding(aceite.empresaId)]);
  const empresaNome = nomeExibido(dados.empresa);
  // Quem está logado no portal DESTE cliente já vem com o nome e ganha o caminho de volta
  const sessao = await getPortalSession().catch(() => null);
  const noPortal = !!sessao?.user && sessao.user.clienteId === os.clienteId && sessao.user.empresaId === aceite.empresaId;

  const confirmado = aceite.situacao === "CONFIRMADO";
  const comRessalva = temRessalva(aceite);
  const disponivel = !confirmado && os.status === "CONCLUIDA";
  const numero = rotuloDaOs(os.numero);
  const servico = dados.tipos.join(", ") || "Atendimento";
  const atendidos = dados.resultado.atendidos;

  return (
    <div className="min-h-screen flex flex-col" data-pagina-aceite={confirmado ? "CONFIRMADO" : disponivel ? "PENDENTE" : "INDISPONIVEL"}>
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          {/* G5: o link vai só para o cliente: o topo é o da empresa da OS (logo e nome), nunca o do Frivo */}
          <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
          {noPortal && <Link href="/portal/dashboard" className="text-sm font-medium text-primary-600 hover:underline" data-voltar-portal>Voltar ao portal</Link>}
        </div>
      </header>

      <main className="flex-1 py-6 px-3 sm:px-4">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* De QUAL serviço se trata, antes de qualquer botão */}
          <section className="bg-white rounded-card shadow-card p-5 sm:p-6 space-y-3" data-aceite-resumo>
            <p className="text-xs uppercase tracking-wider text-ink-muted flex items-center gap-1.5"><ClipboardCheck className="w-4 h-4" aria-hidden /> Confirmação de serviço · {empresaNome}</p>
            <h1 className="text-2xl font-bold text-ink" data-aceite-os>{numero}</h1>
            {/* G8: o local atendido junto do número */}
            {dados.local && <p className="-mt-2 text-base font-semibold text-ink break-words" data-aceite-local>{dados.local.nome}</p>}
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Serviço</dt><dd className="font-medium text-ink" data-aceite-servico>{servico}</dd></div>
              <div><dt className="text-xs text-ink-muted">Concluído em</dt><dd className="font-medium text-ink" data-aceite-data>{os.dataConclusao ? formatarData(os.dataConclusao, "dd/MM/yyyy HH:mm") : "—"}</dd></div>
              <div><dt className="text-xs text-ink-muted">Equipamentos atendidos</dt><dd className="font-medium text-ink" data-aceite-equipamentos>{atendidos}</dd></div>
            </dl>
            {/* Jornada 20/12: "O que foi pedido" saiu daqui: o mesmo texto vem logo abaixo, em "Descrição do serviço" */}
            {confirmado ? (
              <ResultadoDaResposta className="bg-ok-claro border border-ok/20 rounded-lg px-4 py-3 flex items-start gap-2" data-aceite-confirmado={comRessalva ? "RESSALVA" : "SIMPLES"}>
                <CheckCircle2 className="w-5 h-5 text-ok-texto shrink-0 mt-0.5" aria-hidden />
                {/* DOC-22: quem, quando, ressalva e estrelas já estão em "Aceite do cliente", no documento abaixo */}
                <div>
                  <p className="text-sm font-semibold text-ok-texto" data-aceite-confirmado-titulo>
                    {comRessalva ? "Serviço confirmado, com ressalva," : "Serviço confirmado"}{aceite.confirmadoEm ? ` em ${formatarData(aceite.confirmadoEm)}` : ""}.
                  </p>
                  {comRessalva && <p className="text-xs text-ink-muted" data-aceite-ressalva-registrada>{empresaNome} foi avisada.</p>}
                </div>
              </ResultadoDaResposta>
            ) : disponivel ? (
              <a href="#confirmar" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 hover:underline" data-ir-confirmar>
                Leia o relatório abaixo e confirme no fim da página <ChevronDown className="w-4 h-4" aria-hidden />
              </a>
            ) : (
              <p className="bg-surface-alt border border-surface-border rounded-lg px-4 py-3 text-sm text-ink-muted" data-aceite-indisponivel>
                Este serviço voltou a ficar em andamento. A confirmação abre de novo quando ele for concluído.
              </p>
            )}
          </section>

          <div className="bg-white rounded-card shadow-card p-4 sm:p-6 md:p-10" data-aceite-relatorio>
            <RelatorioOsDocumento dados={dados} config={r.config} executadoPor={executadoPor} recolher />
          </div>

          {disponivel && (
            <AceitePublico token={token} rotulo={`${numero}${os.dataConclusao ? `, concluída em ${formatarData(os.dataConclusao)}` : ""}`} nomeSugerido={noPortal ? sessao!.user.name : null}
              pedirAvaliacao={await pedeAvaliacao(aceite.empresaId)} />
          )}
        </div>
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}

export default paginaDoLink(AceitePage);
