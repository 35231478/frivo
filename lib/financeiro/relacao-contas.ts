/**
 * RELAÇÃO DE CONTAS A RECEBER/PAGAR (docs/financeiro/relatorios.md; prints r01 a r06 do Conta Azul, 13/12): UM relatório
 * só para as duas listas, em tabela dinâmica com níveis que abrem e fecham:
 *   Data (de vencimento, de competência ou da baixa, conforme o "Filtrar período por") › Descrição da parcela ›
 *   Nome do cliente ou fornecedor
 * e as colunas Valor em aberto, Valor a vencer, Valor vencendo hoje, Valor vencido, Valor baixado (líquido) e Valor da
 * perda. O pagar entra NEGATIVO e o receber POSITIVO (como no CA); no fim, o Total geral.
 *
 * Aqui só as regras puras (sem Prisma): a parcela vira valores, as parcelas viram a árvore. A busca no banco fica em
 * relacao-contas-server.ts; a tela, em components/financeiro/relacao-contas-view.tsx.
 */

import { compararSemAcento } from "@/lib/ordem-texto";
import { parteFiltrada, temFiltroDeClassificacao } from "@/lib/financeiro/rateio-parte";
import { temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ORIGENS_EXTRATO, ROTULO_ORIGEM_EXTRATO } from "@/lib/financeiro/extrato";

export const URL_RELACAO_CONTAS = "/financeiro/relatorios/relacao-contas";
export const TITULO_RELACAO_CONTAS = "Relação de contas a receber/pagar";

/** "Filtrar período por" do CA */
export const FILTROS_PERIODO = ["vencimento", "competencia", "baixa"] as const;
export type FiltroPeriodo = (typeof FILTROS_PERIODO)[number];
export const ROTULO_FILTRO_PERIODO: Record<FiltroPeriodo, string> = {
  vencimento: "Vencimento (caixa)", competencia: "Competência", baixa: "Baixa (pago/recebido)",
};
/** O título do primeiro nível muda com o filtro do período */
export const TITULO_NIVEL_DATA: Record<FiltroPeriodo, string> = {
  vencimento: "Data de vencimento", competencia: "Data de competência", baixa: "Data da baixa",
};
export const filtroPeriodoDaUrl = (v: string | undefined | null): FiltroPeriodo =>
  (FILTROS_PERIODO as readonly string[]).includes(v ?? "") ? (v as FiltroPeriodo) : "vencimento";

/** O chip "A pagar ou a receber": Contas a pagar e Contas a receber, as duas marcadas por padrão */
export const LADOS = ["pagar", "receber"] as const;
export type Lado = (typeof LADOS)[number];
export const ROTULO_LADO: Record<Lado, string> = { pagar: "Contas a pagar", receber: "Contas a receber" };
/** `lados=pagar` ou `lados=receber`; sem o parâmetro (ou com lixo), os dois */
export function ladosDaUrl(v: string | undefined | null): Lado[] {
  const lados = LADOS.filter((l) => (v ?? "").split(",").includes(l));
  return lados.length ? lados : [...LADOS];
}

export const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
/** O mês da URL (AAAA-MM) ou o mês de `hoje` */
export const mesDaUrl = (v: string | undefined | null, hoje: string) => (RE_MES.test(v ?? "") ? (v as string) : hoje.slice(0, 7));
export function mesMais(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
/** "Dezembro de 2026" */
export const rotuloMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
/** O primeiro e o último dia do mês (AAAA-MM-DD) */
export function diasDoMes(mes: string): { de: string; ate: string } {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, "0")}` };
}

/* ───────── Os chips Origem do lançamento, Categoria e Centro de custo ───────── */

/**
 * Os chips do CA depois do "A pagar ou a receber" (print r01), na ordem dele. Cada um guarda os valores marcados (null =
 * Todos, sem o parâmetro na URL): `origens=MANUAL,NF`, `categorias=<id>,sem`, `centros=<id>`.
 */
export const CHIPS = ["origens", "categorias", "centros"] as const;
export type ChaveChip = (typeof CHIPS)[number];
export const TITULO_CHIP: Record<ChaveChip, string> = { origens: "Origem do lançamento", categorias: "Categoria", centros: "Centro de custo" };
/** O valor da parcela sem categoria ou sem centro de custo */
export const SEM_VALOR = "sem";
const ROTULO_SEM: Record<ChaveChip, string> = { origens: "", categorias: "(Sem categoria)", centros: "(Sem centro de custo)" };
export type FiltrosChips = { [K in ChaveChip]?: string[] | null };
/** Uma opção da lista do chip */
export interface OpcaoChip { valor: string; rotulo: string }
export type OpcoesChips = Record<ChaveChip, OpcaoChip[]>;

/** `a,b` → ["a", "b"]; sem o parâmetro (ou vazio), null (Todos) */
export function listaDaUrl(v: string | undefined | null): string[] | null {
  const lista = [...new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  return lista.length ? lista : null;
}
/** Os chips da URL */
export const chipsDaUrl = (sp: { [k: string]: string | undefined | null }): FiltrosChips =>
  Object.fromEntries(CHIPS.map((c) => [c, listaDaUrl(sp[c])])) as FiltrosChips;

/* ───────── A engrenagem de cada nível: ordenar e filtrar valores ───────── */

/** Os três níveis da tabela: Data › Descrição da parcela › Nome do cliente ou fornecedor */
export const NIVEIS = [0, 1, 2] as const;
/** A ordem de um nível: de A a Z (a data, do mais antigo ao mais novo) ou de Z a A */
export type Ordem = "az" | "za";
export interface NiveisRelacao {
  /** A ordem de cada nível (sem ela, de A a Z) */
  ordem?: Ordem[];
  /** Os valores de cada nível que a engrenagem tirou (desmarcados), como o filtro de uma tabela dinâmica */
  ocultos?: string[][];
}
/** Na URL: `ordem1=za` e `ocultar1=<valor>` (um por valor) */
const pOrdem = (i: number) => `ordem${i}`;
const pOcultar = (i: number) => `ocultar${i}`;
const comoLista = (v: string | string[] | undefined | null) => (Array.isArray(v) ? v : v ? [v] : []);
/** A engrenagem da URL (a página recebe um valor ou uma lista por parâmetro) */
export function niveisDaUrl(sp: { [k: string]: string | string[] | undefined | null }): NiveisRelacao {
  return {
    ordem: NIVEIS.map((i) => (comoLista(sp[pOrdem(i)])[0] === "za" ? "za" : "az")),
    ocultos: NIVEIS.map((i) => [...new Set(comoLista(sp[pOcultar(i)]).filter(Boolean))]),
  };
}
function porNaUrl(q: URLSearchParams, p: NiveisRelacao) {
  for (const i of NIVEIS) {
    if (p.ordem?.[i] === "za") q.set(pOrdem(i), "za");
    for (const v of p.ocultos?.[i] ?? []) q.append(pOcultar(i), v);
  }
}

export interface ParamsRelacao extends FiltrosChips, NiveisRelacao {
  mes: string; filtro: FiltroPeriodo; lados: Lado[];
  /** Só no Agendador: um período que não é um mês inteiro (a tela é sempre de um mês) */
  dias?: { de: string; ate: string };
}
/** O endereço da tela (os padrões ficam fora: mês de hoje, vencimento, os dois lados, os chips em Todos) */
export function hrefRelacaoContas(p: Partial<ParamsRelacao> = {}, hoje?: string): string {
  const q = new URLSearchParams();
  if (p.filtro && p.filtro !== "vencimento") q.set("filtro", p.filtro);
  if (p.mes && p.mes !== hoje?.slice(0, 7)) q.set("mes", p.mes);
  if (p.lados && p.lados.length === 1) q.set("lados", p.lados[0]);
  for (const c of CHIPS) if (p[c]?.length) q.set(c, p[c]!.join(","));
  porNaUrl(q, p);
  const s = q.toString();
  return `${URL_RELACAO_CONTAS}${s ? `?${s}` : ""}`;
}

/**
 * Relatórios ▾ › "Relação de contas a receber/pagar" do Contas a receber (`lado: "receber"`), do Contas a pagar
 * (`lado: "pagar"`) e da Visão de competência (`filtro: "competencia"`, os dois lados): abre esta tela no mês em que
 * começa o período da tela de origem (o relatório é mensal, como o do CA). Sem período (todo o período), o mês de hoje.
 * O mês vai sempre no endereço, para a tela abrir no mesmo mês da lista mesmo que o dia vire.
 */
export function hrefRelacaoDaTela(o: {
  lado?: Lado; filtro?: FiltroPeriodo;
  periodo?: { mes?: string | null; de?: string | null; dias?: { de?: string | null } | null } | null;
}): string {
  const p = o.periodo;
  const mes = [p?.mes, p?.dias?.de?.slice(0, 7), p?.de?.slice(0, 7)].find((m) => RE_MES.test(m ?? ""));
  return hrefRelacaoContas({ filtro: o.filtro, ...(mes && { mes }), ...(o.lado && { lados: [o.lado] }) });
}

/** Exportar ▾ (print r03 do CA): Imprimir (PDF), CSV e XLS. A geração fica em relacao-contas-exportar.ts (servidor) */
export const FORMATOS_EXPORTAR = ["pdf", "csv", "xlsx"] as const;
export type FormatoExportar = (typeof FORMATOS_EXPORTAR)[number];
export const URL_EXPORTAR_RELACAO = "/api/financeiro/relatorios/relacao-contas";
/** O endereço do arquivo, com os filtros da tela */
export function hrefExportarRelacao(formato: FormatoExportar, p: ParamsRelacao): string {
  const q = new URLSearchParams({ formato, mes: p.mes, filtro: p.filtro, lados: p.lados.join(",") });
  for (const c of CHIPS) if (p[c]?.length) q.set(c, p[c]!.join(","));
  porNaUrl(q, p);
  return `${URL_EXPORTAR_RELACAO}?${q.toString()}`;
}

/* ───────── A parcela ───────── */

/**
 * Uma parcela como o relatório precisa (o servidor monta; o teste monta à mão). Valores em CENTAVOS, sem sinal (o
 * lado dá o sinal).
 */
export interface ParcelaRelacao {
  id: string;
  lado: Lado;
  /** O dia em que a parcela entra no relatório (AAAA-MM-DD): o vencimento, a competência ou a baixa */
  data: string;
  descricao: string;
  nome: string;
  /** Quem é o cliente ou o fornecedor (o id do cadastro; o fornecedor sem cadastro, pelo nome escrito; null = nenhum) */
  pessoa?: string | null;
  /** O vencimento (AAAA-MM-DD; null = sem vencimento): separa o em aberto em a vencer, vencendo hoje e vencido */
  vencimento: string | null;
  /** O que falta pagar ou receber */
  aberto: number;
  /** O que foi pago ou recebido (líquido: com juros e multa, menos o desconto) */
  baixado: number;
  /** O saldo dado como perdido (só no receber) */
  perda: number;
  /** A tarifa do banco descontada das baixas (só no receber): baixado + tarifa = valor bruto */
  tarifa?: number;
  /** A tela da conta (o nome no último nível abre a conta quando a linha é uma parcela só) */
  href: string;
  /**
   * A previsão de contrato ainda não faturada (status PREVISTO): não é cobrança, então não fica vencida nem entra no
   * maior atraso; o em aberto dela é a vencer (como nos Inadimplentes e no card Vencidos, regra C6/F5). A de fatura não
   * leva a marca: vencida, é vencida mesmo sem a nota
   */
  previsto?: boolean;
  /** A origem do lançamento (as chaves do filtro do Extrato: as do receber e as do pagar); sem ela, lançamento manual */
  origem?: string;
  /** As categorias da conta (a principal e as do rateio, por id); vazio = sem categoria */
  categorias?: string[];
  /** A categoria da conta antiga, gravada só em texto e fora do cadastro */
  categoriaTexto?: string;
  /** Os centros de custo da conta (o principal e os do rateio, por id); vazio = sem centro de custo */
  centros?: string[];
  /** A conta bancária: a da baixa, ou a da conta a receber ou a pagar */
  conta?: string | null;
  /** O rateio da conta: com o chip de categoria ou centro, a parcela entra só com a parte marcada */
  rateio?: LinhaRateio[];
  /** Só com rateio: onde cada valor começa na conta, em centavos (rateio.ts › pedacoDoRateio) */
  antes?: { aberto: number; baixado: number; perda: number };
}

/** Os valores da parcela num chip: a origem, as categorias ou os centros ("sem" quando não tem) */
export function valoresNoChip(p: ParcelaRelacao, chip: ChaveChip): string[] {
  if (chip === "origens") return [p.origem ?? "MANUAL"];
  const lista = chip === "categorias" ? p.categorias : p.centros;
  return lista?.length ? lista : [SEM_VALOR];
}

/**
 * Os chips aplicados: a parcela fica quando, em cada chip com seleção, um valor dela está marcado (a conta com rateio
 * entra com a parte das categorias e dos centros marcados, como o filtro das listas: lib/financeiro/rateio-parte).
 */
export function filtrarParcelas(parcelas: ParcelaRelacao[], f: FiltrosChips): ParcelaRelacao[] {
  const ativos = CHIPS.filter((c) => f[c]?.length).map((c) => [c, new Set(f[c])] as const);
  if (!ativos.length) return parcelas;
  const filtro = { categoria: f.categorias, centro: f.centros };
  return parcelas.filter((p) => ativos.every(([c, marcados]) => valoresNoChip(p, c).some((v) => marcados.has(v)))).flatMap((p) => {
    if (!p.rateio || !temRateio(p.rateio) || !temFiltroDeClassificacao(filtro)) return [p];
    // Em centavos, como o relatório
    const parte = (k: "aberto" | "baixado" | "perda") => Math.round(parteFiltrada(p[k] / 100, p.rateio, filtro, false, (p.antes?.[k] ?? 0) / 100) * 100);
    const nova = { ...p, aberto: parte("aberto"), baixado: parte("baixado"), perda: parte("perda") };
    return nova.aberto || nova.baixado || nova.perda || !(p.aberto || p.baixado || p.perda) ? [nova] : [];
  });
}

/**
 * A lista de cada chip: os valores que as parcelas do mês têm (como o filtro de uma tabela dinâmica), com os nomes do
 * cadastro da empresa. A origem na ordem do filtro do Extrato; categorias pelo alfabeto, centros pelo código e
 * depois pelo alfabeto, o "sem" no fim.
 */
export function opcoesDosChips(parcelas: ParcelaRelacao[], nomes: { categorias: Map<string, string>; centros: Map<string, string>; compararCentros?: (a: string, b: string) => number }): OpcoesChips {
  const presentes = (c: ChaveChip) => new Set(parcelas.flatMap((p) => valoresNoChip(p, c)));
  const origens = presentes("origens");
  const porNome = (c: "categorias" | "centros"): OpcaoChip[] => {
    const valores = presentes(c);
    const lista = [...valores].filter((v) => v !== SEM_VALOR)
      .map((v) => ({ valor: v, rotulo: nomes[c].get(v) ?? (c === "categorias" ? "(Categoria não encontrada)" : "(Centro não encontrado)") }))
      .sort((a, b) => (c === "centros" && nomes.compararCentros?.(a.valor, b.valor)) || compararSemAcento(a.rotulo, b.rotulo));
    return valores.has(SEM_VALOR) ? [...lista, { valor: SEM_VALOR, rotulo: ROTULO_SEM[c] }] : lista;
  };
  return {
    origens: ORIGENS_EXTRATO.filter((o) => origens.has(o)).map((o) => ({ valor: o, rotulo: ROTULO_ORIGEM_EXTRATO[o] })),
    categorias: porNome("categorias"),
    centros: porNome("centros"),
  };
}

/** O texto do chip: "Todos", os nomes marcados (até dois) ou "3 de 8"; nenhum dos marcados no mês, "Nenhum" */
export function rotuloDoChip(marcados: string[] | null | undefined, opcoes: OpcaoChip[]): string {
  if (!marcados?.length) return "Todos";
  const escolhidas = opcoes.filter((o) => marcados.includes(o.valor));
  if (!escolhidas.length) return "Nenhum";
  if (escolhidas.length === opcoes.length) return "Todos";
  return escolhidas.length <= 2 ? escolhidas.map((o) => o.rotulo).join(", ") : `${escolhidas.length} de ${opcoes.length}`;
}

export interface ValoresRelacao {
  emAberto: number; aVencer: number; vencendoHoje: number; vencido: number; baixado: number; perda: number;
}
export const COLUNAS_VALOR: readonly { chave: keyof ValoresRelacao; titulo: string }[] = [
  { chave: "emAberto", titulo: "Valor em aberto" },
  { chave: "aVencer", titulo: "Valor a vencer" },
  { chave: "vencendoHoje", titulo: "Valor vencendo hoje" },
  { chave: "vencido", titulo: "Valor vencido" },
  { chave: "baixado", titulo: "Valor baixado (líquido)" },
  { chave: "perda", titulo: "Valor da perda" },
];
export const zerados = (): ValoresRelacao => ({ emAberto: 0, aVencer: 0, vencendoHoje: 0, vencido: 0, baixado: 0, perda: 0 });

/**
 * Os valores da parcela, com o sinal do lado (pagar negativo). O em aberto se divide pelo vencimento em relação a
 * `hoje`: depois de hoje, a vencer; hoje, vencendo hoje; antes, vencido. Sem vencimento, fica só no em aberto (a vencer).
 */
export function valoresDaParcela(p: Pick<ParcelaRelacao, "lado" | "vencimento" | "aberto" | "baixado" | "perda" | "previsto">, hoje: string): ValoresRelacao {
  const s = p.lado === "pagar" ? -1 : 1;
  const v = zerados();
  const aberto = Math.max(0, p.aberto);
  v.emAberto = s * aberto;
  // Caçada de relatórios RL2-2: a previsão de contrato vencida não é "Vencido" (ainda não é cobrança)
  if (p.previsto || !p.vencimento || p.vencimento > hoje) v.aVencer = s * aberto;
  else if (p.vencimento === hoje) v.vencendoHoje = s * aberto;
  else v.vencido = s * aberto;
  v.baixado = s * p.baixado;
  v.perda = s * p.perda;
  // Sem "-0" (o zero do pagar aparece 0,00, não -0,00)
  for (const k of Object.keys(v) as (keyof ValoresRelacao)[]) v[k] = v[k] + 0;
  return v;
}

export function somar(a: ValoresRelacao, b: ValoresRelacao): ValoresRelacao {
  return {
    emAberto: a.emAberto + b.emAberto, aVencer: a.aVencer + b.aVencer, vencendoHoje: a.vencendoHoje + b.vencendoHoje,
    vencido: a.vencido + b.vencido, baixado: a.baixado + b.baixado, perda: a.perda + b.perda,
  };
}

/* ───────── A árvore ───────── */

export interface NoRelacao {
  /** Único na árvore (o caminho): guarda o abrir e fechar */
  chave: string;
  rotulo: string;
  valores: ValoresRelacao;
  filhos: NoRelacao[];
  /** Só no último nível, com uma parcela só: abre a conta */
  href?: string;
}

export interface Relacao {
  linhas: NoRelacao[];
  total: ValoresRelacao;
  /** Quantas parcelas entraram */
  parcelas: number;
  /** A lista de cada chip (o servidor põe: os valores do mês, antes dos chips) */
  opcoes?: OpcoesChips;
  /** A lista da engrenagem de cada nível (o servidor põe: os valores depois dos chips, antes da engrenagem) */
  niveis?: OpcaoChip[][];
}

/** "2026-12-01" → "01/12/2026" */
export const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** A ordem do CA: as descrições e os nomes pelo alfabeto, sem olhar maiúsculas e acentos ("conserto" entre "Compra" e "Copa") */
const ordemTexto = compararSemAcento;
const SEM_DESCRICAO = "(Sem descrição)";
const SEM_NOME = "(Sem nome)";

const ordemData = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** O valor da parcela em cada nível: o dia (AAAA-MM-DD), a descrição e o nome (sem eles, "(Sem descrição)" e "(Sem nome)") */
export const valorNoNivel: readonly ((p: ParcelaRelacao) => string)[] = [
  (p) => p.data, (p) => p.descricao.trim() || SEM_DESCRICAO, (p) => p.nome.trim() || SEM_NOME,
];

/** Os valores tirados na engrenagem saem (a parcela some com eles, e as somas de cima descontam) */
export function filtrarNiveis(parcelas: ParcelaRelacao[], ocultos: string[][] = []): ParcelaRelacao[] {
  const fora = NIVEIS.map((i) => new Set(ocultos[i] ?? []));
  if (fora.every((f) => !f.size)) return parcelas;
  return parcelas.filter((p) => NIVEIS.every((i) => !fora[i].has(valorNoNivel[i](p))));
}

/** A lista da engrenagem de cada nível: os valores das parcelas (antes da engrenagem), de A a Z; a data escrita dd/mm/aaaa */
export function opcoesDosNiveis(parcelas: ParcelaRelacao[]): OpcaoChip[][] {
  return NIVEIS.map((i) => {
    const valores = [...new Set(parcelas.map(valorNoNivel[i]))].sort(i === 0 ? ordemData : ordemTexto);
    return valores.map((v) => ({ valor: v, rotulo: i === 0 ? dataBr(v) : v }));
  });
}

interface Grupo { rotulo: string; itens: ParcelaRelacao[] }
function agrupar(itens: ParcelaRelacao[], chave: (p: ParcelaRelacao) => string, ordem: (a: string, b: string) => number): Grupo[] {
  const m = new Map<string, ParcelaRelacao[]>();
  for (const p of itens) {
    const k = chave(p);
    const lista = m.get(k);
    if (lista) lista.push(p); else m.set(k, [p]);
  }
  return [...m.entries()].sort((a, b) => ordem(a[0], b[0])).map(([rotulo, lista]) => ({ rotulo, itens: lista }));
}

/**
 * As parcelas viram a árvore Data › Descrição da parcela › Nome, cada nó com a soma das parcelas dele, e o total
 * geral. As datas do mais antigo ao mais novo; descrições e nomes pelo alfabeto.
 */
export function montarRelacao(parcelas: ParcelaRelacao[], hoje: string, ordem: Ordem[] = []): Relacao {
  const valoresDe = (lista: ParcelaRelacao[]) => lista.reduce((s, p) => somar(s, valoresDaParcela(p, hoje)), zerados());
  // A engrenagem de cada nível pode inverter a ordem (de Z a A; a data, do mais novo ao mais antigo)
  const sentido = (i: number, f: (a: string, b: string) => number) => (ordem[i] === "za" ? (a: string, b: string) => f(b, a) : f);
  const linhas = agrupar(parcelas, valorNoNivel[0], sentido(0, ordemData)).map((d) => ({
    chave: d.rotulo,
    rotulo: dataBr(d.rotulo),
    valores: valoresDe(d.itens),
    filhos: agrupar(d.itens, valorNoNivel[1], sentido(1, ordemTexto)).map((g) => ({
      chave: `${d.rotulo}|${g.rotulo}`,
      rotulo: g.rotulo,
      valores: valoresDe(g.itens),
      filhos: agrupar(g.itens, valorNoNivel[2], sentido(2, ordemTexto)).map((n) => ({
        chave: `${d.rotulo}|${g.rotulo}|${n.rotulo}`,
        rotulo: n.rotulo,
        valores: valoresDe(n.itens),
        filhos: [],
        ...(n.itens.length === 1 && { href: n.itens[0].href }),
      })),
    })),
  }));
  return { linhas, total: valoresDe(parcelas), parcelas: parcelas.length };
}

/** As chaves de todos os nós que têm filhos (o "Expandir tudo") */
export function chavesQueAbrem(linhas: NoRelacao[]): string[] {
  const out: string[] = [];
  const andar = (nos: NoRelacao[]) => { for (const n of nos) if (n.filhos.length) { out.push(n.chave); andar(n.filhos); } };
  andar(linhas);
  return out;
}

/** 1.234,56 (centavos → texto, sem o "R$", como a tabela do CA) */
export const valorBr = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
