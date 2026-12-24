"use client";

import { Printer, Mail, MessageCircle } from "lucide-react";
import { useOrigem } from "@/components/relatorio/use-origem";
import { whatsappLink } from "@/lib/utils";

import { saudacao } from "@/lib/mensagens/saudacao";
interface Props {
  /** Só o escritório envia: para quem abriu o link, fica o Imprimir / PDF */
  comEnvio?: boolean;
  token: string;
  numero: string;
  empresaNome: string;
  emailDestino?: string | null;
  whatsappDestino?: string | null;
  /** Caminho público base (sem origin), ex.: "/relatorio/os/<token>". Default: "/relatorio/<token>". */
  publicPath?: string;
  /** O que vai depois do caminho, ex.: "?idioma=en": o PDF e o link enviado saem no idioma escolhido */
  consulta?: string;
  /** Os nomes dos botões no idioma do relatório (sem eles, em português) */
  rotulos?: { imprimir: string; email: string };
}

export function RelatorioEnvio({ token, numero, empresaNome, emailDestino, whatsappDestino, publicPath, consulta = "", rotulos, comEnvio = true }: Props) {
  const origin = useOrigem();
  const path = publicPath ?? `/relatorio/${token}`;
  const publicUrl = `${origin}${path}${consulta}`;
  const printUrl = `${path}/imprimir${consulta}`;

  const assunto = `Relatório ${numero} · ${empresaNome}`;
  const corpo = `${saudacao()}\n\nSegue o relatório ${numero}:\n\n${publicUrl}\n\nAtenciosamente,\n${empresaNome}`;
  const mailto = emailDestino
    ? `mailto:${encodeURIComponent(emailDestino)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
    : `mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  const wpp = whatsappDestino ? whatsappLink(whatsappDestino, corpo) : `https://wa.me/?text=${encodeURIComponent(corpo)}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={printUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
        <Printer className="w-4 h-4" /> {rotulos?.imprimir ?? "Imprimir / PDF"}
      </a>
      {comEnvio && (<>
        <a href={mailto} className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
          <Mail className="w-4 h-4" /> {rotulos?.email ?? "Enviar por E-mail"}
        </a>
        <a href={wpp} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
          <MessageCircle className="w-4 h-4" /> WhatsApp
        </a>
      </>)}
    </div>
  );
}
