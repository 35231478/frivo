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
import { horaBR, partesBR } from "@/lib/fuso";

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
export function mensagemLinkDaOs(d: { contato?: string | null; numeroOs: string; empresa: string; url: string; tipo: "relatorio" | "portal"; visita?: string | null }): string {
  const nome = d.contato?.trim() ? d.contato.trim().split(/\s+/)[0] : null;
  const o = d.tipo === "relatorio" ? "o relatório" : "o andamento";
  const link = `o link para ver ${o} da ${rotuloDaOs(d.numeroOs)}:\n${d.url}\n\n${d.empresa}`;
  // Lote 7 (auditoria Field): avisar o cliente da visita num clique, sem digitar o dia e a hora
  if (d.visita) return `${nome ? `${nome}, visita` : "Visita"} agendada para ${d.visita}. Segue ${link}`;
  return `${nome ? `${nome}, segue` : "Segue"} ${link}`;
}

/** A próxima visita na mensagem ao cliente: "31/12 às 08:00"; sem horário, só o dia ("31/12") */
export function textoVisitaAoCliente(dataAgendada: Date | string, semHorario = false): string {
  const { dia, mes } = partesBR(dataAgendada);
  const data = `${String(dia).padStart(2, "0")}/${String(mes + 1).padStart(2, "0")}`;
  return semHorario ? data : `${data} às ${horaBR(dataAgendada)}`;
}

/** O destino do e-mail da janela: o cliente da OS e os endereços, ou por que não há nenhum */
export interface ParaQuemVai { cliente: string; emails: string[]; motivo: string | null }

/** "E-mail para Clínica Alvorada: ana@... e mais 2." */
export function textoParaQuemVai(p: ParaQuemVai): string {
  if (!p.emails.length) return `Sem e-mail para ${p.cliente}: ${p.motivo ?? "nenhum contato com e-mail"}.`;
  const resto = p.emails.length - 1;
  return `E-mail para ${p.cliente}: ${p.emails[0]}${resto ? ` e mais ${resto}` : ""}.`;
}

/** O recado depois de compartilhar (o toast) */
export function recadoDoCompartilhar(canal: CanalCompartilhar, r: { emailEnviado?: boolean; emailPara?: string | null; erroEmail?: string | null; whatsappUrl?: string | null }): { texto: string; tipo?: "erro" } {
  if (canal === "email") return r.emailEnviado ? { texto: r.emailPara ? `Enviado por e-mail para ${r.emailPara}.` : "Enviado por e-mail." } : { texto: `O e-mail não saiu${r.erroEmail ? `: ${r.erroEmail}` : "."}`, tipo: "erro" };
  return r.whatsappUrl ? { texto: "WhatsApp aberto com a mensagem pronta." } : { texto: "Sem WhatsApp do cliente. Copie o link e envie.", tipo: "erro" };
}

export const ACAO_COMPARTILHADA = "OS compartilhada";
