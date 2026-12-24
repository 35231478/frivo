import { chaveDiaCivil } from "@/lib/fuso";

/**
 * As Faturas do portal: o que o CLIENTE precisa para reconhecer a cobrança (regra pura, sem banco).
 *  - renegociação: a cobrança nova dizia "Renegociação de CR-12 e CR-15", números que só o escritório conhece. Aqui ela
 *    diz quantas faturas reúne, e a linha de apoio cita cada uma pela descrição e pelo vencimento;
 *  - pago em parte: o que já foi pago de uma fatura que segue em aberto.
 */
export interface FaturaRenegociada { numero: string; descricao: string; dataVencimento: Date | null }

const PREFIXO = "Renegociação de ";
const LIMITE = 4;
const dia = (d: Date) => chaveDiaCivil(d).split("-").reverse().join("/");

/** A descrição sem os números internos; a que o escritório escreveu à mão fica como está */
export function descricaoDaRenegociacao(descricao: string, originais: readonly Pick<FaturaRenegociada, "numero">[]): string {
  const interna = descricao.startsWith(PREFIXO) && originais.some((o) => descricao.includes(o.numero));
  return interna ? `${PREFIXO}${originais.length === 1 ? "1 fatura" : `${originais.length} faturas`}` : descricao;
}

/** "Manutenção de setembro (vencimento 10/09/2026) e Manutenção de outubro (vencimento 10/10/2026)" */
export function faturasReunidas(originais: readonly FaturaRenegociada[]): string {
  const nomes = originais.map((o) => {
    // A renegociação de uma renegociação também citaria um número interno
    const nome = /^(\d+(\/\d+)? - )?Renegociação de \S*\d/.test(o.descricao) ? "Renegociação" : o.descricao;
    return o.dataVencimento ? `${nome} (vencimento ${dia(o.dataVencimento)})` : nome;
  });
  if (nomes.length > LIMITE) return `${nomes.slice(0, LIMITE - 1).join(", ")} e mais ${nomes.length - LIMITE + 1}`;
  return nomes.length < 2 ? nomes[0] ?? "" : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}
