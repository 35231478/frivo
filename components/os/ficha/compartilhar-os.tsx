"use client";

/**
 * A janela COMPARTILHAR OS, igual ao Field (parte 6): "Link da OS" e "Link de assinatura", cada um com E-mail,
 * WhatsApp e Copiar (regra em lib/os/ficha/compartilhar). Do Frivo, no fim: "Colher a assinatura na hora" e os
 * relatórios de cada atividade.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Copy, FileText, Mail, MessageCircle, PenLine } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { recadoDoCompartilhar, textoParaQuemVai, type CanalCompartilhar, type ParaQuemVai } from "@/lib/os/ficha/compartilhar";
import type { ControleAceite } from "@/components/os/os-aceite";

interface LinkDaOsResposta { link: string | null; tipo: "relatorio" | "portal" | null; motivo: string | null; para?: ParaQuemVai | null }

export function CompartilharOs({ osId, aberto, onFechar, podeEnviar, pedidoAceite, onRelatorios }: {
  osId: string;
  aberto: boolean;
  onFechar: () => void;
  /** OS › Editar: enviar por e-mail e WhatsApp (copiar o link basta ver a OS) */
  podeEnviar: boolean;
  pedidoAceite?: ControleAceite;
  onRelatorios: () => void;
}) {
  const [link, setLink] = useState<LinkDaOsResposta | null>(null);
  const [enviando, setEnviando] = useState<CanalCompartilhar | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    fetch(`/api/ordens/${osId}/compartilhar`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (vivo) setLink(d ?? { link: null, tipo: null, motivo: "Não foi possível ler o link da OS. Tente de novo." });
    }).catch(() => { if (vivo) setLink({ link: null, tipo: null, motivo: "Sem conexão. Tente de novo." }); });
    return () => { vivo = false; };
  }, [aberto, osId]);

  async function enviarLink(canal: CanalCompartilhar) {
    setEnviando(canal);
    const aba = canal === "whatsapp" ? abaPendente() : null;
    try {
      const r = await fetch(`/api/ordens/${osId}/compartilhar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { aba?.fechar(); toast(d.erro ?? "Não foi possível compartilhar. Tente de novo.", "erro"); return; }
      if (d.whatsappUrl) aba?.ir(d.whatsappUrl); else aba?.fechar();
      const recado = recadoDoCompartilhar(canal, d);
      toast(recado.texto, recado.tipo);
    } catch { aba?.fechar(); toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(null); }
  }
  async function copiar(url: string) {
    try { await navigator.clipboard.writeText(url); toast("Link copiado."); } catch { toast(`Copie o link: ${url}`, "erro"); }
  }

  const aceite = pedidoAceite;
  const assinatura = aceite?.pedir
    ? null
    // Antes de a situação do aceite chegar, nada de motivo: na OS concluída ele seria falso
    : aceite && !aceite.dados ? "Carregando…"
    : aceite?.estado === "CONFIRMADO" ? "O cliente já confirmou o serviço." : "O pedido de assinatura sai quando a OS é concluída.";

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Compartilhar OS" tamanho="md" folha>
      <div className="space-y-5" data-compartilhar-janela>
        <Bloco titulo="Link da OS" dados="link-os">
          {link === null ? (
            <p className="text-sm text-ink-muted">Carregando…</p>
          ) : link.link ? (
            <>
              <p className="truncate rounded-md border border-surface-border bg-surface-page px-3 py-2 text-sm text-ink-muted" data-link-os-texto title={link.link}>{link.link}</p>
              {link.tipo === "portal" && <p className="text-xs text-ink-muted">Abre no Portal, com o login do cliente.</p>}
              {podeEnviar && link.para && <p className="text-xs text-ink-muted break-words" title={link.para.emails.join(", ") || undefined} data-para-quem-vai>{textoParaQuemVai(link.para)}</p>}
              <Botoes>
                {podeEnviar && <Acao icone={Mail} onClick={() => enviarLink("email")} ocupado={enviando === "email"} dados="link-os-email">E-mail</Acao>}
                {podeEnviar && <Acao icone={MessageCircle} onClick={() => enviarLink("whatsapp")} ocupado={enviando === "whatsapp"} dados="link-os-whatsapp">WhatsApp</Acao>}
                <Acao icone={Copy} onClick={() => copiar(link.link!)} dados="link-os-copiar">Copiar</Acao>
              </Botoes>
            </>
          ) : (
            <p className="text-sm text-ink-muted" data-link-os-motivo>{link.motivo}</p>
          )}
        </Bloco>

        <Bloco titulo="Link de assinatura" dados="link-assinatura">
          {assinatura ? (
            <p className="text-sm text-ink-muted" data-link-assinatura-motivo>{assinatura}</p>
          ) : aceite && (
            <>
              <Botoes>
                <Acao icone={Mail} onClick={() => void aceite.enviar("email")} ocupado={aceite.enviando} dados="assinatura-email">E-mail</Acao>
                <Acao icone={MessageCircle} onClick={() => void aceite.enviar("whatsapp")} ocupado={aceite.enviando} dados="assinatura-whatsapp">WhatsApp</Acao>
                {!aceite.semRegistro && <Acao icone={Copy} onClick={() => void aceite.copiar()} dados="assinatura-copiar">Copiar</Acao>}
              </Botoes>
            </>
          )}
          {aceite?.erro && <p role="alert" className="text-sm text-atrasado-texto break-all">{aceite.erro}</p>}
        </Bloco>

        {/* Frivo: colher na hora e os relatórios de cada atividade */}
        <div className="border-t border-surface-linha pt-3 space-y-1" data-compartilhar-frivo>
          {aceite?.pedir && !aceite.semRegistro && (
            <button type="button" onClick={() => { onFechar(); aceite.colher(); }} data-colher-assinatura-agora
              className="w-full flex items-center gap-2 rounded-md px-2 py-2 text-sm text-ink hover:bg-surface-page">
              <PenLine className="w-4 h-4 text-ink-muted" aria-hidden /> Colher a assinatura na hora
            </button>
          )}
          <button type="button" onClick={() => { onFechar(); onRelatorios(); }} data-compartilhar-relatorios
            className="w-full flex items-start gap-2 rounded-md px-2 py-2 text-sm text-left text-ink hover:bg-surface-page">
            <FileText className="w-4 h-4 mt-0.5 text-ink-muted" aria-hidden />
            <span>Relatórios de cada atividade<span className="block text-xs text-ink-muted">a versão do cliente e o link de cada visita</span></span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Bloco({ titulo, dados, children }: { titulo: string; dados: string; children: ReactNode }) {
  return (
    <section className="space-y-2" data-compartilhar-bloco={dados}>
      <h3 className="text-sm font-semibold text-ink">{titulo}</h3>
      {children}
    </section>
  );
}

const Botoes = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-3 gap-2">{children}</div>;

function Acao({ icone: Icone, onClick, ocupado, dados, children }: {
  icone: typeof Mail; onClick: () => void; ocupado?: boolean; dados: string; children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} disabled={ocupado} data-compartilhar={dados}
      className="btn-secondary inline-flex flex-col items-center justify-center gap-1 px-2 py-2.5 text-xs disabled:opacity-60">
      <Icone className="w-4 h-4" aria-hidden /> {children}
    </button>
  );
}
