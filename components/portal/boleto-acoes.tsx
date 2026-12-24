"use client";

import { useState } from "react";
import { Copy, Download, Check, Mail, Phone, QrCode } from "lucide-react";
import { cn, formatarTelefone } from "@/lib/utils";

/** Sem boleto, o caminho para pagar: a chave PIX da empresa ou, sem ela, o contato */
export interface SemBoleto { pix: string | null; telefone: string | null; email: string | null }

/** Alvo de 44 px no celular (docs/padrao-celular.md, item 6); no computador, a altura da linha */
const ACAO = "inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-[36px] rounded-lg border border-surface-border bg-white px-3 text-sm font-medium text-ink hover:bg-surface-page transition-colors";
const PRINCIPAL = "btn-primary min-h-[44px] md:min-h-[36px] md:py-1.5";
const CONTATO = "inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-sm font-medium text-acento hover:underline [overflow-wrap:anywhere]";

/**
 * As ações de uma cobrança em aberto no portal. `pagarUrl` é a página do boleto (o mesmo link do e-mail: QR do Pix,
 * linha digitável e PDF) e vira a ação principal, "Pagar". Cópia que falha (navegador sem permissão) mostra o código
 * na tela para copiar à mão.
 */
export function BoletoAcoes({ pagarUrl, boletoUrl, codigoBarras, pix, semBoleto, boletoVencido = false }: {
  pagarUrl?: string | null; boletoUrl?: string | null; codigoBarras?: string | null; pix?: string | null; semBoleto?: SemBoleto;
  /** O boleto passou do prazo no banco: a fatura continua em aberto, mas o código dele não vale mais */
  boletoVencido?: boolean;
}) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const [aMao, setAMao] = useState<string | null>(null);

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setAMao(null); setCopiado(texto); setTimeout(() => setCopiado(null), 2000);
    } catch { setAMao(texto); }
  }

  const botaoCopiar = (texto: string, rotulo: string) => (
    <button type="button" onClick={() => copiar(texto)} className={ACAO} aria-live="polite">
      {copiado === texto ? <Check className="w-4 h-4 text-ok-texto" aria-hidden /> : <Copy className="w-4 h-4 text-ink-muted" aria-hidden />} {copiado === texto ? "Copiado" : rotulo}
    </button>
  );
  const codigoAMao = aMao && (
    <p className="basis-full text-xs text-ink-muted" role="alert" data-copiar-a-mao>
      Cópia automática indisponível. Código: <span className="select-all font-mono text-ink break-all">{aMao}</span>
    </p>
  );

  if (!boletoUrl && !codigoBarras) {
    if (semBoleto?.pix) {
      return (
        <div className="flex items-center gap-2 flex-wrap pt-1" data-sem-boleto="pix">
          <span className="text-sm text-ink-muted">{boletoVencido ? "Boleto vencido" : "Sem boleto"}. Chave Pix: <span className="text-ink [overflow-wrap:anywhere]">{semBoleto.pix}</span></span>
          {botaoCopiar(semBoleto.pix, "Copiar chave")}
          {codigoAMao}
        </div>
      );
    }
    return (
      <div className="flex items-center gap-x-4 flex-wrap" data-sem-boleto="contato">
        <span className="text-sm text-ink-muted">{boletoVencido ? "Boleto vencido" : "Boleto indisponível"}.{semBoleto?.telefone || semBoleto?.email ? " Contato da empresa:" : ""}</span>
        {semBoleto?.telefone && <a href={`tel:${semBoleto.telefone.replace(/[^\d+]/g, "")}`} className={CONTATO}><Phone className="w-4 h-4" aria-hidden /> {formatarTelefone(semBoleto.telefone)}</a>}
        {semBoleto?.email && <a href={`mailto:${semBoleto.email}`} className={CONTATO}><Mail className="w-4 h-4" aria-hidden /> {semBoleto.email}</a>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap pt-1">
      {pagarUrl && (
        <a href={pagarUrl} target="_blank" rel="noopener" className={cn(PRINCIPAL, "w-full sm:w-auto")} data-pagar-boleto>
          <QrCode className="w-4 h-4" aria-hidden /> {pix ? "Pagar com Pix ou boleto" : "Ver boleto"}
        </a>
      )}
      {/* O Pix do próprio boleto (o banco baixa o boleto pelo Pix também) */}
      {pix && <span className="inline-flex" data-pix-boleto>{botaoCopiar(pix, "Copiar código Pix")}</span>}
      {codigoBarras && botaoCopiar(codigoBarras, "Copiar código do boleto")}
      {boletoUrl && (
        <a href={boletoUrl} target="_blank" rel="noopener" className={ACAO}>
          <Download className="w-4 h-4 text-ink-muted" aria-hidden /> Baixar boleto
        </a>
      )}
      {codigoAMao}
    </div>
  );
}
