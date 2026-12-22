/**
 * RELATÓRIOS DO ESTOQUE (Relatórios › Estoque; Frente E, item 12): giro, curva ABC e movimentações.
 *
 * O razão do estoque (MovimentacaoEstoque) é a verdade: cada movimento tem a quantidade com sinal e o saldo depois dele.
 *  - Consumo: o que saiu no período, líquido: as saídas (da OS e a avulsa, perda ou uso), as separações para a OS e as
 *    devoluções da sobra (que voltam e abatem), cada uma com o seu estorno. Entrada e ajuste não são consumo.
 *  - Estoque médio: a média do saldo de cada dia do período (até hoje), lida do razão.
 *  - Giro: o consumo dividido pelo estoque médio (quantas vezes o estoque "girou" no período).
 *  - Cobertura: em quantos dias o saldo de hoje acaba, no ritmo de consumo do período.
 *  - Curva ABC: os produtos com consumo, do maior valor consumido (consumo × custo médio) para o menor; A até 80% do
 *    valor acumulado, B até 95%, C o resto. O produto sem consumo no período fica em "Sem saída" (o parado).
 *  - Movimentações: cada movimento do período, com o tipo, a origem, a quantidade, o saldo depois e o custo.
 * Regras PURAS; o servidor em relatorios-estoque-server.ts. Só quem pode ver custo (lib/estoque/custo-acesso) vê valores.
 */
import { LABEL_ORIGEM, LABEL_TIPO, type OrigemMov, type TipoMov } from "@/lib/estoque/regras";
import type { FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_GIRO = "Giro de estoque e curva ABC";
export const SUB_GIRO = "O consumo de cada produto no período, o giro, a cobertura e a classe na curva ABC.";
export const URL_GIRO = "/estoque/relatorios/giro-abc";
export const API_GIRO = "/api/estoque/relatorios/giro-abc";
export const AJUDA_GIRO =
  "Consumo: as saídas e as separações para a OS, menos as devoluções. Estoque médio: a média do saldo de cada dia do período. Giro: consumo ÷ estoque médio.";
export const AJUDA_ABC =
  "Os produtos com consumo, do maior valor consumido (consumo × custo médio) ao menor: A até 80% do valor acumulado, B até 95%, C o resto.";
export const AJUDA_COBERTURA = "Em quantos dias o saldo de hoje acaba, no ritmo de consumo do período.";

export const TITULO_MOVIMENTACOES = "Movimentações de estoque";
export const SUB_MOVIMENTACOES = "Cada entrada, saída, separação, devolução e ajuste do período, de todos os produtos.";
export const URL_MOVIMENTACOES = "/estoque/relatorios/movimentacoes";
export const API_MOVIMENTACOES = "/api/estoque/relatorios/movimentacoes";

/** Os tipos que são consumo (a saída, a separação para a OS e a devolução da sobra, que abate) */
export const TIPOS_CONSUMO: readonly TipoMov[] = ["SAIDA", "RESERVA", "DEVOLUCAO"];
export const TIPOS_MOV: readonly TipoMov[] = ["ENTRADA", "SAIDA", "RESERVA", "DEVOLUCAO", "AJUSTE"];
export const ORIGENS_MOV: readonly OrigemMov[] = ["COMPRA", "ENTRADA_MANUAL", "OS", "AJUSTE", "INVENTARIO"];
export const tipoMovDaUrl = (v: string | null | undefined): TipoMov | null => (TIPOS_MOV as readonly string[]).includes(v ?? "") ? (v as TipoMov) : null;
export const origemMovDaUrl = (v: string | null | undefined): OrigemMov | null => (ORIGENS_MOV as readonly string[]).includes(v ?? "") ? (v as OrigemMov) : null;

export const CLASSES_ABC = ["A", "B", "C", "sem"] as const;
export type ClasseAbc = (typeof CLASSES_ABC)[number];
export const ROTULO_CLASSE: Record<ClasseAbc, string> = { A: "Classe A", B: "Classe B", C: "Classe C", sem: "Sem saída" };
export const classeDaUrl = (v: string | null | undefined): ClasseAbc | null => (CLASSES_ABC as readonly string[]).includes(v ?? "") ? (v as ClasseAbc) : null;
/** Os cortes da curva (o valor acumulado ANTES do produto) */
export const CORTE_A = 80;
export const CORTE_B = 95;

export interface ProdutoGiro {
  id: string;
  nome: string;
  codigo: number | null;
  unidade: string;
  categoria: string | null;
  /** O custo médio de hoje (lib/estoque/custo › custosMedios); null = sem entrada com custo */
  custoMedio: number | null;
}

/** Um movimento do razão, na ordem do razão (data, criação, id) */
export interface MovGiro {
  produtoId: string;
  /** AAAA-MM-DD (o dia de Brasília) */
  dia: string;
  tipo: TipoMov;
  /** Com sinal */
  quantidade: number;
  saldoApos: number;
}

export interface LinhaGiro {
  produtoId: string;
  nome: string;
  codigo: number | null;
  unidade: string;
  categoria: string | null;
  saldoInicial: number;
  entradas: number;
  consumo: number;
  ajustes: number;
  saldoFinal: number;
  estoqueMedio: number;
  /** consumo ÷ estoque médio, uma casa; null = sem estoque médio */
  giro: number | null;
  /** Dias até o saldo acabar no ritmo do período; null = sem consumo ou sem saldo */
  cobertura: number | null;
  custoMedio: number | null;
  valorConsumo: number;
  valorEstoque: number;
  /** % do valor consumido, uma casa */
  percentual: number;
  acumulado: number;
  classe: ClasseAbc;
}

const arred3 = (n: number) => Math.round(n * 1000) / 1000;
const um = (n: number) => Math.round(n * 10) / 10;
const cent = (n: number) => Math.round(n * 100);
const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** Dias entre dois dias civis (b − a) */
export const diasEntre = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86_400_000);

/**
 * O giro e a curva ABC. `movs`: o razão de todos os produtos do começo até o fim do período (na ordem do razão);
 * `dias`: o período; `hoje`: o estoque médio e a cobertura contam até hoje (o futuro ainda não aconteceu).
 */
export function giroEAbc(produtos: readonly ProdutoGiro[], movs: readonly MovGiro[], dias: { de: string; ate: string }, hoje: string) {
  const fim = dias.ate < hoje ? dias.ate : hoje;
  const nDias = fim >= dias.de ? diasEntre(dias.de, fim) + 1 : 0;
  const porProduto = new Map<string, MovGiro[]>();
  for (const m of movs) {
    if (m.dia > dias.ate) continue;
    const l = porProduto.get(m.produtoId) ?? [];
    l.push(m);
    porProduto.set(m.produtoId, l);
  }
  const base = produtos.flatMap((p) => {
    const ms_ = porProduto.get(p.id) ?? [];
    let saldoInicial = 0, entradas = 0, consumo = 0, ajustes = 0, movNoPeriodo = 0;
    for (const m of ms_) {
      if (m.dia < dias.de) { saldoInicial = m.saldoApos; continue; }
      movNoPeriodo += 1;
      if (m.tipo === "ENTRADA") entradas += m.quantidade;
      else if (m.tipo === "AJUSTE") ajustes += m.quantidade;
      else if (TIPOS_CONSUMO.includes(m.tipo)) consumo -= m.quantidade;
    }
    const saldoFinal = ms_.length ? ms_[ms_.length - 1].saldoApos : 0;
    if (!movNoPeriodo && arred3(saldoFinal) === 0) return [];
    // O estoque médio: o saldo no fim de cada dia, de `de` até `fim`, pesado pelos dias
    let soma = 0, saldo = saldoInicial, desde = dias.de;
    if (nDias > 0) {
      for (const m of ms_) {
        if (m.dia < dias.de) continue;
        if (m.dia > fim) break;
        if (m.dia > desde) { soma += saldo * diasEntre(desde, m.dia); desde = m.dia; }
        saldo = m.saldoApos;
      }
      soma += saldo * (diasEntre(desde, fim) + 1);
    }
    const estoqueMedio = nDias > 0 ? arred3(soma / nDias) : arred3((saldoInicial + saldoFinal) / 2);
    const c = arred3(consumo);
    const custo = p.custoMedio;
    return [{
      produtoId: p.id, nome: p.nome, codigo: p.codigo, unidade: p.unidade, categoria: p.categoria,
      saldoInicial: arred3(saldoInicial), entradas: arred3(entradas), consumo: c, ajustes: arred3(ajustes), saldoFinal: arred3(saldoFinal),
      estoqueMedio,
      giro: estoqueMedio > 0 ? um(Math.max(0, c) / estoqueMedio) : null,
      cobertura: c > 0 && saldoFinal > 0 && nDias > 0 ? Math.floor(saldoFinal / (c / nDias)) : null,
      custoMedio: custo,
      valorConsumo: custo != null && c > 0 ? cent(c * custo) / 100 : 0,
      valorEstoque: custo != null && saldoFinal > 0 ? cent(saldoFinal * custo) / 100 : 0,
    }];
  });
  const comConsumo = base.filter((l) => l.consumo > 0)
    .sort((a, b) => b.valorConsumo - a.valorConsumo || b.consumo - a.consumo || a.nome.localeCompare(b.nome, "pt-BR"));
  const totalConsumo = comConsumo.reduce((t, l) => t + cent(l.valorConsumo), 0);
  let acum = 0;
  const abc: LinhaGiro[] = comConsumo.map((l) => {
    const antes = totalConsumo ? (acum / totalConsumo) * 100 : 100;
    acum += cent(l.valorConsumo);
    const classe: ClasseAbc = antes < CORTE_A ? "A" : antes < CORTE_B ? "B" : "C";
    return { ...l, percentual: totalConsumo ? um((cent(l.valorConsumo) / totalConsumo) * 100) : 0, acumulado: totalConsumo ? um((acum / totalConsumo) * 100) : 0, classe };
  });
  // O parado: o que tem mais dinheiro primeiro
  const parados: LinhaGiro[] = base.filter((l) => !(l.consumo > 0))
    .sort((a, b) => b.valorEstoque - a.valorEstoque || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((l) => ({ ...l, percentual: 0, acumulado: 0, classe: "sem" as const }));
  const linhas = [...abc, ...parados];
  const valorEstoque = linhas.reduce((t, l) => t + cent(l.valorEstoque), 0);
  const medioEmValor = linhas.reduce((t, l) => t + (l.custoMedio != null ? cent(l.estoqueMedio * l.custoMedio) : 0), 0);
  const classes = Object.fromEntries(CLASSES_ABC.map((k) => {
    const ls = linhas.filter((l) => l.classe === k);
    return [k, { produtos: ls.length, valorConsumo: ls.reduce((t, l) => t + cent(l.valorConsumo), 0) / 100, valorEstoque: ls.reduce((t, l) => t + cent(l.valorEstoque), 0) / 100 }];
  })) as Record<ClasseAbc, { produtos: number; valorConsumo: number; valorEstoque: number }>;
  return {
    linhas,
    dias: nDias,
    total: {
      produtos: linhas.length, valorConsumo: totalConsumo / 100, valorEstoque: valorEstoque / 100,
      /** O giro em valor: o consumido ÷ o estoque médio em dinheiro */
      giro: medioEmValor > 0 ? um(totalConsumo / medioEmValor) : null,
    },
    classes,
  };
}

/* ── Movimentações ── */

export interface LinhaMovimentacao {
  id: string;
  /** ISO (o instante) */
  data: string;
  produtoId: string;
  produto: string;
  unidade: string;
  tipo: TipoMov;
  origem: OrigemMov;
  /** Com sinal */
  quantidade: number;
  saldoApos: number;
  custoUnitario: number | null;
  /** |quantidade| × custo unitário (null = sem custo no movimento) */
  valor: number | null;
  observacao: string | null;
  usuario: string | null;
}

/** O resumo por tipo: quantos movimentos e o valor (só os que têm custo) */
export function resumoMovimentacoes(movs: readonly { tipo: TipoMov; quantidade: number; custoUnitario: number | null }[]) {
  return TIPOS_MOV.map((tipo) => {
    const ls = movs.filter((m) => m.tipo === tipo);
    return { tipo, rotulo: LABEL_TIPO[tipo], movimentos: ls.length, valor: ls.reduce((t, m) => t + (m.custoUnitario != null ? cent(Math.abs(m.quantidade) * m.custoUnitario) : 0), 0) / 100 };
  });
}

export const valorDoMovimento = (quantidade: number, custo: number | null) => (custo == null ? null : cent(Math.abs(quantidade) * custo) / 100);

/* ── Endereços e arquivos ── */

export interface ParamsEstoqueRel {
  classe?: string | null; tipo?: string | null; origem?: string | null; pagina?: string | null;
  mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null;
}

function href(base: string, api: string, p: ParamsEstoqueRel, formato?: FormatoTabela) {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["classe", "tipo", "origem", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (!formato && p.pagina) q.set("pagina", p.pagina);
  const s = q.toString();
  return `${formato ? api : base}${s ? `?${s}` : ""}`;
}
export const hrefGiro = (p: ParamsEstoqueRel = {}, formato?: FormatoTabela) => href(URL_GIRO, API_GIRO, p, formato);
export const hrefMovimentacoes = (p: ParamsEstoqueRel = {}, formato?: FormatoTabela) => href(URL_MOVIMENTACOES, API_MOVIMENTACOES, p, formato);

/** "giro-e-curva-abc-2026", "movimentacoes-de-estoque-2026-03" */
export function arquivoEstoque(base: string, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

/** "12,5 un" */
export const quantidadeUn = (q: number, un: string) => `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`;
/** "21/12/2026, 15:04" (no horário de Brasília) */
export const dataHoraBr = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** "12 · Gás R-410A" (o código do produto na frente, quando tem) */
export const nomeProduto = (l: { nome: string; codigo: number | null }) => (l.codigo != null ? `${l.codigo} · ${l.nome}` : l.nome);

/* ── O Exportar ── */

export function tabelaGiro(r: ReturnType<typeof giroEAbc>, o: { rotuloPeriodo: string; classe: ClasseAbc | null; arquivo: string }): RelatorioTabela {
  const linhas = o.classe ? r.linhas.filter((l) => l.classe === o.classe) : r.linhas;
  const corpo: LinhaTabela[] = linhas.map((l) => ({
    celulas: [
      nomeProduto(l), l.unidade, l.classe === "sem" ? "Sem saída" : l.classe, l.saldoInicial, l.entradas, l.consumo, l.saldoFinal, l.estoqueMedio,
      l.giro, l.cobertura, l.custoMedio, l.valorConsumo, l.classe === "sem" ? null : l.percentual, l.classe === "sem" ? null : l.acumulado, l.valorEstoque,
    ],
  }));
  if (linhas.length) {
    const vc = linhas.reduce((t, l) => t + cent(l.valorConsumo), 0) / 100, ve = linhas.reduce((t, l) => t + cent(l.valorEstoque), 0) / 100;
    corpo.push({ celulas: [`Total (${linhas.length} ${linhas.length === 1 ? "produto" : "produtos"})`, null, null, null, null, null, null, null, o.classe ? null : r.total.giro, null, null, vc, null, null, ve], estilo: "total" });
  }
  return {
    titulo: TITULO_GIRO,
    filtros: [`Período: ${o.rotuloPeriodo}`, ...(o.classe ? [ROTULO_CLASSE[o.classe]] : [])],
    secoes: [
      {
        titulo: "Giro e curva ABC",
        colunas: [
          { titulo: "Produto", largura: 34 }, { titulo: "Un.", largura: 6 }, { titulo: "Classe", largura: 9 },
          { titulo: "Saldo inicial", tipo: "numero" }, { titulo: "Entradas", tipo: "numero" }, { titulo: "Consumo", tipo: "numero" },
          { titulo: "Saldo final", tipo: "numero" }, { titulo: "Estoque médio", tipo: "numero" }, { titulo: "Giro", tipo: "numero" },
          { titulo: "Cobertura (dias)", tipo: "numero" }, { titulo: "Custo médio", tipo: "valor" }, { titulo: "Valor consumido", tipo: "valor" },
          { titulo: "% do consumo", tipo: "percentual" }, { titulo: "% acumulado", tipo: "percentual" }, { titulo: "Valor em estoque", tipo: "valor" },
        ],
        linhas: corpo,
        vazio: "Nenhum produto com saldo ou movimento no período.",
      },
      {
        titulo: "Resumo da curva ABC",
        colunas: [{ titulo: "Classe", largura: 16 }, { titulo: "Produtos", tipo: "numero" }, { titulo: "Valor consumido", tipo: "valor" }, { titulo: "Valor em estoque", tipo: "valor" }],
        linhas: CLASSES_ABC.map((k) => ({ celulas: [ROTULO_CLASSE[k], r.classes[k].produtos, r.classes[k].valorConsumo, r.classes[k].valorEstoque] })),
      },
    ],
    arquivo: o.arquivo,
  };
}

export function tabelaMovimentacoes(
  linhas: readonly LinhaMovimentacao[], resumo: ReturnType<typeof resumoMovimentacoes>,
  o: { rotuloPeriodo: string; tipo: TipoMov | null; origem: OrigemMov | null; comCusto: boolean; arquivo: string },
): RelatorioTabela {
  return {
    titulo: TITULO_MOVIMENTACOES,
    filtros: [`Período: ${o.rotuloPeriodo}`, ...(o.tipo ? [`Tipo: ${LABEL_TIPO[o.tipo]}`] : []), ...(o.origem ? [`Origem: ${LABEL_ORIGEM[o.origem]}`] : [])],
    secoes: [
      {
        titulo: "Movimentações",
        colunas: [
          { titulo: "Produto", largura: 30 }, { titulo: "Data", largura: 17 }, { titulo: "Tipo", largura: 11 }, { titulo: "Origem", largura: 16 },
          { titulo: "Quantidade", tipo: "numero" }, { titulo: "Un.", largura: 6 }, { titulo: "Saldo depois", tipo: "numero" },
          ...(o.comCusto ? [{ titulo: "Custo unitário", tipo: "valor" as const }, { titulo: "Valor", tipo: "valor" as const }] : []),
          { titulo: "Usuário", largura: 18 }, { titulo: "Observação", largura: 40 },
        ],
        linhas: linhas.map((l) => ({
          celulas: [
            l.produto, dataHoraBr(l.data), LABEL_TIPO[l.tipo], LABEL_ORIGEM[l.origem], l.quantidade, l.unidade, l.saldoApos,
            ...(o.comCusto ? [l.custoUnitario, l.valor] : []), l.usuario ?? "", l.observacao ?? "",
          ],
        })),
        vazio: "Nenhuma movimentação no período.",
      },
      {
        titulo: "Resumo por tipo",
        colunas: [{ titulo: "Tipo", largura: 16 }, { titulo: "Movimentos", tipo: "numero" }, ...(o.comCusto ? [{ titulo: "Valor", tipo: "valor" as const }] : [])],
        linhas: resumo.map((r) => ({ celulas: [r.rotulo, r.movimentos, ...(o.comCusto ? [r.valor] : [])] })),
      },
    ],
    arquivo: o.arquivo,
  };
}
