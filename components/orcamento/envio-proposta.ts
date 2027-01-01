/**
 * Envio da proposta pelo navegador — o mesmo para a tela do orçamento (AcoesEnvio) e para os ícones
 * da listagem: chama POST /api/orcamentos/[id]/enviar com o canal (o servidor confere a permissão,
 * marca "Enviado" e registra na linha do tempo) e traduz a resposta em mensagem para o usuário.
 */

import { confirmar } from "@/components/ui/avisos";

export type CanalEnvio = "EMAIL" | "WHATSAPP" | "LINK";

export interface RespostaEnvio {
  erro?: string;
  /** O cliente não tem para onde mandar: a tela pede o e-mail ou o celular */
  falta?: "EMAIL" | "WHATSAPP";
  publicUrl?: string;
  mailtoUrl?: string | null;
  whatsappUrl?: string | null;
  emailEnviado?: boolean;
  para?: string | null;
  erroEmail?: string | null;
  /** Vai pelo e-mail do aparelho: o orçamento só passa a Enviado quando a pessoa confirma */
  confirmarEnvio?: boolean;
}

export async function pedirEnvio(orcamentoId: string, canal: CanalEnvio, confirmado = false): Promise<{ ok: boolean; dados: RespostaEnvio }> {
  const res = await fetch(`/api/orcamentos/${orcamentoId}/enviar`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(confirmado ? { canal, confirmado } : { canal }),
  });
  const dados: RespostaEnvio = await res.json().catch(() => ({}));
  return { ok: res.ok, dados };
}

/** O que dizer depois do envio por e-mail (e se é para abrir o e-mail do usuário com o mailto). */
export function resultadoEmail(d: RespostaEnvio): { tipo: "ok" | "erro"; msg: string; abrirMailto: boolean } {
  if (d.emailEnviado) return { tipo: "ok", msg: `E-mail enviado para ${d.para}.`, abrirMailto: false };
  if (d.erroEmail) return { tipo: "erro", msg: `${d.erroEmail}${d.mailtoUrl ? " A proposta abre no e-mail deste aparelho." : ""}`, abrirMailto: !!d.mailtoUrl };
  if (!d.mailtoUrl) return { tipo: "erro", msg: "Cliente sem e-mail cadastrado (nem no contato A/C).", abrirMailto: false };
  return { tipo: "ok", msg: "E-mail da empresa não configurado: a proposta abre no e-mail deste aparelho.", abrirMailto: true };
}

export const MSG_MARCADO_ENVIADO = "Orçamento marcado como enviado.";
export const MSG_NAO_MARCADO = "Orçamento ainda não enviado.";

/**
 * Abre a proposta no e-mail do aparelho e pergunta se saiu: abrir não é enviar. Só o "Marcar como enviado" muda a
 * situação e entra na linha do tempo.
 */
export async function enviarPeloAparelho(orcamentoId: string, d: RespostaEnvio): Promise<{ tipo: "ok" | "erro" | "info"; msg: string }> {
  window.location.href = d.mailtoUrl!;
  const enviou = await confirmar({
    titulo: "Proposta enviada?",
    mensagem: `${d.erroEmail ? `${d.erroEmail} ` : ""}A proposta${d.para ? ` para ${d.para}` : ""} abre no e-mail deste aparelho. O orçamento só passa a Enviado depois da confirmação.`,
    confirmarTexto: "Marcar como enviado", cancelarTexto: "Ainda não",
  });
  if (!enviou) return { tipo: "info", msg: MSG_NAO_MARCADO };
  const { ok, dados } = await pedirEnvio(orcamentoId, "EMAIL", true);
  return ok ? { tipo: "ok", msg: MSG_MARCADO_ENVIADO } : { tipo: "erro", msg: dados.erro ?? "Não foi possível marcar como enviado. Tente de novo." };
}

export const SEM_WHATSAPP = "Cliente sem telefone nem WhatsApp. Complete o cadastro.";

/**
 * Abre a aba do WhatsApp JÁ no clique (antes de esperar o servidor), senão o navegador bloqueia o
 * pop-up; depois `ir(url)` leva a aba ao wa.me, ou `fechar()` se o envio não deu certo.
 */
export function abaPendente() {
  let aba: Window | null = null;
  try {
    aba = window.open("", "_blank") ?? null;
    if (aba) aba.opener = null;
  } catch {
    aba = null; // sem pop-up (bloqueado/ambiente sem janela): abre no fim, direto
  }
  return {
    ir(url: string) {
      if (aba && !aba.closed) aba.location.href = url;
      else window.open(url, "_blank", "noopener");
    },
    fechar() { if (aba && !aba.closed) aba.close(); },
  };
}
