"use client";

import { useState, type ReactNode } from "react";
import { Check, QrCode } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";

/** O que a linha da lista leva para copiar: a linha digitável do boleto e a chave Pix de quem recebe */
export interface ParaCopiar { linhaDigitavel?: string | null; pix?: string | null }

/**
 * Contas a pagar › o código de barras e o Pix copiados em um toque, na própria lista, para colar no app do banco. No
 * celular, 44 × 44. `boleto`: o ícone da lista.
 */
export function CopiarPagamento({ conta, boleto, celular = false }: { conta: ParaCopiar & { numero: string }; boleto: ReactNode; celular?: boolean }) {
  return (
    <>
      {conta.linhaDigitavel && <Copiar texto={conta.linhaDigitavel} rotulo="Copiar código de barras" feito="Código de barras copiado." numero={conta.numero} tipo="boleto" celular={celular}>{boleto}</Copiar>}
      {conta.pix && <Copiar texto={conta.pix} rotulo="Copiar PIX" feito="PIX copiado." numero={conta.numero} tipo="pix" celular={celular}><QrCode className="w-3.5 h-3.5" aria-hidden /></Copiar>}
    </>
  );
}

function Copiar({ texto, rotulo, feito, numero, tipo, celular, children }: {
  texto: string; rotulo: string; feito: string; numero: string; tipo: "boleto" | "pix"; celular: boolean; children: ReactNode;
}) {
  // Fica marcado até sair da tela: quem copia dez contas seguidas vê as que já foram
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); toast(feito); }
    catch { toast("O navegador não deixou copiar. Abra a conta e copie por lá.", "erro"); }
  }
  return (
    <button type="button" onClick={copiar} title={copiado ? `${rotulo} de novo` : rotulo} aria-label={`${rotulo} de ${numero}`} data-copiar-pagamento={tipo} data-copiado={copiado ? "" : undefined}
      className={cn("inline-flex items-center justify-center rounded-md hover:bg-surface-alt", copiado ? "text-ok-texto" : "text-primary-600", celular ? "w-11 h-11" : "w-7 h-7")}>
      {copiado ? <Check className="w-3.5 h-3.5" aria-hidden /> : children}
    </button>
  );
}
