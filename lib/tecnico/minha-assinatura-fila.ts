/**
 * P-25 (g4-35) — "Minha assinatura" pela fila do aparelho (regras puras, sem banco: tela e testes).
 *
 * A assinatura salva vai para a fila (op `minhaAssinatura`, sempre sem OS) e aparece na hora: "No aparelho" até subir;
 * subiu, é a gravada; recusada pelo servidor, "Não enviada" com o motivo (e Refazer). Vale a op mais nova da fila.
 */
export const TIPO_OP_ASSINATURA = "minhaAssinatura";
export const ROTULO_NO_APARELHO = "No celular";
export const ROTULO_NAO_ENVIADA = "Não enviada";
export const MSG_SALVA = "Assinatura salva.";
export const MSG_GUARDADA = "Assinatura guardada no celular: sobe quando houver sinal.";
export const MSG_NAO_GUARDADA = "A assinatura não pôde ser guardada no celular. Assine de novo.";
export const MSG_RECUSADA = "O escritório não recebeu. Tente de novo.";

export interface AssinaturaNaFila {
  seq: number;
  estado: "pendente" | "enviada" | "erro";
  assinatura: string;
  erro: string | null;
}

/** A op de assinatura mais nova da fila (null = nenhuma) */
export function assinaturaNaFila(fila: readonly { tipo: string; estado: string; seq?: number; erro?: string | null; dados?: unknown }[]): AssinaturaNaFila | null {
  let achada: AssinaturaNaFila | null = null;
  for (const o of fila) {
    if (o.tipo !== TIPO_OP_ASSINATURA) continue;
    const assinatura = (o.dados as { assinatura?: unknown } | undefined)?.assinatura;
    if (typeof assinatura !== "string") continue;
    const seq = o.seq ?? 0;
    if (achada && seq < achada.seq) continue;
    achada = { seq, estado: o.estado === "erro" ? "erro" : o.estado === "enviada" ? "enviada" : "pendente", assinatura, erro: o.estado === "erro" ? (o.erro || MSG_RECUSADA) : null };
  }
  return achada;
}

/**
 * O que a tela mostra: a da fila (mais nova que a do servidor) ou a do servidor. `rotulo` só para a que não subiu:
 * "No aparelho" (esperando o sinal) ou "Não enviada" (recusada, com o motivo).
 */
export function assinaturaNaTela(servidor: string | null, fila: AssinaturaNaFila | null): { assinatura: string | null; rotulo: string | null; motivo: string | null } {
  if (!fila) return { assinatura: servidor, rotulo: null, motivo: null };
  if (fila.estado === "erro") return { assinatura: fila.assinatura, rotulo: ROTULO_NAO_ENVIADA, motivo: fila.erro };
  return { assinatura: fila.assinatura, rotulo: fila.estado === "pendente" ? ROTULO_NO_APARELHO : null, motivo: null };
}

/**
 * A op que a tela via sumiu da fila: a pendente (ou já enviada) sumiu porque o servidor confirmou (o motor tira a
 * confirmada) — vira a gravada. A recusada sumiu porque o técnico descartou (Sincronização): vale a do servidor.
 */
export function gravadaAoSumir(antes: AssinaturaNaFila | null, agora: AssinaturaNaFila | null): string | null {
  if (!antes || antes.estado === "erro") return null;
  if (agora && agora.seq >= antes.seq) return null;
  return antes.assinatura;
}
