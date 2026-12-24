/**
 * O HORÁRIO DE MENSAGEM: o que o sistema manda sozinho ao cliente final sai de segunda a sábado, das 8h às 20h de
 * Brasília. Puro (rotinas, conclusão da OS e testes).
 *
 * Vale para o que não é urgente: lembrete de orçamento, régua de cobrança, pedido de compra, detalhes do contrato, fatura
 * para aprovar e relatório automático. Não segura o que a pessoa acabou de pedir ou acompanha na hora: o envio à mão, o
 * técnico a caminho ou no local, a senha do portal, a confirmação do pagamento e o boleto que o banco acabou de devolver.
 * A régua de cobrança é mais estreita: só em dia útil (lib/financeiro/dia-util-cobranca).
 * As rotinas diárias já não rodam no domingo (vercel.json, "* * 1-6"); aqui ficam os passos que rodam todo dia.
 */
import { partesBR } from "@/lib/fuso";

export const MENSAGEM_DAS = 8;
export const MENSAGEM_ATE = 20;

/** 0 = domingo … 6 = sábado, no calendário de Brasília */
export const diaDaSemanaBR = (agora: Date = new Date()): number => partesBR(agora).diaSemana;

/** Hoje é dia de mandar o que não é urgente? (domingo, não) */
export const diaDeMensagem = (agora: Date = new Date()) => diaDaSemanaBR(agora) !== 0;

/** Dia e hora de mandar o que não é urgente */
export function horarioDeMensagem(agora: Date = new Date()): boolean {
  const { hora } = partesBR(agora);
  return diaDeMensagem(agora) && hora >= MENSAGEM_DAS && hora < MENSAGEM_ATE;
}
