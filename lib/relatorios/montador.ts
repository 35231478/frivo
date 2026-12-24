/**
 * O MONTADOR DE RELATÓRIOS: de uma lista de registros (as vendas, os itens, os lançamentos…) e de uma receita (as linhas
 * que agrupam, as colunas, o total e o gráfico) sai a tabela da tela, a do Exportar e a do Agendador. Um motor só para os
 * relatórios prontos (lib/relatorios/modelos.ts) e para o relatório personalizado que a empresa monta.
 *
 * Regras PURAS. Dinheiro é somado em centavos e quantidade em milésimos: o total é sempre a soma exata das linhas. Média
 * e percentual são contas sobre somas (valor ÷ quantidade), nunca média de médias.
 */
import { formatosDaUrl, formatosParaUrl, limparFormatos, type FormatoColuna } from "@/lib/relatorios/formato";
import type { ColunaTabela, LinhaTabela, RelatorioTabela, SecaoTabela } from "@/lib/relatorios/tabela";

/** Um campo de texto ou de data: agrupa, filtra ou aparece como coluna do registro */
export interface CampoGrupo {
  id: string; titulo: string; papel: "grupo"; tipo: "texto" | "data" | "mes";
  /** O nome de quem não tem valor ("Sem vendedor") */
  vazio?: string;
  /** O mês de uma data: o campo de onde ele sai */
  de?: string;
  /** Ganha pílula de filtro na tela */
  filtro?: boolean;
  largura?: number;
}
/** Como a medida se calcula sobre os registros de uma linha */
export type Conta =
  | { soma: string }
  /** Quantos valores diferentes: de um campo ou, sem campo com esse nome, do id que o registro guarda (o lançamento) */
  | { distintos: string }
  /** soma(a) ÷ soma(b); com a base zerada, vazio */
  | { razao: [string, string] }
  /** soma(a) em % da soma(b) */
  | { percentual: [string, string] }
  /** soma(a) da linha em % do total do relatório */
  | { parte: string }
  /** Só na linha do registro (o saldo depois do lançamento): no grupo e no total não se soma */
  | { doRegistro: string };
export interface CampoMedida { id: string; titulo: string; papel: "medida"; tipo: "valor" | "numero" | "percentual"; conta: Conta; ajuda?: string;
  /** A medida que vai junto no gráfico (receitas com despesas) */
  par?: string }
export type Campo = CampoGrupo | CampoMedida;

export interface Registro {
  chave: string;
  href?: string | null;
  /** O valor de cada campo do registro: texto, data (AAAA-MM-DD) ou número (reais) */
  v: Record<string, string | number | null | undefined>;
  /** O id por trás de um texto: dois clientes com o mesmo nome continuam sendo dois */
  ids?: Record<string, string | null | undefined>;
}

export type Direcao = "asc" | "desc";
export interface Receita {
  /** Os campos que agrupam, do nível de fora para o de dentro. Vazio: uma linha por registro */
  linhas: string[];
  /** As colunas, na ordem: medidas e, na lista de registros, também os textos e as datas */
  colunas: string[];
  /** Os valores deste campo viram colunas (os meses), com a primeira medida em cada uma */
  colunaPor: string | null;
  /** Com agrupamento: os registros aparecem dentro do último nível */
  detalhe: boolean;
  totais: boolean;
  grafico: "barras" | "linhas" | null;
  ordem: { campo: string; dir: Direcao } | null;
  /** O "Formatar" de cada coluna de valor (lib/relatorios/formato); sem nada, o do tipo */
  formato?: Record<string, FormatoColuna>;
}

export const MAX_NIVEIS = 3;
export const MAX_COLUNAS = 16;
/** Até quantas colunas de valor o `colunaPor` abre; o resto soma em "Outros" */
export const MAX_COLUNAS_POR = 24;
/** Até quantas barras o gráfico mostra */
export const MAX_PONTOS = 31;

export interface ColunaMontada { id: string; titulo: string; tipo: "texto" | "data" | "mes" | "valor" | "numero" | "percentual"; ajuda?: string; largura?: number; formato?: FormatoColuna }
export interface LinhaMontada {
  chave: string; rotulo: string; nivel: number; href?: string | null;
  celulas: (string | number | null)[];
  filhas?: LinhaMontada[];
}
export interface PontoGrafico { rotulo: string; valores: number[] }
export interface QuadroMontado {
  /** O título da primeira coluna ("Vendedor › Cliente") */
  titulos: string[];
  colunas: ColunaMontada[];
  linhas: LinhaMontada[];
  total: (string | number | null)[] | null;
  registros: number;
  grafico: { tipo: "barras" | "linhas"; series: { id: string; titulo: string }[]; pontos: PontoGrafico[]; cortado: number } | null;
}

/* ───────── Valores ───────── */

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mesCurto = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1] ?? "?"}/${m.slice(0, 4)}`;
export const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const ehGrupo = (c: Campo | undefined): c is CampoGrupo => c?.papel === "grupo";
export const ehMedida = (c: Campo | undefined): c is CampoMedida => c?.papel === "medida";

/** O valor bruto de um campo de grupo: a data, o mês da data ou o texto */
function bruto(r: Registro, c: CampoGrupo): string | null {
  const v = r.v[c.de ?? c.id];
  if (v === null || v === undefined || v === "") return null;
  return c.tipo === "mes" ? String(v).slice(0, 7) : String(v);
}
/** A chave que agrupa e filtra: o id, ou o próprio valor; sem valor, "" */
export function chaveDoGrupo(r: Registro, c: CampoGrupo): string {
  const id = r.ids?.[c.id];
  return id ? id : bruto(r, c) ?? "";
}
const vazioDe = (c: CampoGrupo) => c.vazio ?? (c.tipo === "texto" ? "Não informado" : "Sem data");
export function rotuloDoValor(v: string | null, c: CampoGrupo): string {
  if (v === null || v === "") return vazioDe(c);
  return c.tipo === "data" ? dataCurta(v) : c.tipo === "mes" ? mesCurto(v) : v;
}

/**
 * As escalas da soma: os números entram inteiros (milionésimos), a sobra do ponto flutuante não aparece no total,
 * que sai com três casas: 0,333333 do serviço em cada uma das três parcelas soma 1.
 */
const ESCALA = 1_000_000;
const inteiro = (v: unknown) => Math.round(Number(v ?? 0) * ESCALA);

/** O acumulado de um conjunto de registros: as somas e os distintos que as medidas pedem */
class Acumulado {
  somas = new Map<string, number>();
  distintos = new Map<string, Set<string>>();
  somar(r: Registro, precisa: Necessario) {
    for (const k of precisa.somas) this.somas.set(k, (this.somas.get(k) ?? 0) + (k === "" ? ESCALA : inteiro(r.v[k])));
    for (const [id, c] of precisa.distintos) {
      const s = this.distintos.get(id) ?? new Set<string>();
      const k = c ? chaveDoGrupo(r, c) : r.ids?.[id];
      if (k) s.add(k);
      this.distintos.set(id, s);
    }
  }
  soma(k: string) { return Math.round((this.somas.get(k) ?? 0) / 1000) / 1000; }
}
interface Necessario { somas: Set<string>; distintos: Map<string, CampoGrupo | null> }
const doisDecimais = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

function necessario(medidas: readonly CampoMedida[], porId: Map<string, Campo>): Necessario {
  const n: Necessario = { somas: new Set(), distintos: new Map() };
  for (const m of medidas) {
    const c = m.conta;
    if ("soma" in c) n.somas.add(c.soma);
    else if ("doRegistro" in c) continue;
    else if ("parte" in c) n.somas.add(c.parte);
    else if ("distintos" in c) { const g = porId.get(c.distintos); n.distintos.set(c.distintos, ehGrupo(g) ? g : null); }
    else for (const k of "razao" in c ? c.razao : c.percentual) n.somas.add(k);
  }
  return n;
}
function medir(a: Acumulado, m: CampoMedida, total: Acumulado): number | null {
  const c = m.conta;
  if ("soma" in c) return a.soma(c.soma);
  if ("doRegistro" in c) return null;
  if ("distintos" in c) return a.distintos.get(c.distintos)?.size ?? 0;
  if ("parte" in c) { const t = total.soma(c.parte); return t ? (a.soma(c.parte) / t) * 100 : null; }
  const [x, y] = "razao" in c ? c.razao : c.percentual;
  const base = a.soma(y);
  if (!base) return null;
  return "razao" in c ? doisDecimais(a.soma(x) / base) : (a.soma(x) / base) * 100;
}

/* ───────── O quadro ───────── */

/** Só o que existe na fonte: campo repetido, desconhecido ou fora do lugar sai */
export function receitaValida(campos: readonly Campo[], r: Receita): Receita {
  const porId = new Map(campos.map((c) => [c.id, c]));
  const linhas = [...new Set(r.linhas)].filter((id) => ehGrupo(porId.get(id))).slice(0, MAX_NIVEIS);
  const lista = !linhas.length || r.detalhe;
  const colunas = [...new Set(r.colunas)].filter((id) => { const c = porId.get(id); return c && (ehMedida(c) || (lista && !linhas.includes(id))); }).slice(0, MAX_COLUNAS);
  const temMedida = colunas.some((id) => ehMedida(porId.get(id)));
  const colunaPor = linhas.length && temMedida && r.colunaPor && !linhas.includes(r.colunaPor) && ehGrupo(porId.get(r.colunaPor)) ? r.colunaPor : null;
  const ordem = r.ordem && (colunas.includes(r.ordem.campo) || linhas.includes(r.ordem.campo)) ? r.ordem : null;
  const formato = limparFormatos(r.formato, colunas.filter((id) => ehMedida(porId.get(id))));
  return { linhas, colunas, colunaPor, detalhe: !!linhas.length && r.detalhe && !colunaPor, totais: r.totais, grafico: temMedida ? r.grafico : null, ordem, ...(formato && { formato }) };
}

/**
 * A receita com o que mostrar: sem agrupamento, a lista precisa de um texto ou uma data na frente dos valores; sem coluna
 * nenhuma, voltam as do modelo.
 */
export function ajustarReceita(campos: readonly Campo[], r: Receita, padrao: Receita): Receita {
  const porId = new Map(campos.map((c) => [c.id, c]));
  let v = receitaValida(campos, r);
  if (!v.colunas.length) v = receitaValida(campos, { ...v, colunas: padrao.colunas });
  if (v.linhas.length || v.colunas.some((id) => ehGrupo(porId.get(id)))) return v;
  const data = campos.find((c) => ehGrupo(c) && c.tipo === "data"), texto = campos.find((c) => ehGrupo(c) && c.tipo === "texto" && (c.largura ?? 0) >= 24);
  return receitaValida(campos, { ...v, colunas: [...[data, texto].filter((c) => !!c).map((c) => c!.id), ...v.colunas] });
}

const comparar = (a: string | number | null, b: string | number | null) =>
  a === null || a === "" ? (b === null || b === "" ? 0 : 1) : b === null || b === "" ? -1
    : typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR", { numeric: true });

/** Na ordem pedida, com o vazio sempre no fim: de cima para baixo ou de baixo para cima, "Sem vendedor" não abre a lista */
const naOrdem = (dir: Direcao, a: string | number | null, b: string | number | null) =>
  a === null || a === "" || b === null || b === "" ? comparar(a, b) : (dir === "asc" ? 1 : -1) * comparar(a, b);

export function montarQuadro(campos: readonly Campo[], registros: readonly Registro[], pedida: Receita): QuadroMontado {
  const porId = new Map(campos.map((c) => [c.id, c]));
  const receita = receitaValida(campos, pedida);
  const niveis = receita.linhas.map((id) => porId.get(id) as CampoGrupo);
  const cols = receita.colunas.map((id) => porId.get(id)!);
  const medidas = cols.filter(ehMedida);
  const precisa = necessario(medidas, porId);

  /* As colunas por valor (os meses): os valores em ordem, com a primeira medida em cada um e o total no fim */
  const por = receita.colunaPor ? (porId.get(receita.colunaPor) as CampoGrupo) : null;
  let valoresPor: { chave: string; rotulo: string }[] = [], sobra = false;
  if (por) {
    const vistos = new Map<string, { rotulo: string; bruto: string | null; peso: number }>();
    const k = medidas[0].conta, campoPeso = "soma" in k ? k.soma : null;
    for (const r of registros) {
      const chave = chaveDoGrupo(r, por);
      const x = vistos.get(chave) ?? { rotulo: rotuloDoValor(bruto(r, por), por), bruto: bruto(r, por), peso: 0 };
      if (campoPeso !== null) x.peso += Math.abs(inteiro(campoPeso === "" ? 1 : r.v[campoPeso]));
      vistos.set(chave, x);
    }
    let lista = [...vistos.entries()].map(([chave, x]) => ({ chave, ...x }));
    if (lista.length > MAX_COLUNAS_POR) {
      sobra = true;
      const ficam = new Set([...lista].sort((a, b) => (por.tipo === "texto" ? b.peso - a.peso : comparar(b.bruto, a.bruto))).slice(0, MAX_COLUNAS_POR - 1).map((x) => x.chave));
      lista = lista.filter((x) => ficam.has(x.chave));
    }
    valoresPor = lista.sort((a, b) => comparar(a.bruto, b.bruto)).map(({ chave, rotulo }) => ({ chave, rotulo }));
  }
  const OUTROS = "\u0000outros";
  const chavesPor = [...valoresPor.map((v) => v.chave), ...(sobra ? [OUTROS] : [])];
  const daColuna = (r: Registro) => { const k = chaveDoGrupo(r, por!); return chavesPor.includes(k) ? k : OUTROS; };

  const total = new Acumulado();
  for (const r of registros) total.somar(r, precisa);
  const totalPor = new Map<string, Acumulado>();
  if (por) for (const r of registros) { const k = daColuna(r); const a = totalPor.get(k) ?? new Acumulado(); a.somar(r, precisa); totalPor.set(k, a); }

  const celulasDe = (rs: readonly Registro[], a: Acumulado): (number | string | null)[] => {
    if (por) {
      const partes = new Map<string, Acumulado>();
      for (const r of rs) { const k = daColuna(r); const x = partes.get(k) ?? new Acumulado(); x.somar(r, precisa); partes.set(k, x); }
      const m = medidas[0];
      return [...chavesPor.map((k) => { const x = partes.get(k); return x ? medir(x, m, totalPor.get(k)!) : "soma" in m.conta ? 0 : null; }), medir(a, m, total)];
    }
    return cols.map((c) => (ehMedida(c) ? medir(a, c, total) : null));
  };

  const linhaDoRegistro = (r: Registro, nivel: number): LinhaMontada => {
    const a = new Acumulado(); a.somar(r, precisa);
    const textos = cols.map((c) => (ehMedida(c) ? ("doRegistro" in c.conta ? (r.v[c.conta.doRegistro] as number | null | undefined) ?? null : medir(a, c, total)) : (() => { const v = bruto(r, c); return v === null ? c.vazio ?? null : v; })()));
    return { chave: r.chave, rotulo: "", nivel, href: r.href, celulas: textos };
  };
  const ordenarRegistros = (rs: LinhaMontada[]) => {
    const o = receita.ordem, i = o ? receita.colunas.indexOf(o.campo) : -1;
    if (i < 0) return rs;
    return [...rs].sort((x, y) => naOrdem(o!.dir, x.celulas[i], y.celulas[i]));
  };

  const agrupar = (rs: readonly Registro[], nivel: number, prefixo: string): LinhaMontada[] => {
    const campo = niveis[nivel];
    if (!campo) return ordenarRegistros(rs.map((r) => linhaDoRegistro(r, nivel)));
    const grupos = new Map<string, { b: string | null; rs: Registro[] }>();
    for (const r of rs) {
      const k = chaveDoGrupo(r, campo), g = grupos.get(k);
      if (g) g.rs.push(r); else grupos.set(k, { b: bruto(r, campo), rs: [r] });
    }
    const linhas = [...grupos.entries()].map(([k, g]) => {
      const a = new Acumulado(); for (const r of g.rs) a.somar(r, precisa);
      const chave = `${prefixo}${k}`, ultimo = nivel === niveis.length - 1;
      return { b: g.b, l: {
        chave, rotulo: rotuloDoValor(g.b, campo), nivel, celulas: celulasDe(g.rs, a),
        ...((!ultimo || receita.detalhe) && { filhas: agrupar(g.rs, nivel + 1, `${chave}\u0001`) }),
      } as LinhaMontada };
    });
    const o = receita.ordem, iCol = o && !por ? receita.colunas.indexOf(o.campo) : -1;
    const natural = (x: (typeof linhas)[number], y: (typeof linhas)[number]) => comparar(x.b, y.b) || x.l.chave.localeCompare(y.l.chave);
    // Pela coluna (a de valor); pela própria linha; ou a data em ordem e o texto de A a Z, com o "Sem…" no fim
    return linhas.sort((x, y) => {
      if (o && iCol >= 0 && ehMedida(cols[iCol])) return naOrdem(o.dir, x.l.celulas[iCol], y.l.celulas[iCol]) || natural(x, y);
      if (o && o.campo === campo.id) return naOrdem(o.dir, x.b, y.b);
      return natural(x, y);
    }).map((x) => x.l);
  };
  const linhas = agrupar(registros, 0, "");

  const doFormato = (id: string) => receita.formato?.[id] && { formato: receita.formato[id] };
  const daPor = medidas[0] && { tipo: medidas[0].tipo, ...doFormato(medidas[0].id) };
  const colunas: ColunaMontada[] = por
    ? [...valoresPor.map((v) => ({ id: `por:${v.chave}`, titulo: v.rotulo, ...daPor })), ...(sobra ? [{ id: "por:outros", titulo: "Outros", ...daPor }] : []),
      { id: "total", titulo: "Total", ...daPor }]
    : cols.map((c) => (ehMedida(c) ? { id: c.id, titulo: c.titulo, tipo: c.tipo, ...(c.ajuda && { ajuda: c.ajuda }), ...doFormato(c.id) } : { id: c.id, titulo: c.titulo, tipo: c.tipo, largura: c.largura }));
  const totalCelulas = !receita.totais || !registros.length || !medidas.length ? null
    : por ? [...chavesPor.map((k) => (totalPor.get(k) ? medir(totalPor.get(k)!, medidas[0], totalPor.get(k)!) : 0)), medir(total, medidas[0], total)]
      : cols.map((c) => (ehMedida(c) ? medir(total, c, total) : null));

  return {
    titulos: niveis.map((n) => n.titulo), colunas, linhas, total: totalCelulas, registros: registros.length,
    grafico: montarGrafico(receita, niveis, medidas, linhas, por ? totalCelulas : null, colunas),
  };
}

function montarGrafico(r: Receita, niveis: CampoGrupo[], medidas: CampoMedida[], linhas: LinhaMontada[], totalPor: (string | number | null)[] | null, colunas: ColunaMontada[]): QuadroMontado["grafico"] {
  if (!r.grafico || !linhas.length) return null;
  const num = (v: string | number | null) => (typeof v === "number" ? v : 0);
  if (r.colunaPor && totalPor) {
    // As colunas (os meses) são os pontos
    return { tipo: r.grafico, series: [{ id: medidas[0].id, titulo: medidas[0].titulo }], pontos: colunas.slice(0, -1).map((c, i) => ({ rotulo: c.titulo, valores: [num(totalPor[i])] })), cortado: 0 };
  }
  if (!niveis.length) return null;
  // O gráfico mostra uma medida, a primeira em dinheiro (sem nenhuma, a primeira que se soma), e o par dela: um eixo só
  const somam = medidas.filter((m) => !("parte" in m.conta) && !("doRegistro" in m.conta));
  const primeira = somam.find((m) => m.tipo === "valor") ?? somam[0];
  if (!primeira) return null;
  const series = [primeira, ...medidas.filter((m) => m.id === primeira.par)];
  const idx = series.map((m) => colunas.findIndex((c) => c.id === m.id));
  const pontos = linhas.slice(0, MAX_PONTOS).map((l) => ({ rotulo: l.rotulo, valores: idx.map((i) => num(l.celulas[i])) }));
  return { tipo: r.grafico, series: series.map((m) => ({ id: m.id, titulo: m.titulo })), pontos, cortado: Math.max(0, linhas.length - MAX_PONTOS) };
}

/* ───────── Filtros ───────── */

export interface OpcaoFiltro { valor: string; rotulo: string }
export interface FiltroMontado { id: string; titulo: string; opcoes: OpcaoFiltro[]; marcados: string[] | null }
/** O valor "sem" da pílula: os registros sem o campo */
export const SEM = "sem";

/**
 * O que está marcado numa pílula. O valor marcado que não aparece no período continua valendo (o cliente sem venda no
 * mês mostra zero, não a empresa inteira) e entra na lista com o nome dele, ou "Fora do período". Tudo marcado é o
 * mesmo que nada marcado.
 */
export function marcarOpcoes(opcoes: readonly OpcaoFiltro[], pedidos: readonly string[] | null | undefined, nome: (v: string) => string | undefined = () => undefined): { opcoes: OpcaoFiltro[]; marcados: string[] | null } {
  const quer = [...new Set(pedidos ?? [])];
  const faltam = quer.filter((v) => !opcoes.some((o) => o.valor === v)).map((valor) => ({ valor, rotulo: nome(valor) ?? "Fora do período" }));
  const todas = [...opcoes, ...faltam];
  return { opcoes: todas, marcados: quer.length && (faltam.length || quer.length < opcoes.length) ? quer : null };
}

/**
 * As pílulas (cada campo com `filtro` e mais de um valor nos registros) e os registros que passam por todas. As opções
 * vêm de antes dos filtros: marcar um cliente não some com os outros da lista.
 */
export function filtrar(campos: readonly Campo[], registros: readonly Registro[], marcados: Readonly<Record<string, string[] | null>>): { registros: Registro[]; filtros: FiltroMontado[] } {
  const filtros: FiltroMontado[] = [], ativos: { campo: CampoGrupo; valores: Set<string> }[] = [];
  for (const c of campos) {
    if (!ehGrupo(c) || !c.filtro) continue;
    const opcoes = new Map<string, OpcaoFiltro & { b: string | null }>();
    for (const r of registros) { const k = chaveDoGrupo(r, c) || SEM; if (!opcoes.has(k)) { const b = bruto(r, c); opcoes.set(k, { valor: k, rotulo: rotuloDoValor(b, c), b }); } }
    const lista = [...opcoes.values()].sort((a, b) => comparar(a.b, b.b)).map(({ valor, rotulo }) => ({ valor, rotulo }));
    const { opcoes: todas, marcados: ativo } = marcarOpcoes(lista, marcados[c.id]);
    if (ativo) ativos.push({ campo: c, valores: new Set(ativo) });
    if (todas.length > 1 || ativo) filtros.push({ id: c.id, titulo: c.titulo, opcoes: todas, marcados: ativo });
  }
  return { filtros, registros: ativos.length ? registros.filter((r) => ativos.every((f) => f.valores.has(chaveDoGrupo(r, f.campo) || SEM))) : [...registros] };
}
/** "Cliente: Ana, Bruno" (até 3 nomes; depois, quantos) */
export const filtrosEmTexto = (filtros: readonly FiltroMontado[]): string[] => filtros.filter((f) => f.marcados).map((f) => {
  const nomes = f.opcoes.filter((o) => f.marcados!.includes(o.valor)).map((o) => o.rotulo);
  return `${f.titulo}: ${nomes.length <= 3 ? nomes.join(", ") : `${nomes.length} de ${f.opcoes.length}`}`;
});

/* ───────── A URL ───────── */

/** O endereço guarda o que muda da receita do modelo; o que é igual a ela fica de fora */
export const PREFIXO_FILTRO = "f_";
const lista = (v: string | null | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
type Sp = Readonly<Record<string, string | undefined>>;
const decodificar = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export function receitaDaUrl(sp: Sp, padrao: Receita): Receita {
  const [campo, dir] = (sp.ordem ?? "").split(":"), formato = formatosDaUrl(sp.fmt);
  return {
    linhas: sp.linhas !== undefined ? lista(sp.linhas) : padrao.linhas,
    colunas: sp.colunas !== undefined ? lista(sp.colunas) : padrao.colunas,
    colunaPor: sp.coluna !== undefined ? sp.coluna || null : padrao.colunaPor,
    detalhe: sp.detalhe !== undefined ? sp.detalhe === "1" : padrao.detalhe,
    totais: sp.totais !== undefined ? sp.totais === "1" : padrao.totais,
    grafico: sp.grafico !== undefined ? (sp.grafico === "barras" || sp.grafico === "linhas" ? sp.grafico : null) : padrao.grafico,
    ordem: campo ? { campo, dir: dir === "desc" ? "desc" : "asc" } : padrao.ordem,
    ...(formato && { formato }),
  };
}
export function receitaParaUrl(r: Receita, padrao: Receita): Record<string, string | null> {
  const mudou = (a: string[], b: string[]) => a.join(",") !== b.join(",");
  return {
    linhas: mudou(r.linhas, padrao.linhas) ? r.linhas.join(",") : null,
    colunas: mudou(r.colunas, padrao.colunas) ? r.colunas.join(",") : null,
    coluna: r.colunaPor !== padrao.colunaPor ? r.colunaPor ?? "" : null,
    detalhe: r.detalhe !== padrao.detalhe ? (r.detalhe ? "1" : "0") : null,
    totais: r.totais !== padrao.totais ? (r.totais ? "1" : "0") : null,
    grafico: r.grafico !== padrao.grafico ? r.grafico ?? "nao" : null,
    ordem: r.ordem && (r.ordem.campo !== padrao.ordem?.campo || r.ordem.dir !== padrao.ordem?.dir) ? `${r.ordem.campo}:${r.ordem.dir}` : null,
    fmt: formatosParaUrl(r.formato) || null,
  };
}
/** Os valores marcados de cada pílula: `f_cliente=<valor>,<valor>` (cada valor codificado: o nome pode ter vírgula) */
export const marcadosDaUrl = (sp: Sp): Record<string, string[]> =>
  Object.fromEntries(Object.entries(sp).filter(([k, v]) => k.startsWith(PREFIXO_FILTRO) && v).map(([k, v]) => [k.slice(PREFIXO_FILTRO.length), lista(v).map(decodificar)]));
export const marcadosParaUrl = (valores: readonly string[] | null) => (valores?.length ? valores.map(encodeURIComponent).join(",") : null);

/** Os filtros marcados como parâmetros da URL (null tira) */
export const filtrosParaUrl = (filtros: readonly FiltroMontado[]): Record<string, string | null> =>
  Object.fromEntries(filtros.map((f) => [PREFIXO_FILTRO + f.id, marcadosParaUrl(f.marcados)]));

/** Os parâmetros da receita no endereço: campos do relatório, não filtros */
export const PARAMS_RECEITA = ["linhas", "colunas", "coluna", "detalhe", "totais", "grafico", "ordem", "fmt"] as const;

/* ───────── O Exportar ───────── */

/** A árvore em linhas, na ordem da tela */
export function achatar(linhas: readonly LinhaMontada[]): LinhaMontada[] {
  const out: LinhaMontada[] = [];
  const andar = (ls: readonly LinhaMontada[]) => { for (const l of ls) { out.push(l); if (l.filhas) andar(l.filhas); } };
  andar(linhas);
  return out;
}

export function tabelaDoQuadro(q: QuadroMontado, o: { titulo: string; filtros: string[]; arquivo: string; vazio?: string }): RelatorioTabela {
  const tipo = (t: ColunaMontada["tipo"]): ColunaTabela["tipo"] => (t === "texto" || t === "data" || t === "mes" ? "texto" : t);
  // Pelo tipo da coluna: a nota "2026-12" é texto, não dezembro
  const cel = (v: string | number | null, c: ColunaMontada) => (typeof v !== "string" ? v : c.tipo === "data" ? dataCurta(v) : c.tipo === "mes" ? mesCurto(v) : v);
  const agrupado = q.titulos.length > 0;
  const colunas: ColunaTabela[] = [
    ...(agrupado ? [{ titulo: q.titulos.join(" › "), largura: 34 }] : []),
    ...q.colunas.map((c, i) => ({ titulo: c.titulo, tipo: tipo(c.tipo), ...(c.formato && { formato: c.formato }), ...((c.largura || c.tipo === "data" || (!agrupado && i === 0)) && { largura: c.largura ?? (c.tipo === "data" ? 11 : 26) }) })),
  ];
  const linhas: LinhaTabela[] = achatar(q.linhas).map((l) => {
    const celulas = l.celulas.map((v, i) => cel(v, q.colunas[i]));
    return { celulas: agrupado ? [l.rotulo || null, ...celulas] : celulas, nivel: l.nivel, ...(l.nivel === 0 && l.filhas && { estilo: "secao" as const }) };
  });
  if (q.total) {
    const celulas = q.total.map((v, i) => cel(v, q.colunas[i]));
    if (agrupado) celulas.unshift("Total"); else if (celulas[0] === null) celulas[0] = `Total (${q.registros})`;
    linhas.push({ celulas, estilo: "total" });
  }
  const secao: SecaoTabela = { titulo: o.titulo, colunas, linhas, vazio: o.vazio ?? "Nenhum registro no período.", ...(!agrupado && { larguraPrimeiraPdf: 70 }) };
  return { titulo: o.titulo, filtros: o.filtros, secoes: [secao], arquivo: o.arquivo };
}
