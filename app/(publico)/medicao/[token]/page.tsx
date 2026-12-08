import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { MedicaoEnvio } from "@/components/medicao/medicao-envio";
import { AprovacaoMedicao } from "@/components/medicao/aprovacao-medicao";
import { RelatoriosDaMedicaoSecoes } from "@/components/medicao/relatorios-da-medicao";
import { relatoriosDaMedicao } from "@/lib/medicao-relatorios-server";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { LABELS_STATUS_MEDICAO, CLASSE_STATUS_MEDICAO, formatarData, cn } from "@/lib/utils";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { referenciaNota } from "@/lib/faturamento/fatura";
import { emailCobranca, whatsappCobranca } from "@/lib/cliente/cobranca-destino";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const m = await prisma.medicao.findUnique({ where: { tokenPublico: token }, select: { numero: true, avulsa: true } });
  return { title: m ? referenciaNota(m) : "Medição", robots: { index: false, follow: false } };
}

export default async function MedicaoPublicaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: {
      empresa: true,
      cliente: true,
      itens: { orderBy: { ordem: "asc" } },
    },
  });

  if (!medicao) notFound();

  const cancelada = medicao.status === "CANCELADA";
  const doc = medicao.avulsa ? "Fatura" : "Medição";
  const aguardando = medicao.status === "AGUARDANDO_APROVACAO";
  const jaAprovada = !!medicao.assinaturaUrl;

  // Documento integrado: o relatório consolidado e, na medição mensal de contrato (D1), o resumo do período e os
  // relatórios do mês. DOC-44: tudo em paralelo, com as fotos por referência (lib/medicao-relatorios-server)
  const [relatorios, emailDestino, whatsappDestino] = await Promise.all([
    relatoriosDaMedicao(medicao),
    emailCobranca(medicao.cliente),
    whatsappCobranca(medicao.cliente),
  ]);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <FrivoLogo size="sm" showSubtitle={false} variant="dark" />
          <MedicaoEnvio token={token} numero={medicao.numero} avulsa={medicao.avulsa} empresaNome={medicao.empresa.nomeFantasia ?? medicao.empresa.nome} emailDestino={emailDestino} whatsappDestino={whatsappDestino} />
        </div>
      </header>

      <main className="flex-1 py-8 px-4">
        <div className="max-w-4xl mx-auto space-y-6">
          {cancelada && (
            <div className="bg-atrasado-claro border-2 border-atrasado/40 text-atrasado-texto rounded-card px-5 py-4 flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-bold">{doc} cancelada</p>
                <p className="text-sm">Esta {doc.toLowerCase()} foi cancelada pela empresa.</p>
              </div>
            </div>
          )}
          {jaAprovada && (
            <div className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-5 py-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-bold">Medição aprovada.</p>
                <p className="text-sm">
                  Aprovada por {medicao.assinadoPor} em {formatarData(medicao.dataAprovacao, "dd/MM/yyyy 'às' HH:mm")}.
                </p>
              </div>
            </div>
          )}

          <div className="bg-white rounded-card shadow-card p-6 md:p-10">
            <MedicaoDocumento medicao={medicao} empresa={medicao.empresa} cliente={medicao.cliente} />
          </div>

          <RelatoriosDaMedicaoSecoes dados={relatorios} classeCartao="bg-white rounded-card shadow-card p-6 md:p-10" />

          {aguardando && !jaAprovada && <AprovacaoMedicao token={token} />}
          {medicao.status === "RASCUNHO" && (
            <div className="bg-white border border-surface-border rounded-card px-5 py-4 text-center">
              <span className={cn("inline-flex mb-2", CLASSE_STATUS_MEDICAO[medicao.status])}>
                {LABELS_STATUS_MEDICAO[medicao.status]}
              </span>
              <p className="text-sm text-ink-muted">Esta medição ainda não foi formalmente enviada pela empresa.</p>
            </div>
          )}
        </div>
      </main>
      {/* Sem rodapé da página: o documento já termina com o rodapé da empresa */}
    </div>
  );
}
