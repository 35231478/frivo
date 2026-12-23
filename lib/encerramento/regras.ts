/**
 * LGPD: o ENCERRAMENTO DA CONTA, a parte pura (docs/encerramento-conta.md).
 *  - o administrador pede; a empresa fica inativa e só ele entra, em somente leitura, até o último dia para reativar;
 *  - reativar dentro do prazo devolve tudo como estava;
 *  - no fim do prazo ninguém entra, e a rotina só LISTA o que apagaria (lib/encerramento/lista-server).
 */
import { chaveDiaCivil, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";

export const EM_ANDAMENTO = "EM_ANDAMENTO";
export const CANCELADO = "CANCELADO";

/** O prazo de quem não tem linha em plataforma_config; o que vale é o do painel do dono do Frivo */
export const PRAZO_PADRAO_DIAS = 90;
/** Abaixo de 30, os avisos de 30 e 7 dias perderiam o sentido; acima de 1 ano, o dado ficaria guardado sem motivo */
export const PRAZO_MINIMO_DIAS = 30;
export const PRAZO_MAXIMO_DIAS = 365;
/** Os avisos por e-mail, em dias antes do fim do prazo */
export const DIAS_DE_AVISO = [30, 7, 1] as const;

export const MSG_SO_ADMIN_ENCERRA = "Só o administrador da empresa pode encerrar a conta.";
export const MSG_CONTA_DO_FRIVO = "A conta do Frivo não pode ser encerrada.";
export const MSG_JA_ENCERRANDO = "A conta já está em encerramento.";
export const MSG_NADA_A_REATIVAR = "A conta não está em encerramento ou o prazo para reativar terminou.";
export const MSG_ASSINATURA_ATIVA = "A assinatura do Frivo está ativa. Cancele a assinatura antes de encerrar a conta.";
export const MSG_PRAZO_INVALIDO = `Informe um prazo de ${PRAZO_MINIMO_DIAS} a ${PRAZO_MAXIMO_DIAS} dias.`;

/** O prazo digitado no painel do dono, ou null se não serve */
export function lerPrazo(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,4}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= PRAZO_MINIMO_DIAS && n <= PRAZO_MAXIMO_DIAS ? n : null;
}

/** O último dia para reativar, contado do dia do pedido em Brasília */
export const ultimoDiaParaReativar = (prazoDias: number, agora: Date = new Date()) => hojeDiaCivil(agora, prazoDias);

export const dataBR = (d: Date | string) => chaveDiaCivil(d).split("-").reverse().join("/");

/** Quantos dias faltam (0 = é o último dia; negativo = acabou) */
export const diasRestantes = (reativarAte: Date | string, agora: Date = new Date()) => diasAteDiaCivil(reativarAte, agora) ?? -1;
export const dentroDoPrazo = (reativarAte: Date | string, agora: Date = new Date()) => diasRestantes(reativarAte, agora) >= 0;

/**
 * Os avisos que já deviam ter saído e não saíram. Rotina que falhou um dia não perde o aviso: sai no dia seguinte, com os
 * dias que faltam de verdade. Vários em atraso viram um e-mail só. O aviso maior ou igual ao prazo não existe.
 */
export function avisosDevidos(e: { reativarAte: Date; prazoDias: number; avisos: readonly number[] }, agora: Date = new Date()): number[] {
  const faltam = diasRestantes(e.reativarAte, agora);
  if (faltam < 0) return [];
  return DIAS_DE_AVISO.filter((d) => d < e.prazoDias && faltam <= d && !e.avisos.includes(d));
}

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** O nome digitado confere com o da tela? Sem diferenciar maiúscula, acento nem espaço repetido. */
export const nomeConfere = (digitado: unknown, nome: string) => typeof digitado === "string" && !!normal(digitado) && normal(digitado) === normal(nome);

export interface PendenciasDoEncerramento {
  boletos: { quantidade: number; valor: number };
  notas: number;
  assinatura: boolean;
  portal: { arquivos: number; contatos: number };
}

export interface LinhaPendencia { id: "boletos" | "notas" | "assinatura" | "portal"; rotulo: string; detalhe: string; impede: boolean }

const n = (q: number, um: string, varios: string) => `${q.toLocaleString("pt-BR")} ${q === 1 ? um : varios}`;

/** O que ainda está em aberto, em frase curta. Só o que tem algo aparece. */
export function linhasDePendencia(p: PendenciasDoEncerramento, moeda: (v: number) => string): LinhaPendencia[] {
  const l: LinhaPendencia[] = [];
  if (p.assinatura) l.push({ id: "assinatura", rotulo: "Assinatura do Frivo ativa", detalhe: "Cancele a assinatura para liberar o encerramento.", impede: true });
  if (p.boletos.quantidade) {
    l.push({ id: "boletos", rotulo: `${n(p.boletos.quantidade, "boleto emitido", "boletos emitidos")}, ${moeda(p.boletos.valor)}`, detalhe: "Continuam válidos no banco. Cancele os que não devem ser pagos.", impede: false });
  }
  if (p.notas) l.push({ id: "notas", rotulo: n(p.notas, "nota em transmissão", "notas em transmissão"), detalhe: "A conferência continua até a resposta da prefeitura ou da SEFAZ.", impede: false });
  if (p.portal.arquivos || p.portal.contatos) {
    l.push({
      id: "portal", rotulo: `Portal do cliente: ${[p.portal.arquivos && n(p.portal.arquivos, "arquivo", "arquivos"), p.portal.contatos && n(p.portal.contatos, "contato com acesso", "contatos com acesso")].filter(Boolean).join(", ")}`,
      detalhe: "Os clientes deixam de entrar no portal.", impede: false,
    });
  }
  return l;
}
