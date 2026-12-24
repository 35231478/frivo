"use client";

import { Printer, Mail, MessageCircle } from "lucide-react";
import { useOrigem } from "@/components/relatorio/use-origem";
import { whatsappLink } from "@/lib/utils";
import { numeroFatura, referenciaNota } from "@/lib/faturamento/fatura";
import { ORIGEM_PORTAL } from "@/lib/portal/fatura-portal";

import { saudacao } from "@/lib/mensagens/saudacao";
interface Props {
  token: string;
  numero: string;
  /** Fatura avulsa ("Faturar"): "Fatura nº …" no lugar de "Medição MED-…" */
  avulsa?: boolean | null;
  empresaNome: string;
  emailDestino?: string | null;
  whatsappDestino?: string | null;
  /** PC2-11: aberta pelo portal, só o Imprimir / PDF (o envio por e-mail e WhatsApp é ação do escritório) */
  soImprimir?: boolean;
  /** Só o escritório envia: para quem abriu o link, fica o Imprimir / PDF */
  comEnvio?: boolean;
}

export function MedicaoEnvio({ token, numero, avulsa, empresaNome, emailDestino, whatsappDestino, soImprimir = false, comEnvio = true }: Props) {
  const origin = useOrigem();
  const publicUrl = `${origin}/medicao/${token}`;
  // Pelo portal, a impressão também diz Fatura (PC2-12)
  const printUrl = soImprimir ? `/medicao/${token}/imprimir?origem=${ORIGEM_PORTAL}` : `/medicao/${token}/imprimir`;

  const assunto = `${referenciaNota({ numero, avulsa })} · ${empresaNome}`;
  const ola = saudacao();
  const corpo = avulsa
    ? `${ola}\n\nSegue a fatura nº ${numeroFatura(numero)}:\n\n${publicUrl}\n\nAtenciosamente,\n${empresaNome}`
    : `${ola}\n\nSegue a medição ${numero} para avaliação:\n\n${publicUrl}\n\nAtenciosamente,\n${empresaNome}`;
  const mailto = emailDestino
    ? `mailto:${encodeURIComponent(emailDestino)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
    : `mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  const wpp = whatsappDestino ? whatsappLink(whatsappDestino, corpo) : `https://wa.me/?text=${encodeURIComponent(corpo)}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={printUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
        <Printer className="w-4 h-4" /> Imprimir / PDF
      </a>
      {!soImprimir && comEnvio && <>
      <a href={mailto} className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
        <Mail className="w-4 h-4" /> Enviar por E-mail
      </a>
      <a href={wpp} target="_blank" rel="noopener" className="inline-flex items-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg transition-colors">
        <MessageCircle className="w-4 h-4" /> WhatsApp
      </a>
      </>}
    </div>
  );
}
