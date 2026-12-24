import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";

/** A conta já venceu ou vence hoje (o dia de Brasília): é a hora de receber ou cobrar. Sem vencimento: não */
export function venceuOuVenceHoje(vencimento: Date | string | null | undefined, agora: Date = new Date()): boolean {
  return !!vencimento && chaveDiaCivil(vencimento) <= chaveHojeBR(0, agora);
}
