"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { formatarTelefone } from "@/lib/utils";
import { copiarTexto } from "@/lib/ui/copiar";
import { buildPublicUrl } from "@/lib/orcamento-helpers";
import { Mail, MessageCircle, Link2, Check, AlertCircle } from "lucide-react";
import type { EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { abaPendente, enviarPeloAparelho, pedirEnvio, resultadoEmail, SEM_WHATSAPP, type CanalEnvio } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { motivoSemCompartilhar } from "@/lib/orcamentos/painel";

interface AcoesEnvioProps {
  orcamentoId: string;
  /** Para gravar no cadastro o e-mail ou o celular que faltava */
  clienteId?: string;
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
export function AcoesEnvio({ orcamentoId, clienteId, tokenPublico, status, etapa, jaEnviadoPorEmail = false, venda = false, travaDesconto = null }: AcoesEnvioProps) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeCompletar = pode("clientes", "editar");
  const [carregando, setCarregando] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro" | "info"; msg: string } | null>(null);
  /** O navegador recusou a cópia: o link fica à vista, já selecionado, para copiar à mão */
  const [linkManual, setLinkManual] = useState<string | null>(null);
  /** Falta o e-mail ou o celular do cliente: o campo aparece aqui, sem sair do orçamento */
  const [falta, setFalta] = useState<"EMAIL" | "WHATSAPP" | null>(null);
  const [destino, setDestino] = useState("");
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

  async function enviar(canal: CanalEnvio, informado = "") {
    if (canal === "LINK") { setFalta(null); return copiarLink(); }
    setCarregando(canal);
    setFeedback(null);
    const aba = canal === "WHATSAPP" ? abaPendente() : null;
    try {
      if (informado) {
        const r = await fetch(`/api/clientes/${clienteId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(canal === "EMAIL" ? { email: informado } : { celular: informado }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { aba?.fechar(); setFeedback({ tipo: "erro", msg: d.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      }
      const { ok, dados: data } = await pedirEnvio(orcamentoId, canal);
      if (!ok && data.falta && clienteId && podeCompletar) { aba?.fechar(); if (falta !== data.falta) setDestino(""); setFalta(data.falta); return; }
      if (ok) setFalta(null);
      if (!ok) { aba?.fechar(); setFeedback({ tipo: "erro", msg: data.erro ?? "Não foi possível enviar. Tente de novo." }); return; }

      if (canal === "EMAIL") {
        const r = resultadoEmail(data);
        setFeedback(r.abrirMailto ? await enviarPeloAparelho(orcamentoId, data) : { tipo: r.tipo, msg: r.msg });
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
  const semEnvio = motivoSemCompartilhar(e, pode("orcamentos", "editar"), venda, travaDesconto);

  return (
    <div className="space-y-3" data-acoes-envio>
      {feedback && (
        <div
          role="status"
          className={
            feedback.tipo === "ok"
              ? "bg-success-50 border border-success-200 text-success-700 text-sm rounded-lg px-3 py-2 flex items-center gap-2"
              : feedback.tipo === "info" ? "bg-surface-alt border border-surface-border text-ink text-sm rounded-lg px-3 py-2 flex items-center gap-2"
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

      {!semEnvio && falta && (
        <form noValidate onSubmit={(ev) => { ev.preventDefault(); if (destino.trim()) void enviar(falta, destino.trim()); }} data-falta-destino={falta} data-sem-aviso>
          <FormField key={falta} label={falta === "EMAIL" ? "E-mail do cliente" : "Celular do cliente"} required>
            <Input autoFocus type={falta === "EMAIL" ? "email" : "tel"} value={destino}
              onChange={(ev) => setDestino(falta === "EMAIL" ? ev.target.value : formatarTelefone(ev.target.value))}
              placeholder={falta === "EMAIL" ? "nome@empresa.com.br" : "(00) 00000-0000"} data-campo-destino />
          </FormField>
          <div className="mt-3 flex justify-end">
            <Button type="submit" loading={carregando === falta} disabled={!destino.trim()} data-salvar-e-enviar>Salvar e enviar</Button>
          </div>
        </form>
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
