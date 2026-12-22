/**
 * COMPARTILHAR A OS, igual ao Field (parte 6) — regra pura.
 *
 * Como no Field, a janela "Compartilhar OS" tem dois links, cada um com E-mail, WhatsApp e Copiar:
 *  - Link da OS: o que o cliente abre para ver a OS. No Frivo é o relatório da OS na versão do cliente (o link público
 *    que nasce quando a OS é concluída); antes disso, com o Portal ligado e um contato do cliente com acesso, o chamado no Portal
 *    (ele entra com a senha dele). Sem nenhum dos dois, a janela diz quando o link sai;
 *  - Link de Assinatura: a confirmação do serviço pelo cliente (o aceite), com a mesma regra de sempre.
 * Do Frivo, no fim: "Colher a assinatura na hora".
 */
import { rotuloDaOs } from "@/lib/os/rotulo";

export type CanalCompartilhar = "email" | "whatsapp";
export const CANAIS_COMPARTILHAR: readonly CanalCompartilhar[] = ["email", "whatsapp"];
export const lerCanal = (v: unknown): CanalCompartilhar | null => (v === "email" || v === "whatsapp" ? v : null);

export type LinkDaOs =
  | { tipo: "relatorio"; caminho: string }
  | { tipo: "portal"; caminho: string }
  | { tipo: "nenhum"; motivo: string };

export const MOTIVO_SEM_LINK = "O link da OS para o cliente sai quando a OS é concluída.";

/** Qual link a OS tem para o cliente: o relatório (concluída), o chamado no Portal ou nenhum ainda */
export function linkDaOs(p: { tokenRelatorio: string | null; portal: boolean; osId: string }): LinkDaOs {
  if (p.tokenRelatorio) return { tipo: "relatorio", caminho: `/relatorio/os/${encodeURIComponent(p.tokenRelatorio)}` };
  if (p.portal) return { tipo: "portal", caminho: `/portal/chamados/${encodeURIComponent(p.osId)}` };
  return { tipo: "nenhum", motivo: MOTIVO_SEM_LINK };
}

/** O texto do WhatsApp (e o resumo do e-mail) do Link da OS */
export function mensagemLinkDaOs(d: { contato?: string | null; numeroOs: string; empresa: string; url: string; tipo: "relatorio" | "portal" }): string {
  const ola = d.contato?.trim() ? `${d.contato.trim().split(/\s+/)[0]}, segue` : "Segue";
  const o = d.tipo === "relatorio" ? "o relatório" : "o andamento";
  return `${ola} o link para ver ${o} da ${rotuloDaOs(d.numeroOs)}:\n${d.url}\n\n${d.empresa}`;
}

/** O recado depois de compartilhar (o toast) */
export function recadoDoCompartilhar(canal: CanalCompartilhar, r: { emailEnviado?: boolean; emailPara?: string | null; erroEmail?: string | null; whatsappUrl?: string | null }): { texto: string; tipo?: "erro" } {
  if (canal === "email") return r.emailEnviado ? { texto: `Enviado por e-mail para ${r.emailPara}.` } : { texto: `O e-mail não saiu${r.erroEmail ? `: ${r.erroEmail}` : "."}`, tipo: "erro" };
  return r.whatsappUrl ? { texto: "WhatsApp aberto com a mensagem pronta." } : { texto: "Sem WhatsApp do cliente. Copie o link e envie.", tipo: "erro" };
}

export const ACAO_COMPARTILHADA = "OS compartilhada";
