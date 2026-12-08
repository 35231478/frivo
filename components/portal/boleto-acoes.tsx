"use client";

import { useState } from "react";
import { Copy, Download, Check } from "lucide-react";
import { formatarTelefone } from "@/lib/utils";

/** Sem boleto, o caminho para pagar: a chave PIX da empresa ou, sem ela, o contato */
export interface SemBoleto { pix: string | null; telefone: string | null; email: string | null }

export function BoletoAcoes({ boletoUrl, codigoBarras, pix, semBoleto }: { boletoUrl?: string | null; codigoBarras?: string | null; pix?: string | null; semBoleto?: SemBoleto }) {
  const [copiado, setCopiado] = useState<string | null>(null);

  async function copiar(texto: string) {
    try { await navigator.clipboard.writeText(texto); setCopiado(texto); setTimeout(() => setCopiado(null), 2000); } catch {}
  }

  const botaoCopiar = (texto: string, rotulo: string) => (
    <button type="button" onClick={() => copiar(texto)} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-acento">
      {copiado === texto ? <Check className="w-3.5 h-3.5 text-ok-texto" /> : <Copy className="w-3.5 h-3.5" />} {copiado === texto ? "Copiado" : rotulo}
    </button>
  );

  if (!boletoUrl && !codigoBarras) {
    if (semBoleto?.pix) {
      return (
        <div className="flex items-center gap-2 flex-wrap" data-sem-boleto="pix">
          <span className="text-xs text-ink-muted">Sem boleto · PIX <span className="text-ink [overflow-wrap:anywhere]">{semBoleto.pix}</span></span>
          {botaoCopiar(semBoleto.pix, "Copiar chave")}
        </div>
      );
    }
    const contato = [semBoleto?.telefone ? formatarTelefone(semBoleto.telefone) : null, semBoleto?.email].filter(Boolean).join(" · ");
    return <span className="text-xs text-ink-subtle" data-sem-boleto="contato">Boleto indisponível{contato ? ` · fale com a empresa: ${contato}` : ""}</span>;
  }

  return (
    <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
      {boletoUrl && (
        <a href={boletoUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:underline">
          <Download className="w-3.5 h-3.5" /> Baixar boleto
        </a>
      )}
      {codigoBarras && botaoCopiar(codigoBarras, "Copiar código")}
      {/* O Pix do próprio boleto (o banco baixa o boleto pelo Pix também) */}
      {pix && <span className="inline-flex" data-pix-boleto>{botaoCopiar(pix, "Copiar código Pix")}</span>}
    </div>
  );
}
