import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import { parcelasDaFatura } from "@/lib/faturamento/parcelas-da-fatura";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { orgaoDaFatura } from "@/lib/contratos/publico-server";
import { prisma } from "@/lib/prisma";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { MedicaoEnvio } from "@/components/medicao/medicao-envio";
import { AprovacaoMedicao } from "@/components/medicao/aprovacao-medicao";
import { RelatoriosDaMedicaoSecoes } from "@/components/medicao/relatorios-da-medicao";
import { relatoriosDaMedicao } from "@/lib/medicao-relatorios-server";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { getPortalBranding } from "@/lib/portal-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { LABELS_STATUS_MEDICAO, CLASSE_STATUS_MEDICAO, formatarData, cn } from "@/lib/utils";
import { CheckCircle2 } from "lucide-react";
import { referenciaNota } from "@/lib/faturamento/fatura";
import { emailCobranca, whatsappCobranca } from "@/lib/cliente/cobranca-destino";
import { abertaPeloPortal, tituloDaFaturaNoPortal } from "@/lib/portal/fatura-portal";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { medicaoCancelada } from "@/lib/publico/cancelado";
import { escritorioLogado, medicaoVencidaNoLink } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { DocumentoEmRevisao } from "@/components/public/documento-cancelado";
import { metadataDoRascunho, rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { LinkVencido } from "@/components/public/link-vencido";
import { metadataCancelado, metadataDaEmpresa, metadataLinkVencido } from "@/lib/publico/previa-server";

type Busca = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }): Promise<Metadata> {
  const rascunho = await metadataDoRascunho("fatura", (await params).token);
  if (rascunho) return rascunho;
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  const m = await prisma.medicao.findUnique({ where: { tokenPublico: token }, select: { numero: true, avulsa: true, status: true, empresaId: true, clienteId: true, criadoEm: true, dataEnvio: true, linkEnviadoEm: true } });
  // G5: a prévia do link com a empresa da medição (nome e logo), nunca o Frivo
  const caminho = `/medicao/${encodeURIComponent(token)}`;
  if (m && medicaoCancelada(m.status)) return metadataCancelado(m.empresaId, caminho);
  if (m && await medicaoVencidaNoLink(m)) return metadataLinkVencido(m.empresaId, caminho);
  // PC2-11: aberta pelo portal, "Fatura 9001" no título
  const titulo = !m ? "Fatura" : abertaPeloPortal(sp) ? tituloDaFaturaNoPortal(m.numero) : referenciaNota(m);
  return metadataDaEmpresa(m?.empresaId, { titulo, caminho });
}

async function MedicaoPublicaPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams?: Busca }) {
  const [{ token }, sp] = await Promise.all([params, searchParams ?? Promise.resolve({})]);
  // PC2-11: aberta pelo "Ver a fatura" do portal, a página diz Fatura e não oferece o envio por e-mail e WhatsApp,
  // que é ação do escritório (fica o Imprimir / PDF)
  const peloPortal = abertaPeloPortal(sp);

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: {
      empresa: true,
      cliente: true,
      itens: { orderBy: { ordem: "asc" }, include: { servico: { select: { retInss: true } } } },
    },
  });

  if (!medicao) notFound();
  // SEG-12: cancelada, o link mostra só "cancelado" (antes: o aviso em cima e o documento inteiro, com CNPJ e valores)
  if (medicaoCancelada(medicao.status)) return <DocumentoCancelado empresa={await empresaDoLink(medicao.empresaId)} />;
  if (await rascunhoParaQuemAbre(medicao)) return <DocumentoEmRevisao empresa={await empresaDoLink(medicao.empresaId)} tipo="fatura" />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await medicaoVencidaNoLink(medicao)) return <LinkVencido empresa={await empresaDoLink(medicao.empresaId)} />;

  const doc = "Fatura";
  const aguardando = medicao.status === "AGUARDANDO_APROVACAO";
  const jaAprovada = !!medicao.assinaturaUrl;

  // Documento integrado: o relatório consolidado e, na medição mensal de contrato (D1), o resumo do período e os
  // relatórios do mês. DOC-44: tudo em paralelo, com as fotos por referência (lib/medicao-relatorios-server)
  const [relatorios, contatos, comEnvio, marca, orgao, parcelas] = await Promise.all([
    relatoriosDaMedicao(medicao),
    Promise.all([emailCobranca(medicao.cliente), whatsappCobranca(medicao.cliente)]),
    // Em rascunho, o envio fica na ficha da fatura, que a marca como enviada: por aqui o cliente receberia um link só com o aviso
    medicao.status !== "RASCUNHO" && escritorioLogado(medicao.empresaId),
    getPortalBranding(medicao.empresaId),
    orgaoDaFatura(medicao.empresaId, medicao.contratoId),
    parcelasDaFatura(medicao),
  ]);

  return (
    <div className="min-h-screen flex flex-col print:block print:min-h-0">
      <header className="bg-white border-b border-surface-border py-4 px-6 print:hidden">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          {/* O link vai para o cliente: o topo é o da empresa, nunca o do Frivo (PC2-19 fazia só pelo portal) */}
          <TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />
          <MedicaoEnvio token={token} numero={medicao.numero} avulsa={medicao.avulsa} soImprimir={peloPortal} comEnvio={comEnvio} empresaNome={nomeExibido(medicao.empresa)} emailDestino={comEnvio ? contatos[0] : null} whatsappDestino={comEnvio ? contatos[1] : null} />
        </div>
      </header>

      <main className="flex-1 py-8 px-4 print:p-0">
        <div className="max-w-4xl mx-auto space-y-6">
          {jaAprovada && (
            <ResultadoDaResposta className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-5 py-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-bold" data-banner-aprovada>{doc} aprovada.</p>
                <p className="text-sm">
                  Aprovada por {medicao.assinadoPor} em {formatarData(medicao.dataAprovacao, "dd/MM/yyyy 'às' HH:mm")}.
                </p>
              </div>
            </ResultadoDaResposta>
          )}

          <div className="bg-white rounded-card shadow-card p-6 md:p-10 print:p-0 print:shadow-none">
            <MedicaoDocumento medicao={comCpfMascarado(medicao)} empresa={medicao.empresa} cliente={medicao.cliente} fatura={peloPortal} orgao={orgao} parcelas={parcelas} />
          </div>

          <RelatoriosDaMedicaoSecoes dados={relatorios} classeCartao="bg-white rounded-card shadow-card p-6 md:p-10 print:p-0 print:shadow-none" />

          {aguardando && !jaAprovada && <div className="print:hidden"><AprovacaoMedicao token={token} documento={peloPortal ? "fatura" : "medicao"} nomeSugerido={orgao?.fiscalNome} /></div>}
          {medicao.status === "RASCUNHO" && (
            <div className="bg-white border border-surface-border rounded-card px-5 py-4 text-center">
              <span className={cn("inline-flex mb-2", CLASSE_STATUS_MEDICAO[medicao.status])}>
                {LABELS_STATUS_MEDICAO[medicao.status]}
              </span>
              <p className="text-sm text-ink-muted">Esta fatura ainda não foi enviada. Fale com a empresa.</p>
            </div>
          )}
        </div>
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}

export default paginaDoLink(MedicaoPublicaPage);
