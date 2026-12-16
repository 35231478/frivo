/**
 * Junção de 16/12: Atendimento (/atendimento, o WhatsApp com os clientes) e Conversas (/conversas, o chat interno com
 * o campo) são duas abas da mesma tela. Não são a mesma coisa (outra pessoa do outro lado, outro canal, outras
 * permissões), então cada rota continua como era e cada aba só aparece para quem pode abrir a página dela.
 */
import type { CSSProperties } from "react";
import type { Session } from "next-auth";
import type { AbaDaTela } from "@/components/layout/abas-da-tela";
import { pode } from "@/lib/permissoes";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";

export const ABA_CLIENTES: AbaDaTela = { href: "/atendimento", label: "Clientes (WhatsApp)" };
export const ABA_EQUIPE: AbaDaTela = { href: "/conversas", label: "Equipe" };

/** Abre /conversas: a regra da página (o técnico vai para o app; quem vê OS ou tem "Conversas") */
export function abreConversas(session: Session): boolean {
  const u = session.user;
  if (escopoDaSessao(session).restrito) return false;
  return pode(u.permissoes, "ordens", "visualizar", u.role) || pode(u.permissoes, "conversas", "visualizar", u.role);
}

/** Abre /atendimento: a regra da página (quem atende ou vê todas) com o módulo da empresa, que a página lê no banco */
export function abreAtendimento(session: Session, moduloLigado: boolean): boolean {
  const u = session.user;
  return moduloLigado && entraNoAtendimento(papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role }));
}

/** As abas que a pessoa vê, na ordem do menu (o Atendimento primeiro) */
export function abasDoAtendimento(ve: { clientes: boolean; equipe: boolean }): AbaDaTela[] {
  return [ve.clientes && ABA_CLIENTES, ve.equipe && ABA_EQUIPE].filter((a): a is AbaDaTela => !!a);
}

/**
 * As duas telas ocupam a altura toda (h-[calc(100dvh-11rem-var(--altura-abas,0px))]): com a barra de abas, o cartão do
 * chat encolhe a altura dela (38px) mais o espaço entre os blocos (12px), para não aparecer a rolagem da página.
 */
export const estiloComAbas = (abas: AbaDaTela[]): CSSProperties | undefined =>
  abas.length > 1 ? ({ "--altura-abas": "3.25rem" } as CSSProperties) : undefined;
