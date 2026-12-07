"use client";

import { FileText, Loader2, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { aceiteNoApp } from "@/lib/os/aceite";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { botoesRelatorio, linkPdfRelatorio, linkWhatsappRelatorio, mensagemRelatorio, situacaoEnvio } from "@/lib/tecnico/relatorio-cliente";
import type { ExecucaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** g4-45 e g2-51: o botão apagado enquanto a conclusão (ou outra gravação desta OS) espera para subir */
export const ROTULO_RELATORIO_AGUARDANDO = "Aguardando sinal";

/**
 * Atividade concluída: o relatório da atividade. "Baixar PDF" vale para todos; o envio ao cliente pelo
 * WhatsApp do aparelho só com "OS › Enviar relatório ao cliente" no perfil (leva campo 05/12, item 21 — desligado para
 * o técnico). Enquanto a conclusão (ou qualquer gravação desta OS) ainda está no aparelho, espera: o cliente nunca
 * abre um relatório incompleto.
 */

export function EnviarRelatorio({ r, x, aEnviar }: { r: RetratoAtividade; x: ExecucaoTela; aEnviar: number }) {
  const podeEnviar = usePermissoes().pode("ordens", "enviarRelatorio");
  const rel = r.relatorio;
  const concluida = x.atividade.status === "CONCLUIDA";
  const s = situacaoEnvio({ concluida, noAparelho: aEnviar, temRelatorio: !!rel });
  // Um botão principal por vez: com a confirmação do cliente pendente, ela vem antes (o relatório leva a assinatura)
  const aceitePendente = aceiteNoApp({ atividadeConcluida: concluida, retrato: r.aceite, aceiteLocal: x.aceiteLocal }) === "OFERECE";
  if (!rel || !s || s === "nao-concluida") return null;
  const b = botoesRelatorio(s, podeEnviar);
  const origem = typeof window === "undefined" ? "" : window.location.origin;
  const url = `${origem}${rel.link}`;
  const whatsapp = linkWhatsappRelatorio(r.whatsapp, mensagemRelatorio(rel, url));
  return (
    // g2-51: os botões soltos, sem o cartão em volta (antes, um cartão para um botão só)
    <section className="space-y-2" data-enviar-relatorio={s} data-pode-enviar={podeEnviar || undefined}>
      {b.aguardando && (
        <button type="button" disabled className="w-full rounded-card bg-surface-alt text-ink-muted py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target" data-relatorio-aguardando>
          <Loader2 className="w-5 h-5 animate-spin" /> {ROTULO_RELATORIO_AGUARDANDO}
        </button>
      )}
      {b.whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-whatsapp-relatorio data-principal={!aceitePendente || undefined}
          className={cn("w-full rounded-card py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target",
            // g4-45: o botão principal do app (o verde é cor de estado)
            aceitePendente ? "border-2 border-primary-600 bg-white text-primary-700" : "bg-primary-600 text-white")}>
          <MessageCircle className="w-5 h-5" /> Enviar relatório pelo WhatsApp
        </a>
      )}
      {/* g4-45: baixa na mesma janela (no app instalado, uma aba nova sai do app) */}
      {b.pdf && <a href={linkPdfRelatorio(rel.link)} download data-pdf-relatorio
        className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target">
        <FileText className="w-5 h-5" /> Baixar PDF
      </a>}
    </section>
  );
}
