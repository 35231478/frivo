/**
 * PROJETOS / OBRAS (O-3, PR B) — o CUSTO REAL da obra. Regras PURAS (sem banco). Cada real entra uma vez só, de uma fonte
 * só:
 *  - MATERIAL:
 *     - o consumo nas OS da obra que SAIU DO ESTOQUE (o razão do Estoque), cada saída pelo último custo de compra
 *       até a hora dela, e o estorno pelo custo da saída que ele desfaz (lib/estoque/custo-os, a mesma da Margem);
 *     - os itens das notas de compra lançadas ligados à obra que NÃO entraram no estoque (sem produto, produto que não
 *       controla estoque, ou Estoque desligado). O item que entrou no estoque NÃO conta pela nota: conta quando é usado
 *       (é isso que impede o custo em dobro);
 *     - a despesa de campo de categoria Material (comprado em campo, fora do estoque).
 *  - MÃO DE OBRA: as horas das atividades das OS da obra (do início à conclusão, sem as pausas, no máximo a jornada de
 *    cada dia) × o custo por hora de quem trabalhou: o CONGELADO na conclusão da atividade (o apontamento); a atividade
 *    antiga sem apontamento usa o custo de hoje do Custo de pessoal até alguém Recalcular. O detalhe por pessoa só vai
 *    para quem tem Financeiro › Custo de pessoal; os demais veem o total do grupo.
 *  - DESPESAS INDIRETAS: as despesas de campo aprovadas das OS da obra (fora as de Material).
 *  - TERCEIROS E OUTROS: o serviço comprado para a obra ou para uma OS dela (o pedido de serviço) e as contas a pagar
 *    ligadas à obra (campo Obra), não canceladas. A conta da nota de compra, do
 *    reembolso de despesa e do colaborador não leva obra: a nota, a despesa e as horas já contam.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { centavos } from "@/lib/folha/calculo";
import { GRUPOS_CUSTO, LABEL_GRUPO, type GrupoCusto } from "@/lib/projetos/planilha";

/** O custo das horas de uma pessoa numa atividade, em centavos: a mesma conta na obra, no apontamento e na Margem */
export const custoDasHoras = (horas: number, custoHora: number | null) => centavos(horas * (custoHora ?? 0));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Jornada máxima de um dia de atividade (horas): a atividade que atravessa dias não conta as noites */
export const JORNADA_MAXIMA_DIA = 10;

/** O consumo de um produto numa OS da obra, pelo razão: a saída líquida (as saídas − os estornos) e o custo médio delas */
export interface SaidaEstoque { produtoId: string; descricao: string; unidade: string; quantidade: number; custoUnitario: number | null }
/** Um item de nota de compra lançada (ou do recebimento sem nota) ligado à obra. `servico`: veio de um pedido de serviço */
export interface ItemNotaObra { id: string; produtoId: string | null; descricao: string; valor: number; passouPeloEstoque: boolean; nota: string; servico?: boolean }
/**
 * As horas de uma pessoa numa atividade (já sem pausas) e o custo por hora dela (null = sem Custo de pessoal).
 * `congelado`: o custo veio do apontamento da conclusão; false = o custo de hoje (atividade antiga, sem apontamento).
 */
export interface HorasPessoa { tecnicoId: string; nome: string; horas: number; custoHora: number | null; congelado: boolean }
export interface DespesaObra { valor: number; categoria: string }
export interface ContaObra { id: string; numero: string; descricao: string; valor: number }

export interface FontesCustoReal {
  saidas: readonly SaidaEstoque[];
  notas: readonly ItemNotaObra[];
  horas: readonly HorasPessoa[];
  despesas: readonly DespesaObra[];
  contas: readonly ContaObra[];
}

export interface CustoReal {
  grupos: { grupo: GrupoCusto; rotulo: string; valor: number }[];
  total: number;
  material: {
    estoque: number; notas: number; despesas: number;
    /** os itens de nota que contam (os que não passaram pelo estoque), para distribuir nos capítulos */
    notasItens: { produtoId: string | null; valor: number }[];
    /** produtos que saíram sem custo de compra nenhum (contam zero) */
    semCusto: number;
    itens: { produtoId: string; descricao: string; unidade: string; quantidade: number; valor: number }[];
  };
  maoDeObra: {
    horas: number; valor: number;
    /** horas de quem não tem custo no Custo de pessoal (contam zero) */
    horasSemCusto: number;
    /** horas das atividades antigas, sem o custo congelado na conclusão: contam pelo custo de hoje até Recalcular */
    horasCustoDeHoje: number;
    /** por pessoa: só para quem tem Custo de pessoal (null para os demais) */
    pessoas: { tecnicoId: string; nome: string; horas: number; custoHora: number | null; valor: number }[] | null;
  };
  despesas: number;
  /** o serviço comprado para a obra (o parceiro), no grupo Terceiros */
  servicos: number;
  contas: { total: number; itens: ContaObra[] };
}

/** O custo real por grupo, sem contar nada duas vezes. `porPessoa`: Financeiro › Custo de pessoal */
export function custoReal(f: FontesCustoReal, porPessoa: boolean): CustoReal {
  // Material: o consumo do estoque (por produto), as notas fora do estoque e as compras em campo
  const porProduto = new Map<string, { produtoId: string; descricao: string; unidade: string; quantidade: number; valor: number }>();
  let semCusto = 0;
  for (const s of f.saidas) {
    if (!(s.quantidade !== 0)) continue;
    if (s.custoUnitario === null) semCusto++;
    const atual = porProduto.get(s.produtoId) ?? { produtoId: s.produtoId, descricao: s.descricao, unidade: s.unidade, quantidade: 0, valor: 0 };
    atual.quantidade = r3(atual.quantidade + s.quantidade);
    atual.valor = r2(atual.valor + s.quantidade * (s.custoUnitario ?? 0));
    porProduto.set(s.produtoId, atual);
  }
  const itens = [...porProduto.values()].filter((i) => i.quantidade !== 0 || i.valor !== 0).sort((a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao, "pt-BR"));
  const estoque = r2(itens.reduce((s, i) => s + i.valor, 0));
  const foraDoEstoque = f.notas.filter((n) => !n.passouPeloEstoque);
  const deMaterial = foraDoEstoque.filter((n) => !n.servico);
  const notas = r2(deMaterial.reduce((s, n) => s + n.valor, 0));
  const servicos = r2(foraDoEstoque.filter((n) => n.servico).reduce((s, n) => s + n.valor, 0));
  const despMaterial = r2(f.despesas.filter((d) => d.categoria === "MATERIAL").reduce((s, d) => s + d.valor, 0));
  const despesas = r2(f.despesas.filter((d) => d.categoria !== "MATERIAL").reduce((s, d) => s + d.valor, 0));
  // Mão de obra: horas × custo por hora, por pessoa. A mesma pessoa pode ter custos diferentes (congelados em datas
  // diferentes). O valor soma atividade a atividade, em centavos (o total da obra é a soma das OS dela, como na Margem)
  const pessoas = new Map<string, { tecnicoId: string; nome: string; valor: number; porCusto: Map<number, number> }>();
  for (const h of f.horas) {
    const p = pessoas.get(h.tecnicoId) ?? { tecnicoId: h.tecnicoId, nome: h.nome, valor: 0, porCusto: new Map<number, number>() };
    const c = h.custoHora ?? 0;
    p.valor += custoDasHoras(h.horas, c);
    p.porCusto.set(c, r4((p.porCusto.get(c) ?? 0) + h.horas));
    pessoas.set(h.tecnicoId, p);
  }
  const listaPessoas = [...pessoas.values()].map((p) => {
    const faixas = [...p.porCusto];
    const horasP = r4(faixas.reduce((s, [, h]) => s + h, 0));
    const valor = r2(p.valor);
    const comCusto = faixas.filter(([c]) => c > 0);
    // Um custo só: ele; mais de um: a média ponderada pelas horas (o valor é a soma exata de cada faixa)
    const custoHora = !comCusto.length ? null : comCusto.length === 1 && faixas.length === 1 ? comCusto[0][0] : (horasP > 0 ? r2(valor / horasP) : null);
    return { tecnicoId: p.tecnicoId, nome: p.nome, horas: horasP, custoHora, valor };
  }).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
  const valorMO = r2(listaPessoas.reduce((s, p) => s + p.valor, 0));
  const horas = r2(listaPessoas.reduce((s, p) => s + p.horas, 0));
  const horasSemCusto = r2(f.horas.filter((h) => !h.custoHora).reduce((s, h) => s + h.horas, 0));
  const horasCustoDeHoje = r2(f.horas.filter((h) => !h.congelado).reduce((s, h) => s + h.horas, 0));
  const contas = r2(f.contas.reduce((s, c) => s + c.valor, 0));
  const por: Record<GrupoCusto, number> = {
    MATERIAL: r2(estoque + notas + despMaterial), MAO_DE_OBRA: valorMO, TERCEIROS: r2(servicos + contas), INDIRETOS: despesas, IMPOSTOS: 0,
  };
  return {
    grupos: GRUPOS_CUSTO.map((g) => ({ grupo: g, rotulo: g === "TERCEIROS" ? "Terceiros e outros" : LABEL_GRUPO[g], valor: por[g] })),
    total: r2(GRUPOS_CUSTO.reduce((s, g) => s + por[g], 0)),
    material: { estoque, notas, despesas: despMaterial, semCusto, itens, notasItens: deMaterial.map((n) => ({ produtoId: n.produtoId, valor: n.valor })) },
    maoDeObra: { horas, valor: valorMO, horasSemCusto, horasCustoDeHoje, pessoas: porPessoa ? listaPessoas : null },
    despesas,
    servicos,
    contas: { total: contas, itens: [...f.contas] },
  };
}

/** Um intervalo de tempo (pausa) */
export interface Intervalo { inicio: Date; fim: Date | null }

/**
 * As horas de uma atividade: da largada à conclusão, sem as pausas (as que se cruzam contam uma vez); no máximo a
 * jornada de cada dia (a atividade que atravessa a noite não conta as horas de madrugada). Sem início ou sem fim: zero.
 */
export function horasDaAtividade(inicio: Date | null, fim: Date | null, pausas: readonly Intervalo[], tempoExecucaoMs: (i: Date, f: Date, p: readonly Intervalo[]) => number): number {
  if (!inicio || !fim || fim <= inicio) return 0;
  return r4(trechosDeTrabalho(inicio, fim, pausas).reduce((s, t) => s + limitarJornada(t.inicio, t.fim, tempoExecucaoMs(t.inicio, t.fim, pausas)), 0));
}

/** O dia de Brasília (UTC−3) */
const diaBR = (d: Date) => Math.floor((d.getTime() - 3 * 3_600_000) / 86_400_000);

/**
 * Os trechos de trabalho separados por pausa que vira o dia (a OS reaberta, a falta de peça): a jornada máxima vale para
 * cada um. Sem isso, os dias parados aumentavam o teto, e as horas cortadas por ele voltavam. A pausa que termina no mesmo
 * dia não separa: um dia, um teto.
 */
export function trechosDeTrabalho(inicio: Date, fim: Date, pausas: readonly Intervalo[]): { inicio: Date; fim: Date }[] {
  const out: { inicio: Date; fim: Date }[] = [];
  let desde = inicio;
  for (const p of [...pausas].sort((a, b) => a.inicio.getTime() - b.inicio.getTime())) {
    const volta = p.fim ?? fim;
    if (volta <= desde || p.inicio >= fim || diaBR(volta) === diaBR(p.inicio)) continue;
    if (p.inicio > desde) out.push({ inicio: desde, fim: p.inicio });
    desde = volta;
  }
  if (fim > desde) out.push({ inicio: desde, fim });
  return out;
}

/**
 * `ms` de trabalho numa atividade de `inicio` a `fim`, em horas, no máximo a jornada de cada dia de Brasília que ela
 * atravessa. Serve também às horas já partilhadas entre OS simultâneas (lib/projetos/horas-simultaneas-server).
 */
export function limitarJornada(inicio: Date, fim: Date, ms: number): number {
  if (fim <= inicio) return 0;
  // Os dias de Brasília que a atividade atravessa
  const dias = Math.max(1, diaBR(fim) - diaBR(inicio) + 1);
  return r4(Math.min(Math.max(0, ms) / 3_600_000, dias * JORNADA_MAXIMA_DIA));
}
