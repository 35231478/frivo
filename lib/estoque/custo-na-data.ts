/**
 * O CUSTO DO MATERIAL QUE SAIU: o custo médio do estoque na hora da saída (o custo de referência do sistema, decisões de
 * 07/12 e 09/12). Uma regra só para o custo na OS, a Margem por OS, obra e contrato, a garantia, o custo real da obra, o
 * CMV, o valor consumido do Giro e as Movimentações: a mesma saída vale o mesmo em todo lugar.
 *
 *  - A compra, o ajuste de custo e o estorno que vierem depois não mudam o que já saiu.
 *  - O que saiu antes da primeira entrada com custo vale o primeiro custo que houver.
 *  - O estorno devolve pelo custo com que o material saiu (custearMovimentosOs).
 * Regras puras, sem banco (o servidor é custo-na-data-server).
 */
import { custoMedioMovel, type EntradaComCusto, type OrigemMov, type TipoMov } from "@/lib/estoque/regras";
import { totalDaConta } from "@/lib/arredondar";
import { custearMovimentosOs } from "@/lib/estoque/custo-os";

/** Um lançamento do razão */
export interface LancamentoDoCusto {
  id: string;
  produtoId: string;
  tipo: TipoMov;
  origem: OrigemMov;
  data: Date;
  criadoEm: Date;
  /** Com sinal */
  quantidade: number;
  saldoApos: number;
  custoUnitario: number | null;
  refId: string | null;
}
/** Um ponto do razão. Só com a data, vale o fim daquele instante */
export type PontoDoRazao = { data: Date } & Partial<Pick<LancamentoDoCusto, "criadoEm" | "id">>;
/** O custo médio do produto naquele ponto; null = nenhuma entrada com custo */
export type CustoNaData = (produtoId: string, ponto: PontoDoRazao) => number | null;

const mudaOCusto = (m: LancamentoDoCusto) => m.custoUnitario !== null
  && ((m.tipo === "ENTRADA" && m.quantidade > 0) || (m.tipo === "AJUSTE" && m.origem === "AJUSTE" && m.quantidade === 0) || (m.tipo === "SAIDA" && m.origem === "COMPRA" && m.quantidade < 0));
const arred3 = (n: number) => Math.round(n * 1000) / 1000;

/** `antes` vem antes de `ponto` na ordem do razão (data, criação, id) */
function vemAntes(antes: LancamentoDoCusto, ponto: PontoDoRazao): boolean {
  const d = antes.data.getTime() - ponto.data.getTime();
  if (d !== 0) return d < 0;
  if (!ponto.criadoEm) return true;
  const c = antes.criadoEm.getTime() - ponto.criadoEm.getTime();
  if (c !== 0) return c < 0;
  return ponto.id === undefined || antes.id < ponto.id;
}

/** `movs`: os lançamentos dos produtos na ordem do razão (os que mudam o custo e os da separação bastam) */
export function custoNaData(movs: readonly LancamentoDoCusto[]): CustoNaData {
  type DoProduto = { movs: LancamentoDoCusto[]; entradas: EntradaComCusto[]; medios: Map<number, number | null> };
  const produtos = new Map<string, DoProduto>();
  const separado = new Map<string, number>();
  for (const m of movs) {
    // O separado para OS ainda é da empresa: pesa na média, como em custosMedios
    if (m.tipo === "RESERVA" || m.tipo === "DEVOLUCAO") { separado.set(m.produtoId, arred3((separado.get(m.produtoId) ?? 0) - m.quantidade)); continue; }
    if (!mudaOCusto(m)) continue;
    const p: DoProduto = produtos.get(m.produtoId) ?? { movs: [], entradas: [], medios: new Map() };
    produtos.set(m.produtoId, p);
    const entrada = { quantidade: m.quantidade, custoUnitario: m.custoUnitario!, saldoApos: m.saldoApos, redefine: m.tipo === "AJUSTE", separado: Math.max(0, separado.get(m.produtoId) ?? 0) };
    p.movs.push(m); p.entradas.push(entrada);
  }
  return (produtoId, ponto) => {
    const p = produtos.get(produtoId);
    if (!p) return null;
    // Quantas entradas vieram antes do ponto
    let n = 0, fim = p.movs.length;
    while (n < fim) { const meio = (n + fim) >> 1; if (vemAntes(p.movs[meio], ponto)) n = meio + 1; else fim = meio; }
    const medio = (k: number) => { if (!p.medios.has(k)) p.medios.set(k, custoMedioMovel(p.entradas.slice(0, k))); return p.medios.get(k)!; };
    for (let k = Math.max(1, n); k <= p.movs.length; k++) { const c = medio(k); if (c !== null) return c; }
    return null;
  };
}

/**
 * Cada lançamento com o custo por unidade e o valor (sempre positivos; null = produto sem custo). A entrada, o ajuste de
 * custo e a devolução ao fornecedor já têm o deles; o resto sai pelo custo da hora, e o estorno volta pelo que saiu.
 * `movs`: TODO o razão dos produtos até o fim do período, na ordem.
 */
export function custearRazao(movs: readonly LancamentoDoCusto[], custo: CustoNaData = custoNaData(movs)): Map<string, { unitario: number | null; valor: number | null }> {
  const saida = new Map<string, { unitario: number | null; valor: number | null }>();
  const aCustear = movs.filter((m) => {
    if (m.custoUnitario === null) return true;
    saida.set(m.id, { unitario: m.custoUnitario, valor: totalDaConta(Math.abs(m.quantidade), m.custoUnitario) });
    return false;
  });
  // O consumo e a separação da mesma OS são contas à parte: o estorno de um não acha a saída do outro
  const custeados = custearMovimentosOs(aCustear.map((m) => ({
    osId: `${m.tipo === "RESERVA" || m.tipo === "DEVOLUCAO" ? "separado" : m.tipo}|${m.refId ?? m.id}`, produtoId: m.produtoId, data: m.data, quantidade: m.quantidade, custo: custo(m.produtoId, m),
  })));
  aCustear.forEach((m, i) => {
    const { valor, custo: c } = custeados[i];
    const estorno = m.quantidade > 0 && valor !== null;
    saida.set(m.id, { unitario: estorno ? Math.round((-valor / m.quantidade) * 10_000) / 10_000 : c, valor: valor === null ? null : Math.abs(valor) });
  });
  return saida;
}
