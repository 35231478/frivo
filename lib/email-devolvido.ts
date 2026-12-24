/**
 * O e-mail de cobrança que volta (endereço que não existe, caixa que recusa): a parte sem banco.
 *
 * O provedor (Resend) aceita a mensagem na hora e só depois descobre que ela não chega. Cada envio guarda o código do
 * provedor (`email_logs.provedor_id`) e a rotina "E-mails de cobrança devolvidos" pergunta a ele o que aconteceu
 * (./email-devolvido-server). Só os de cobrança (conta e fatura): são os que o financeiro precisa refazer.
 */
import type { Prisma } from "@prisma/client";

/** Até quantos dias depois do envio ainda pergunta (o provedor desiste de entregar em até 3 dias) */
export const DIAS_CONFERINDO = 4;
export const REFERENCIAS_COBRANCA = ["ContaReceber", "Medicao"];
export const EVENTO_DEVOLVIDA = "COBRANCA_DEVOLVIDA";

export type Destino = "DEVOLVIDO" | "ENTREGUE" | "ESPERAR";
const DEVOLVIDO = new Set(["bounced", "failed", "suppressed"]);
/** Quem abriu, clicou ou marcou como spam recebeu */
const ENTREGUE = new Set(["delivered", "opened", "clicked", "complained"]);
/** O que o provedor disse do envio. Na fila, atrasado ou desconhecido: pergunta de novo na rodada seguinte */
export const destinoDoEnvio = (evento: string | null | undefined): Destino => (DEVOLVIDO.has(evento ?? "") ? "DEVOLVIDO" : ENTREGUE.has(evento ?? "") ? "ENTREGUE" : "ESPERAR");

export const MOTIVO_DEVOLVIDO = "O e-mail voltou: o endereço não existe ou recusou a mensagem.";

/** Com mais de um endereço no envio, o provedor não diz qual deles voltou */
export function detalheDevolvida(para: string): string {
  const varios = para.includes(",");
  return `E-mail para ${para}. ${varios ? "Pelo menos um dos endereços não existe ou recusou a mensagem" : "O endereço não existe ou recusou a mensagem"}. Conferir o e-mail de cobrança no cadastro do cliente.`;
}

/**
 * O e-mail que já saiu (as rotinas não mandam outro igual): enviado, entregue ou devolvido. O devolvido também conta:
 * mandar de novo para o mesmo endereço só volta outra vez.
 */
export const JA_SAIU = { OR: [{ status: { in: ["ENVIADO", "ENTREGUE"] } }, { devolvidoEm: { not: null } }] } satisfies Prisma.EmailLogWhereInput;
