/**
 * O custo do material que saiu do estoque para uma OS: a regra única do custo real da obra (lib/projetos/custo-real-server)
 * e da Margem por OS, obra e contrato (lib/financeiro/margem-server). Regras puras, sem banco.
 *
 *  - Cada SAÍDA vale a quantidade × o último custo de compra até a hora dela (sem compra antes, o primeiro que houver).
 *    A compra seguinte, com outro preço, não muda o que já saiu.
 *  - O ESTORNO (consumo desfeito) devolve pelo custo com que o material saiu, não pelo preço do dia do estorno: saiu e
 *    voltou, custo zero. Vale a última saída ainda não estornada com a mesma quantidade (desfazer é sempre de um
 *    material inteiro); sem ela, das últimas saídas para trás.
 */
export interface MovimentoOs { osId: string; produtoId: string; data: Date; /** < 0 saída, > 0 estorno */ quantidade: number; /** O custo de compra na data; null = nenhuma compra */ custo: number | null }
/** O movimento com o custo em reais: positivo na saída, negativo no estorno; null = produto sem custo de compra */
export interface MovimentoOsComCusto extends MovimentoOs { valor: number | null }

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** `movimentos`: todos os da OS, na ordem em que aconteceram */
export function custearMovimentosOs(movimentos: readonly MovimentoOs[]): MovimentoOsComCusto[] {
  /** As saídas ainda não estornadas de cada OS e produto, com o que resta de quantidade e de valor */
  const abertas = new Map<string, { quantidade: number; valor: number }[]>();
  return movimentos.map((m) => {
    if (m.custo === null) return { ...m, valor: null };
    const k = `${m.osId}|${m.produtoId}`;
    const pilha = abertas.get(k) ?? [];
    abertas.set(k, pilha);
    if (m.quantidade <= 0) {
      const valor = r2(-m.quantidade * m.custo);
      if (m.quantidade < 0) pilha.push({ quantidade: r3(-m.quantidade), valor });
      return { ...m, valor };
    }
    let falta = r3(m.quantidade), valor = 0;
    const igual = pilha.findLastIndex((s) => s.quantidade === falta);
    if (igual >= 0) return { ...m, valor: -pilha.splice(igual, 1)[0].valor };
    while (falta > 0 && pilha.length) {
      const s = pilha[pilha.length - 1];
      if (s.quantidade <= falta) { valor = r2(valor + s.valor); falta = r3(falta - s.quantidade); pilha.pop(); continue; }
      const parte = r2((s.valor * falta) / s.quantidade);
      s.valor = r2(s.valor - parte); s.quantidade = r3(s.quantidade - falta);
      valor = r2(valor + parte); falta = 0;
    }
    // Voltou mais do que saiu (razão antigo): o resto pelo custo da data
    return { ...m, valor: -r2(valor + falta * m.custo) };
  });
}
