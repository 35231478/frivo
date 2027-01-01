/**
 * A frequência das visitas separada da frequência da cobrança (regra pura: tela e servidor, sem banco).
 *
 * O contrato pode cobrar por mês e visitar a cada 3 meses. `intervaloVisitas` vazio = a visita segue a cobrança, como em todo
 * contrato de antes. Vale quando o plano de manutenção é criado a partir do contrato: o plano já criado não muda.
 */
import { passoCobranca, repeticaoDoPasso, rotuloPeriodicidade, type Repeticao } from "@/lib/financeiro/contrato-previsao";

export type ComVisitas = Repeticao & { intervaloVisitas?: number | null };

/** Os meses entre uma visita e a outra, só quando alguém separou da cobrança */
export const visitasSeparadas = (c: ComVisitas | null | undefined): number | null =>
  c?.intervaloVisitas && c.intervaloVisitas >= 1 ? Math.trunc(c.intervaloVisitas) : null;

/** De quantos em quantos meses é a visita: a separada ou a da cobrança */
export const passoVisitas = (c: ComVisitas): number => visitasSeparadas(c) ?? passoCobranca(c);

/** "Trimestral", "A cada 4 meses": só quando a visita não segue a cobrança (null = segue) */
export function rotuloVisitas(c: ComVisitas): string | null {
  const meses = visitasSeparadas(c);
  return meses === null ? null : rotuloPeriodicidade(repeticaoDoPasso(meses));
}

/** "1 mês", "3 meses", "1 ano": de quanto em quanto tempo se repete */
export function textoRepetir(passo: number): string {
  if (passo % 12 === 0) return passo === 12 ? "1 ano" : `${passo / 12} anos`;
  return passo === 1 ? "1 mês" : `${passo} meses`;
}
