"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { copiarTexto } from "@/lib/ui/copiar";
import { buildPublicUrl } from "@/lib/orcamento-helpers";
import { Mail, MessageCircle, Link2, Check, AlertCircle } from "lucide-react";
import type { EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { abaPendente, pedirEnvio, resultadoEmail, SEM_WHATSAPP, type CanalEnvio } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { motivoSemCompartilhar } from "@/lib/orcamentos/painel";

interface AcoesEnvioProps {
  orcamentoId: string;
  codigo: string;
  tokenPublico: string;
  status: string;
  /** Etapa do ciclo (lib/orcamentos/ciclo.ts): decide o que dá para fazer agora */
  etapa?: EtapaCiclo;
  /** QA-18: já saiu por e-mail alguma vez (evento ENVIADO_EMAIL). Sem isso o botão diz "Enviar", não "Reenviar" */
  jaEnviadoPorEmail?: boolean;
  /** Venda com data: aprovada, vai como pedido de venda */
  venda?: boolean;
  /** O desconto acima do limite ainda sem aprovação: nada sai */
  travaDesconto?: string | null;
}


/**
 * A janela Compartilhar: cada botão manda o orçamento por um canal e o servidor registra na linha do
 * tempo (e-mail pelo Resend da empresa ao contato A/C; WhatsApp; link). "Visualizado" vem quando o
 * cliente abre o link. Só compartilha (varredura 16/12, CO-07): Editar, PDF, Reabrir e a resposta do
 * cliente por fora ficam no topo do orçamento.
 */
export function AcoesEnvio({ orcamentoId, tokenPublico, status, etapa, jaEnviadoPorEmail = false, venda = false, travaDesconto = null }: AcoesEnvioProps) {
  const router = useRouter();
  const [carregando, setCarregando] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; msg: string } | null>(null);
  /** O navegador recusou a cópia: o link fica à vista, já selecionado, para copiar à mão */
  const [linkManual, setLinkManual] = useState<string | null>(null);
  const e = etapa ?? (status === "REPROVADO" ? "RECUSADO" : (status as EtapaCiclo));

  /**
   * Copiar link: a cópia começa NO CLIQUE (antes de esperar o servidor — o Safari recusa depois) com o
   * link montado aqui (o mesmo que o servidor monta: origem + /orcamento/<token>); depois o servidor
   * registra o envio. Copiou → toast. Não copiou (ou o servidor devolveu outro endereço) → o link
   * aparece selecionado para copiar à mão. Nunca diz "copiado" sem ter copiado.
   */
  async function copiarLink() {
    const url = buildPublicUrl(tokenPublico, window.location.origin);
    const copia = copiarTexto(url);
    setCarregando("LINK");
    setFeedback(null);
    setLinkManual(null);
    try {
      const { ok, dados } = await pedirEnvio(orcamentoId, "LINK");
      if (!ok) { toast(dados.erro ?? "Não foi possível gerar o link. Tente de novo.", "erro"); return; }
      const final = dados.publicUrl || url;
      if ((await copia) && final === url) toast("Link copiado.");
      else {
        setLinkManual(final);
        toast("Não foi possível copiar. Copie o link selecionado abaixo.", "info");
      }
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setCarregando(null);
    }
  }

  async function enviar(canal: CanalEnvio) {
    if (canal === "LINK") return copiarLink();
    setCarregando(canal);
    setFeedback(null);
    const aba = canal === "WHATSAPP" ? abaPendente() : null;
    try {
      const { ok, dados: data } = await pedirEnvio(orcamentoId, canal);
      if (!ok) { aba?.fechar(); setFeedback({ tipo: "erro", msg: data.erro ?? "Não foi possível enviar. Tente de novo." }); return; }

      if (canal === "EMAIL") {
        const r = resultadoEmail(data);
        setFeedback({ tipo: r.tipo, msg: r.msg });
        if (r.abrirMailto && data.mailtoUrl) window.location.href = data.mailtoUrl;
      } else if (canal === "WHATSAPP") {
        if (data.whatsappUrl) aba?.ir(data.whatsappUrl);
        else { aba?.fechar(); setFeedback({ tipo: "erro", msg: SEM_WHATSAPP }); }
      }
      router.refresh();
    } catch {
      aba?.fechar();
      setFeedback({ tipo: "erro", msg: "Sem conexão. Tente de novo." });
    } finally {
      setCarregando(null);
    }
  }

  // Enviar: a API exige "Orçamentos › editar" (auditoria 05/12, O3)
  const { pode } = usePermissoes();
  const semEnvio = motivoSemCompartilhar(e, pode("orcamentos", "editar"), venda, travaDesconto);

  return (
    <div className="space-y-3" data-acoes-envio>
      {feedback && (
        <div
          role="status"
          className={
            feedback.tipo === "ok"
              ? "bg-success-50 border border-success-200 text-success-700 text-sm rounded-lg px-3 py-2 flex items-center gap-2"
              : "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2"
          }
          data-feedback-envio
        >
          {feedback.tipo === "ok" ? <Check className="w-4 h-4" aria-hidden /> : <AlertCircle className="w-4 h-4" aria-hidden />}
          {feedback.msg}
        </div>
      )}

      {linkManual && <LinkParaCopiar url={linkManual} />}

      {semEnvio ? (
        <p className="text-sm text-ink-muted" data-sem-envio>{semEnvio}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => enviar("EMAIL")} loading={carregando === "EMAIL"} data-enviar-email>
            <Mail className="w-4 h-4" aria-hidden /> {e !== "RASCUNHO" && jaEnviadoPorEmail ? "Reenviar por e-mail" : "Enviar por e-mail"}
          </Button>
          <Button variant="secondary" onClick={() => enviar("WHATSAPP")} loading={carregando === "WHATSAPP"} data-enviar-whatsapp>
            <MessageCircle className="w-4 h-4" aria-hidden /> WhatsApp
          </Button>
          <Button variant="outline" onClick={() => enviar("LINK")} loading={carregando === "LINK"} data-copiar-link>
            <Link2 className="w-4 h-4" aria-hidden /> Copiar link
          </Button>
        </div>
      )}
    </div>
  );
}

/** O link à vista e já selecionado, para copiar à mão quando o navegador recusa a cópia automática */
function LinkParaCopiar({ url }: { url: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, [url]);
  return (
    <input
      ref={ref}
      readOnly
      value={url}
      onFocus={(ev) => ev.currentTarget.select()}
      onClick={(ev) => ev.currentTarget.select()}
      aria-label="Link do orçamento para copiar"
      className="w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm font-mono text-ink"
      data-link-manual
    />
  );
}
