import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { carregarRelatorioPorToken } from "@/lib/relatorio-server";
import { linkarDocumento, linkarRespostas } from "@/lib/relatorio-os/foto-link";
import { RelatorioDocumento } from "@/components/relatorio/relatorio-documento";
import { AprovacaoRelatorio } from "@/components/relatorio/aprovacao-relatorio";
import { RelatorioEnvio } from "@/components/relatorio/relatorio-envio";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { formatarData } from "@/lib/utils";
import { emailCobranca, whatsappCobranca } from "@/lib/cliente/cobranca-destino";
import { CheckCircle2, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Relatório", robots: { index: false, follow: false } };

export default async function RelatorioPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // As fotos não vão dentro do HTML: cada uma aponta para /relatorio/<token>/foto/<ref> (miniatura; a cheia no toque)
  const dados = await carregarRelatorioPorToken(token, { fotos: "referencia" });
  if (!dados) notFound();
  const link = { base: `/relatorio/${encodeURIComponent(token)}/foto` };
  const { relatorio, empresa, equipamentos } = dados;
  const { blocos, adicionais, fotosServico } = linkarDocumento({ blocos: dados.blocos, adicionais: dados.adicionais, fotosServico: dados.fotosServico }, link);
  const os = { ...dados.os, atividades: dados.os.atividades.map((a) => ({ ...a, respostas: linkarRespostas(a.respostas, link) })) };

  const aprovado = relatorio.status === "APROVADO";
  const reprovado = relatorio.status === "REPROVADO";
  const podeAprovar = !aprovado && !reprovado;

  const emailDestino = await emailCobranca(os.cliente);
  const whatsappDestino = await whatsappCobranca(os.cliente);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <FrivoLogo size="sm" showSubtitle={false} variant="dark" />
          <RelatorioEnvio token={token} numero={relatorio.numero} empresaNome={empresa.nomeFantasia ?? empresa.nome} emailDestino={emailDestino} whatsappDestino={whatsappDestino} />
        </div>
      </header>

      <main className="flex-1 py-8 px-4">
        <div className="max-w-4xl mx-auto space-y-6">
          {aprovado && (
            <div className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-5 py-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-bold">Relatório aprovado.</p>
                <p className="text-sm">Aprovado por {relatorio.assinadoPor} em {formatarData(relatorio.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}.</p>
              </div>
            </div>
          )}
          {reprovado && (
            <div className="bg-atrasado-claro border-2 border-atrasado/40 text-atrasado-texto rounded-card px-5 py-4 flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div><p className="font-bold">Relatório reprovado</p></div>
            </div>
          )}

          <div className="bg-white rounded-card shadow-card p-6 md:p-10">
            <RelatorioDocumento relatorio={relatorio} empresa={empresa} os={os} equipamentos={equipamentos} blocos={blocos} adicionais={adicionais} fotosServico={fotosServico} />
          </div>

          {podeAprovar && <AprovacaoRelatorio token={token} />}
        </div>
      </main>

      <footer className="bg-white border-t border-surface-border py-6 text-center text-xs text-ink-subtle">
        <p>{empresa.nomeFantasia ?? empresa.nome}{empresa.email && ` · ${empresa.email}`}</p>
        <p className="mt-1">Documento eletrônico — Frivo</p>
      </footer>
    </div>
  );
}
