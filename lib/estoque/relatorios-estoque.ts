/**
 * RELATÓRIOS DO ESTOQUE (Relatórios › Estoque; Frente E, item 12): giro, curva ABC e movimentações.
 *
 * O razão do estoque (MovimentacaoEstoque) é a verdade: cada movimento tem a quantidade com sinal e o saldo depois dele.
 *  - Consumo: o que saiu no período, líquido: as saídas (da OS e a avulsa, perda ou uso), as separações para a OS e as
 *    devoluções da sobra (que voltam e abatem), cada uma com o seu estorno. Entrada e ajuste não são consumo.
 *  - Entradas: o que entrou, menos o que voltou ao fornecedor (devolução, ou compra desfeita ao ser alterada). Não é consumo.
 *    Saldo inicial + entradas − consumo + ajustes = saldo final.
 *  - Estoque médio: a média do saldo de cada dia do período (até hoje), lida do razão.
 *  - Giro: o consumo dividido pelo estoque médio (quantas vezes o estoque "girou" no período).
 *  - Cobertura: em quantos dias o saldo de hoje acaba, no ritmo de consumo do período.
 *  - Curva ABC: os produtos com consumo, do maior valor consumido (consumo × custo médio) para o menor; A até 80% do
 *    valor acumulado, B até 95%, C o resto. O produto sem consumo no período fica em "Sem saída" (o parado).
 *  - Movimentações: cada movimento do período, com o tipo, a origem, a quantidade, o saldo depois e o custo.
 * Regras PURAS; o servidor em relatorios-estoque-server.ts. Só quem pode ver custo (lib/estoque/custo-acesso) vê valores.
 */
import { compararTexto } from "@/lib/ordem-texto";
import { LABEL_ORIGEM_EXTRATO, LABEL_TIPO_EXTRATO, type OrigemExtrato, type OrigemMov, type TipoExtrato, type TipoMov } from "@/lib/estoque/regras";
import type { ColunaTabela, FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { totalDaConta } from "@/lib/arredondar";

export const TITULO_GIRO = "Giro de estoque e curva ABC";
/** Os dois relatórios da mesma conta (Conta Azul, linha 179): o giro de cada produto e a curva ABC */
export const VISOES_GIRO = ["giro", "abc"] as const;
export type VisaoGiro = (typeof VISOES_GIRO)[number];
export const visaoGiroDaUrl = (v: string | null | undefined): VisaoGiro => (v === "abc" ? "abc" : "giro");
export const TITULO_VISAO_GIRO: Record<VisaoGiro, string> = { giro: "Giro de estoque", abc: "Curva ABC" };
export const SUB_VISAO_GIRO: Record<VisaoGiro, string> = {
  giro: "As entradas, o consumo, o giro e a cobertura de cada produto no período.",
  abc: "Os produtos do maior para o menor valor consumido, com a parte de cada um e a classe.",
};
export const URL_GIRO = "/estoque/relatorios/giro-abc";
export const API_GIRO = "/api/estoque/relatorios/giro-abc";
export const AJUDA_GIRO =
  "Consumo: as saídas e as separações para a OS, menos as devoluções. Estoque médio: a média do saldo de cada dia do período. Giro: consumo ÷ estoque médio.";
export const AJUDA_VALOR_ESTOQUE = "Valor em estoque: o disponível mais o separado para OS, pelo custo médio.";
export const AJUDA_ENTRADAS = "O que entrou no período, menos o que voltou ao fornecedor.";
export const AJUDA_ABC =
  "Os produtos com consumo, do maior valor consumido (consumo × custo médio) ao menor: A até 80% do valor acumulado, B até 95%, C o resto.";
export const AJUDA_COBERTURA = "Em quantos dias o saldo final do período acaba, no ritmo de consumo dele.";

export const TITULO_MOVIMENTACOES = "Movimentações de estoque";
export const SUB_MOVIMENTACOES = "Cada entrada, saída, separação, devolução e ajuste do período, de todos os produtos.";
export const URL_MOVIMENTACOES = "/estoque/relatorios/movimentacoes";
export const API_MOVIMENTACOES = "/api/estoque/relatorios/movimentacoes";

/** Os tipos que são consumo (a saída, a separação para a OS e a devolução da sobra, que abate) */
export const TIPOS_CONSUMO: readonly TipoMov[] = ["SAIDA", "RESERVA", "DEVOLUCAO"];
export const TIPOS_MOV: readonly TipoExtrato[] = ["ENTRADA", "SAIDA", "TRANSFERENCIA", "RESERVA", "DEVOLUCAO", "AJUSTE"];
/** As mesmas do extrato do produto: a venda sem OS aparece como Venda */
export const ORIGENS_MOV: readonly OrigemExtrato[] = ["COMPRA", "ENTRADA_MANUAL", "OS", "VENDA", "AJUSTE", "INVENTARIO", "SALDO_INICIAL"];
export const tipoMovDaUrl = (v: string | null | undefined): TipoExtrato | null => (TIPOS_MOV as readonly string[]).includes(v ?? "") ? (v as TipoExtrato) : null;
export const origemMovDaUrl = (v: string | null | undefined): OrigemExtrato | null => (ORIGENS_MOV as readonly string[]).includes(v ?? "") ? (v as OrigemExtrato) : null;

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
  /** O Código (SKU) do cadastro ou, sem ele, o número do sistema */
  codigo: string | number | null;
  unidade: string;
  categoria: string | null;
  /** O custo médio de hoje (lib/estoque/custo › custosMedios); null = sem entrada com custo */
  custoMedio: number | null;
  /** O separado para OS, ainda não usado (saiu do saldo, mas ainda é da empresa): entra no valor em estoque, como na Situação de estoque */
  reservado?: number;
}

/** Um movimento do razão, na ordem do razão (data, criação, id) */
export interface MovGiro {
  produtoId: string;
  /** AAAA-MM-DD (o dia de Brasília) */
  dia: string;
  tipo: TipoMov;
  /** COMPRA numa saída = voltou ao fornecedor */
  origem?: OrigemMov;
  /** Com sinal */
  quantidade: number;
  saldoApos: number;
  /** Quanto o lançamento vale, sempre positivo (lib/estoque/custo-na-data › custearRazao) */
  valor?: number | null;
}

export interface LinhaGiro {
  produtoId: string;
  nome: string;
  /** O Código (SKU) do cadastro ou, sem ele, o número do sistema */
  codigo: string | number | null;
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
    let saldoInicial = 0, entradas = 0, consumo = 0, consumido = 0, ajustes = 0, movNoPeriodo = 0;
    for (const m of ms_) {
      if (m.dia < dias.de) { saldoInicial = m.saldoApos; continue; }
      movNoPeriodo += 1;
      if (m.tipo === "ENTRADA" || (m.tipo === "SAIDA" && m.origem === "COMPRA")) entradas += m.quantidade;
      else if (m.tipo === "AJUSTE") ajustes += m.quantidade;
      else if (TIPOS_CONSUMO.includes(m.tipo)) { consumo -= m.quantidade; consumido -= Math.sign(m.quantidade) * cent(m.valor ?? 0); }
    }
    const saldoFinal = ms_.length ? ms_[ms_.length - 1].saldoApos : 0;
    if (!movNoPeriodo && arred3(saldoFinal) === 0 && !p.reservado) return [];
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
      // Cada saída pelo custo da hora dela: a compra seguinte não muda o que já foi consumido
      valorConsumo: c > 0 ? Math.max(0, consumido) / 100 : 0,
      valorEstoque: custo != null ? cent(Math.max(0, saldoFinal + (p.reservado ?? 0)) * custo) / 100 : 0,
    }];
  });
  const comConsumo = base.filter((l) => l.consumo > 0)
    .sort((a, b) => b.valorConsumo - a.valorConsumo || b.consumo - a.consumo || compararTexto(a.nome, b.nome));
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
    .sort((a, b) => b.valorEstoque - a.valorEstoque || compararTexto(a.nome, b.nome))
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
  tipo: TipoExtrato;
  /** Vazia na transferência */
  origem: OrigemExtrato | null;
  /** Só na transferência: "Almoxarifado → Filial" */
  locais: string | null;
  /** Com sinal; sem sinal na transferência */
  quantidade: number;
  saldoApos: number;
  custoUnitario: number | null;
  /** Quanto o lançamento vale, com o sinal de `valorNoTipo` (null = produto sem custo) */
  valor: number | null;
  observacao: string | null;
  usuario: string | null;
}

/** A origem na coluna: na transferência, de onde saiu e para onde foi */
export const origemDaLinha = (l: Pick<LinhaMovimentacao, "origem" | "locais">) => l.locais ?? (l.origem ? LABEL_ORIGEM_EXTRATO[l.origem] : "");

/**
 * O valor do lançamento dentro do tipo dele, com sinal: a entrada, a saída e a separação valem positivo, e o que desfaz
 * uma delas (o estorno de saída, a devolução ao fornecedor) vale negativo; no ajuste, negativo é perda. Assim a coluna
 * Valor, na tela e nos arquivos, soma o mesmo que o Resumo por tipo.
 */
export function valorNoTipo(m: { tipo: TipoExtrato; quantidade: number; valor: number | null }): number | null {
  if (!m.valor) return m.valor;
  return (m.tipo === "SAIDA" || m.tipo === "RESERVA" ? -1 : 1) * Math.sign(m.quantidade) * m.valor;
}

/** O resumo por tipo: quantos movimentos e o valor, a soma de `valorNoTipo` */
export function resumoMovimentacoes(movs: readonly { tipo: TipoExtrato; quantidade: number; valor: number | null }[]) {
  return TIPOS_MOV.map((tipo) => {
    const ls = movs.filter((m) => m.tipo === tipo), soma = ls.reduce((t, m) => t + cent(valorNoTipo(m) ?? 0), 0);
    return { tipo, rotulo: LABEL_TIPO_EXTRATO[tipo], movimentos: ls.length, valor: soma / 100 };
  });
}

export const valorDoMovimento = (quantidade: number, custo: number | null) => (custo == null ? null : totalDaConta(Math.abs(quantidade), custo));

/* ── Endereços e arquivos ── */

export interface ParamsEstoqueRel {
  visao?: string | null; classe?: string | null; tipo?: string | null; origem?: string | null; pagina?: string | null;
  mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null;
}

function href(base: string, api: string, p: ParamsEstoqueRel, formato?: FormatoTabela) {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["visao", "classe", "tipo", "origem", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (!formato && p.pagina) q.set("pagina", p.pagina);
  const s = q.toString();
  return `${formato ? api : base}${s ? `?${s}` : ""}`;
}
export const hrefGiro = (p: ParamsEstoqueRel = {}, formato?: FormatoTabela) => href(URL_GIRO, API_GIRO, p, formato);
export const hrefMovimentacoes = (p: ParamsEstoqueRel = {}, formato?: FormatoTabela) => href(URL_MOVIMENTACOES, API_MOVIMENTACOES, p, formato);

/** "giro-de-estoque-2026", "curva-abc-2026", "movimentacoes-de-estoque-2026-03" */
export const BASE_ARQUIVO_GIRO: Record<VisaoGiro, string> = { giro: "giro-de-estoque", abc: "curva-abc" };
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
export const nomeProduto = (l: { nome: string; codigo: string | number | null }) => (l.codigo != null ? `${l.codigo} · ${l.nome}` : l.nome);

/* ── O Exportar ── */

export function tabelaGiro(r: ReturnType<typeof giroEAbc>, o: { rotuloPeriodo: string; classe: ClasseAbc | null; arquivo: string; visao: VisaoGiro }): RelatorioTabela {
  const linhas = o.classe ? r.linhas.filter((l) => l.classe === o.classe) : r.linhas;
  const soma = (k: "valorConsumo" | "valorEstoque") => linhas.reduce((t, l) => t + cent(l[k]), 0) / 100;
  type Coluna = ColunaTabela & { de: (l: LinhaGiro) => string | number | null; total?: string | number | null };
  const nome: Coluna = { titulo: "Produto", largura: 34, de: nomeProduto, total: `Total (${linhas.length} ${linhas.length === 1 ? "produto" : "produtos"})` };
  const un: Coluna = { titulo: "Un.", largura: 6, de: (l) => l.unidade };
  const classe: Coluna = { titulo: "Classe", largura: 9, de: (l) => (l.classe === "sem" ? "Sem saída" : l.classe) };
  const consumo: Coluna = { titulo: "Consumo", tipo: "numero", de: (l) => l.consumo };
  const custo: Coluna = { titulo: "Custo médio", tipo: "valor", de: (l) => l.custoMedio };
  const consumido: Coluna = { titulo: "Valor consumido", tipo: "valor", de: (l) => l.valorConsumo, total: soma("valorConsumo") };
  const emEstoque: Coluna = { titulo: "Valor em estoque", tipo: "valor", de: (l) => l.valorEstoque, total: soma("valorEstoque") };
  const colunas: Coluna[] = o.visao === "abc"
    ? [
      nome, un, classe, consumo, custo, consumido,
      { titulo: "% do consumo", tipo: "percentual", de: (l) => (l.classe === "sem" ? null : l.percentual) },
      { titulo: "% acumulado", tipo: "percentual", de: (l) => (l.classe === "sem" ? null : l.acumulado) }, emEstoque,
    ]
    : [
      nome, un, classe, { titulo: "Saldo inicial", tipo: "numero", de: (l) => l.saldoInicial }, { titulo: "Entradas", tipo: "numero", de: (l) => l.entradas }, consumo,
      { titulo: "Ajustes", tipo: "numero", de: (l) => l.ajustes },
      { titulo: "Saldo final", tipo: "numero", de: (l) => l.saldoFinal }, { titulo: "Estoque médio", tipo: "numero", de: (l) => l.estoqueMedio },
      { titulo: "Giro", tipo: "numero", de: (l) => l.giro, total: o.classe ? null : r.total.giro }, { titulo: "Cobertura (dias)", tipo: "numero", de: (l) => l.cobertura },
      custo, consumido, emEstoque,
    ];
  return {
    titulo: TITULO_VISAO_GIRO[o.visao],
    filtros: [`Período: ${o.rotuloPeriodo}`, ...(o.classe ? [ROTULO_CLASSE[o.classe]] : [])],
    secoes: [
      {
        titulo: "Produtos",
        colunas: colunas.map(({ titulo, tipo, largura }) => ({ titulo, ...(tipo && { tipo }), ...(largura && { largura }) })),
        linhas: [
          ...linhas.map((l) => ({ celulas: colunas.map((c) => c.de(l)) })),
          ...(linhas.length ? [{ celulas: colunas.map((c) => c.total ?? null), estilo: "total" as const }] : []),
        ],
        vazio: "Nenhum produto com saldo ou movimento no período.",
      },
      ...(o.visao === "abc" ? [{
        titulo: "Resumo da curva ABC",
        colunas: [{ titulo: "Classe", largura: 16 }, { titulo: "Produtos", tipo: "numero" as const }, { titulo: "Valor consumido", tipo: "valor" as const }, { titulo: "Valor em estoque", tipo: "valor" as const }],
        linhas: CLASSES_ABC.map((k) => ({ celulas: [ROTULO_CLASSE[k], r.classes[k].produtos, r.classes[k].valorConsumo, r.classes[k].valorEstoque] })),
      }] : []),
    ],
    arquivo: o.arquivo,
  };
}

export function tabelaMovimentacoes(
  linhas: readonly LinhaMovimentacao[], resumo: ReturnType<typeof resumoMovimentacoes>,
  o: { rotuloPeriodo: string; tipo: TipoExtrato | null; origem: OrigemExtrato | null; comCusto: boolean; arquivo: string },
): RelatorioTabela {
  return {
    titulo: TITULO_MOVIMENTACOES,
    filtros: [`Período: ${o.rotuloPeriodo}`, ...(o.tipo ? [`Tipo: ${LABEL_TIPO_EXTRATO[o.tipo]}`] : []), ...(o.origem ? [`Origem: ${LABEL_ORIGEM_EXTRATO[o.origem]}`] : [])],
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
            l.produto, dataHoraBr(l.data), LABEL_TIPO_EXTRATO[l.tipo], origemDaLinha(l), l.quantidade, l.unidade, l.saldoApos,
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
