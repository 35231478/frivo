"use client";

import { useState, type MouseEvent } from "react";
import { Download, Loader2, LogIn, Printer } from "lucide-react";
import { neutro } from "@/lib/ui/tokens";

const comParametro = (url: string, p: string) => `${url}${url.includes("?") ? "&" : "?"}${p}`;

/** O endereço de imprimir: o MESMO PDF do "Baixar PDF", aberto no leitor de PDF (que imprime) */
export const urlImprimirPdf = (pdf: string) => comParametro(pdf, "imprimir=1");
/** As etapas do botão na rota do PDF: `estado` (já está guardado?) e `preparar` (gera e guarda quando falta) */
export const urlEtapaPdf = (pdf: string, etapa: "estado" | "preparar") => comParametro(pdf, `etapa=${etapa}`);

/** Celular (tela de toque): o PDF abre na MESMA aba, no leitor do aparelho (de onde imprime ou compartilha) */
export const telaDeToque = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export const TEXTO_PREPARANDO = "Preparando o PDF...";
export const TEXTO_PRIMEIRA_VEZ = "Na primeira vez leva alguns segundos.";
export const TEXTO_FALHOU = "Não foi possível preparar o PDF. Tente de novo.";

type Acao = "baixar" | "imprimir";

/** A aba nova do "Imprimir" no computador, aberta já no toque (o navegador bloqueia a aberta depois), com o aviso */
function abaComAviso(): Window | null {
  const w = window.open("", "_blank");
  if (!w) return null;
  try {
    w.document.title = TEXTO_PREPARANDO;
    w.document.body.innerHTML = `<p style="font:16px system-ui,sans-serif;color:${neutro.secundario};margin:40px;text-align:center">${TEXTO_PREPARANDO}</p>`;
  } catch {
    // aba sem acesso ao documento: segue só com o endereço depois
  }
  return w;
}

/**
 * Rodapé do relatório público da atividade: um botão principal (Baixar PDF) e o imprimir ao lado (não saem na
 * impressão). R1 (teste de campo 05/12): um caminho só de PDF; "Imprimir" abre o mesmo PDF no leitor.
 *
 * Teste de campo, iPhone em 4G fraco: nada de tela branca. O toque mostra "Preparando o PDF..." (na primeira geração,
 * avisa que leva alguns segundos), espera o PDF ficar pronto e só então abre: no celular na mesma aba (o leitor do
 * aparelho), no computador numa aba nova para imprimir. Os links seguem com o endereço do PDF (sem script, abrem direto).
 */
export function AcoesRelatorioAtividade({ pdf, portal = null, imprimir = true, codigo = null }: {
  pdf: string;
  /** R4: o endereço do portal do cliente; null = sem a entrada */
  portal?: string | null;
  /** Relatório único (e): o relatório da OS já tem o "Imprimir / PDF" no topo (no idioma escolhido); aqui, só o baixar */
  imprimir?: boolean;
  /** Relatório único (e): o código de verificação do relatório da OS, o mesmo impresso no PDF (com o QR) */
  codigo?: string | null;
}) {
  const [preparando, setPreparando] = useState<Acao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function abrir(e: MouseEvent, acao: Acao) {
    e.preventDefault();
    if (preparando) return;
    const destino = acao === "imprimir" ? urlImprimirPdf(pdf) : pdf;
    const mesmaAba = acao === "baixar" || telaDeToque();
    const aba = mesmaAba ? null : abaComAviso();
    setPreparando(acao);
    setAviso(null);
    try {
      const estado = await fetch(urlEtapaPdf(pdf, "estado"), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      if (!estado) throw new Error("estado");
      if (!estado.guardado) setAviso(TEXTO_PRIMEIRA_VEZ);
      const pronto = await fetch(urlEtapaPdf(pdf, "preparar"), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      if (!pronto?.pronto) throw new Error("preparar");
      if (aba) aba.location.href = destino;
      else window.location.assign(destino);
      setAviso(null);
    } catch {
      aba?.close();
      setAviso(TEXTO_FALHOU);
    } finally {
      setPreparando(null);
    }
  }

  const ocupado = preparando !== null;
  return (
    <div /* largura-propria: impressão: acompanha a largura da folha do relatório (lib/layout/largura-conteudo.ts) */ className="max-w-4xl mx-auto mt-4 px-4 md:px-0 print-hide" data-acoes-relatorio>
      <div className="flex flex-wrap justify-center gap-3">
        <a href={pdf} onClick={(e) => abrir(e, "baixar")} aria-disabled={ocupado || undefined} data-baixar-pdf
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-acento px-5 py-2.5 text-sm font-semibold text-white hover:bg-acento-hover ${ocupado ? "opacity-70 pointer-events-none" : ""}`}>
          {preparando === "baixar" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {preparando === "baixar" ? TEXTO_PREPARANDO : "Baixar PDF"}
        </a>
        {imprimir && <a href={urlImprimirPdf(pdf)} target="_blank" rel="noopener noreferrer" onClick={(e) => abrir(e, "imprimir")} aria-disabled={ocupado || undefined} data-imprimir-relatorio
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-alt ${ocupado ? "opacity-70 pointer-events-none" : ""}`}>
          {preparando === "imprimir" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
          {preparando === "imprimir" ? TEXTO_PREPARANDO : "Imprimir"}
        </a>}
        {portal && (
          <a href={portal} target="_blank" rel="noopener noreferrer" data-entrar-portal
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-alt">
            <LogIn className="w-4 h-4" /> Portal do cliente
          </a>
        )}
      </div>
      {aviso && <p className="mt-2 text-center text-xs text-ink-muted" role="status" data-aviso-pdf>{aviso}</p>}
      {codigo && <p className="mt-3 text-center text-xs text-ink-subtle" data-codigo-verificacao>Código de verificação <span className="font-mono font-semibold text-ink">{codigo}</span></p>}
    </div>
  );
}
