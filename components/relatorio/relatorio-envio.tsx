"use client";

import { Printer, Mail, MessageCircle } from "lucide-react";
import { useOrigem } from "@/components/relatorio/use-origem";
import { whatsappLink } from "@/lib/utils";

interface Props {
  token: string;
  numero: string;
  empresaNome: string;
  emailDestino?: string | null;
  whatsappDestino?: string | null;
  /** Caminho público base (sem origin), ex.: "/relatorio/os/<token>". Default: "/relatorio/<token>". */
  publicPath?: string;
}

export function RelatorioEnvio({ token, numero, empresaNome, emailDestino, whatsappDestino, publicPath }: Props) {
  const origin = useOrigem();
  const path = publicPath ?? `/relatorio/${token}`;
  const publicUrl = `${origin}${path}`;
  const printUrl = `${path}/imprimir`;

  const assunto = `Relatório ${numero} — ${empresaNome}`;
  const corpo = `Prezados,\n\nSegue o relatório ${numero} para avaliação:\n\n${publicUrl}\n\nAtenciosamente,\n${empresaNome}`;
  const mailto = emailDestino
    ? `mailto:${encodeURIComponent(emailDestino)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
    : `mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  const wpp = whatsappDestino ? whatsappLink(whatsappDestino, corpo) : `https://wa.me/?text=${encodeURIComponent(corpo)}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={printUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 rounded-lg transition-colors">
        <Printer className="w-4 h-4" /> Imprimir / PDF
      </a>
      <a href={mailto} className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 rounded-lg transition-colors">
        <Mail className="w-4 h-4" /> Enviar por E-mail
      </a>
      <a href={wpp} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 rounded-lg transition-colors">
        <MessageCircle className="w-4 h-4" /> WhatsApp
      </a>
    </div>
  );
}
