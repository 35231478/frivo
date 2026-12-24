"use client";

import { Printer, Mail, MessageCircle } from "lucide-react";
import { useOrigem } from "@/components/relatorio/use-origem";
import { whatsappLink } from "@/lib/utils";

import { saudacao } from "@/lib/mensagens/saudacao";
/** No celular, 44 px de altura e o nome curto: os três botões cabem numa linha (Field, linha 167) */
const BOTAO = "inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 rounded-lg transition-colors max-md:min-h-[44px]";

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

/** O nome inteiro no computador e para o leitor de tela; o curto só aos olhos, no celular */
function Nome({ inteiro, curto }: { inteiro: string; curto?: string }) {
  if (!curto) return <>{inteiro}</>;
  return <><span className="max-sm:sr-only">{inteiro}</span><span className="sm:hidden" aria-hidden>{curto}</span></>;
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
      <a href={printUrl} target="_blank" rel="noopener" className={BOTAO}>
        <Printer className="w-4 h-4" aria-hidden /> <Nome inteiro={rotulos?.imprimir ?? "Imprimir / PDF"} curto={comEnvio ? "PDF" : undefined} />
      </a>
      {comEnvio && (<>
        <a href={mailto} className={BOTAO}>
          <Mail className="w-4 h-4" aria-hidden /> <Nome inteiro={rotulos?.email ?? "Enviar por E-mail"} curto="E-mail" />
        </a>
        <a href={wpp} target="_blank" rel="noopener" className={BOTAO}>
          <MessageCircle className="w-4 h-4" aria-hidden /> WhatsApp
        </a>
      </>)}
    </div>
  );
}
