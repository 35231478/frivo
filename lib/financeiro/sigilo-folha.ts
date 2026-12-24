/**
 * Sigilo da folha (decisão do Edione sobre os perfis prontos, item 6): quem vê o financeiro sem a permissão Financeiro ›
 * Folha não vê o lançamento de folha. Contas a pagar, extrato, relatórios, exportações e a Frivo IA mostram uma linha
 * "Folha de pagamento", sem nome nem valor por pessoa, e os totais continuam os mesmos.
 *
 * O que é lançamento de folha:
 *  - a despesa com um colaborador como favorecido (salário, pró-labore, comissão fechada), menos o reembolso;
 *  - a despesa numa categoria de folha: o grupo 4.03 (Salários e Encargos), o pró-labore, a comissão, a hora extra e as
 *    gratificações do plano padrão, e a categoria da empresa com esses nomes (inclusive por uma linha do rateio);
 *  - a conta que nasceu da folha do mês (Lançar no financeiro): salário, FGTS e INSS, em qualquer categoria.
 * O uniforme, o plano de saúde e o curso pagos a um fornecedor não são: não dizem quanto a pessoa ganha.
 *
 * Este arquivo é puro. As consultas ficam em sigilo-folha-server.
 */
import type { Prisma } from "@prisma/client";
import { pode, type Permissoes } from "@/lib/permissoes";
import { principalDaBaixa } from "@/lib/financeiro/baixas";
import { dividirPeloRateio } from "@/lib/financeiro/dre-centros";
import { temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { SEM_CLASSIFICACAO, idsDoFiltro, parteFiltrada, temFiltroDeClassificacao } from "@/lib/financeiro/rateio-parte";

export const ROTULO_FOLHA = "Folha de pagamento";
export const MSG_FOLHA = "Lançamento de folha: é preciso a permissão Custo de pessoal.";
/** O id das linhas juntadas: não é prefixo de lançamento nenhum, então a linha não abre, não se marca e não tem ações */
export const PREFIXO_FOLHA = "folha-";

type Quem = { permissoes?: Permissoes | null; role?: string | null };
export const podeVerFolha = (u: Quem) => pode(u.permissoes, "financeiro", "folha", u.role ?? undefined);

/* ───────── As categorias de folha ───────── */

export interface CategoriaDaFolha { id: string; nome: string; tipo: string | null; grupo: boolean; grupoId: string | null; codigo: string | null }

const GRUPO_SALARIOS = "4.03";
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Os nomes que são folha em qualquer grupo (as empresas antigas têm categorias sem grupo) */
const NOME_DE_FOLHA = /\b(salarios?|salarial|pro[- ]?labore|folha de pagamento|ferias|rescis(ao|oes)|13o? ?salario|horas? extras?|holerites?|gratificac(ao|oes)|antecipacao de lucros)\b/;
/** Comissão só é folha no grupo de colaboradores: a de venda ou de cartão paga a terceiro é despesa comum */
const COMISSAO = /\bcomiss(ao|oes)\b/;

export function idsCategoriasFolha(categorias: readonly CategoriaDaFolha[]): string[] {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  return categorias.filter((c) => {
    if (c.tipo === "RECEITA") return false;
    const grupo = c.grupo ? c : c.grupoId ? porId.get(c.grupoId) : undefined;
    if (grupo?.codigo === GRUPO_SALARIOS) return true;
    const nome = sem(c.nome);
    return NOME_DE_FOLHA.test(nome) || (grupo?.codigo === "4.04" && COMISSAO.test(nome));
  }).map((c) => c.id);
}

/* ───────── O where das contas ───────── */

type Where = Prisma.ContaPagarWhereInput;
const REEMBOLSO: Where = { OR: [{ reembolsoTipo: { not: null } }, { despesaCampo: { isNot: null } }] };

export function whereFolha(categorias: string[]): Where {
  return {
    AND: [
      { reembolsoTipo: null, despesaCampo: { is: null } },
      { OR: [
        { tecnicoId: { not: null } }, { fechamentoLinhas: { some: {} } }, { folhaItem: { is: { sigilosa: true } } },
        ...(categorias.length ? [{ categoriaId: { in: categorias } }, { rateios: { some: { categoriaId: { in: categorias } } } }] : []),
      ] },
    ],
  };
}

/** O contrário, escrito por extenso: um NOT em volta deixaria de fora a conta sem categoria (o NULL do banco) */
export function whereSemFolha(categorias: string[]): Where {
  return {
    OR: [REEMBOLSO, {
      AND: [
        { tecnicoId: null, fechamentoLinhas: { none: {} }, OR: [{ folhaItem: { is: null } }, { folhaItem: { is: { sigilosa: false } } }] },
        ...(categorias.length ? [{ OR: [{ categoriaId: null }, { categoriaId: { notIn: categorias } }] }, { rateios: { none: { categoriaId: { in: categorias } } } }] : []),
      ],
    }],
  };
}

/**
 * Os filtros da lista que apontam a pessoa ou o valor dela: com um deles, a folha sai da lista e do total (senão, a busca
 * pelo nome do colaborador mostraria o salário na linha juntada)
 */
const FILTROS_QUE_IDENTIFICAM = ["fornecedor", "fornecedorId", "valorMin", "valorMax"] as const;
export const filtroIdentificaPessoa = (sp: Record<string, string | undefined>) => FILTROS_QUE_IDENTIFICAM.some((k) => !!sp[k]?.trim());

/* ───────── Juntar as linhas ───────── */

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/** Junta os itens de folha pela chave; o resto passa como está. A linha juntada fica no lugar do primeiro item do grupo */
export function juntarFolha<T>(itens: readonly T[], ehFolha: (i: T) => boolean, chave: (i: T) => string, juntar: (grupo: T[], chave: string) => T): T[] {
  const grupos = new Map<string, T[]>();
  for (const i of itens) if (ehFolha(i)) grupos.set(chave(i), [...(grupos.get(chave(i)) ?? []), i]);
  const saida: T[] = [];
  const feitos = new Set<string>();
  for (const i of itens) {
    if (!ehFolha(i)) { saida.push(i); continue; }
    const k = chave(i);
    if (feitos.has(k)) continue;
    feitos.add(k);
    saida.push(juntar(grupos.get(k)!, k));
  }
  return saida;
}

/** O valor comum do grupo, ou null quando há mais de um */
const comum = <T, V>(g: T[], f: (i: T) => V): V | null => (g.every((i) => f(i) === f(g[0])) ? f(g[0]) : null);

interface LinhaComValor {
  id: string; contaId: string; dia: string; valor: number; numero: string; descricao: string; nome: string; href: string;
  categoriaId: string | null; centroCustoId: string | null; agrupadas?: number;
}
const semNome = <T extends LinhaComValor>(g: T[], id: string): T => ({
  ...g[0], id, contaId: "", numero: "", descricao: ROTULO_FOLHA, nome: "", href: "",
  valor: g.reduce((s, l) => s + cent(l.valor), 0) / 100, centroCustoId: comum(g, (l) => l.centroCustoId), agrupadas: g.length,
});

/** A categoria e o centro do resto: nenhum do cadastro e também não "sem categoria", que é um filtro */
const FORA_DO_FILTRO = "fora-do-filtro";

/**
 * Com filtro de categoria ou centro, a conta de folha com rateio vira duas linhas antes de juntar: a parte do filtro,
 * que fica com a categoria e o centro dele, e o resto, que não passa no filtro. A soma das duas é a linha, então o saldo
 * não muda, e a folha juntada mostra a mesma parte que a lista de quem vê a folha. Com mais de uma categoria ou centro
 * no filtro, uma linha para cada.
 */
export function separarParteDaFolha<T extends LinhaComValor & { rateio?: unknown; encargo?: unknown }>(
  linhas: readonly T[], ehFolha: (l: T) => boolean, rateioDe: (l: T) => readonly LinhaRateio[] | null | undefined, f: { categoria?: string; centro?: string },
  /** Quanto da conta já tinha sido baixado antes da linha (rateio-posicao-server) */
  antesDe: (l: T) => number = () => 0,
): T[] {
  if (!temFiltroDeClassificacao(f)) return [...linhas];
  const ou = (ids: readonly string[]) => (ids.length ? ids : [undefined]);
  const pedidos = ou(idsDoFiltro(f.categoria)).flatMap((categoria) => ou(idsDoFiltro(f.centro)).map((centro) => ({ categoria, centro })));
  const id = (pedido: string | undefined, daLinha: string | null) => (pedido === undefined ? daLinha : pedido === SEM_CLASSIFICACAO ? null : pedido);
  return linhas.flatMap((l) => {
    const rateio = ehFolha(l) ? rateioDe(l) : null;
    if (!rateio || !temRateio(rateio)) return [l];
    // O encargo da baixa tem categoria própria: do rateio, só os centros
    const daParte = l.encargo ? pedidos.filter((p, i) => pedidos.findIndex((x) => x.centro === p.centro) === i) : pedidos, antes = antesDe(l);
    const partes = daParte.map((p) => ({ ...p, valor: cent(parteFiltrada(l.valor, rateio, p, !!l.encargo, antes)) })).filter((p) => p.valor);
    const resto = cent(l.valor) - partes.reduce((s, p) => s + p.valor, 0);
    return [
      ...partes.map((p) => ({ ...l, valor: p.valor / 100, rateio: undefined, categoriaId: l.encargo ? l.categoriaId : id(p.categoria, l.categoriaId), centroCustoId: id(p.centro, l.centroCustoId) })),
      ...(resto ? [{ ...l, valor: resto / 100, rateio: undefined, categoriaId: FORA_DO_FILTRO, centroCustoId: FORA_DO_FILTRO }] : []),
    ];
  });
}

type LinhaDeCaixa = LinhaComValor & { contaBancariaId: string | null; parcela?: string | null; parcial?: boolean; origem: string; situacao?: string };
/**
 * O extrato: uma linha por dia, conta bancária e categoria, para o saldo de cada linha e o filtro de categoria baterem.
 * `porCentro`: com o filtro de centro de custo, também uma por centro
 */
export const juntarFolhaDoCaixa = <T extends LinhaDeCaixa>(linhas: readonly T[], folha: ReadonlySet<string>, porCentro = false): T[] => juntarFolha(
  linhas, (l) => (l.origem === "PAGAMENTO" || l.origem === "PAGAR") && folha.has(l.contaId),
  (l) => `${l.origem}-${l.situacao ?? ""}-${l.dia}-${l.contaBancariaId ?? ""}-${l.categoriaId ?? ""}${porCentro ? `-${l.centroCustoId ?? ""}` : ""}`,
  (g, k) => ({ ...semNome(g, `${PREFIXO_FOLHA}${k}`), parcela: null, parcial: false }),
);

type LinhaDeCompetencia = LinhaComValor & { lista: string; encargo?: string; condicao: string; repeticao: boolean; rateio?: { categorias: string[]; centros: string[] } };
/** A competência: uma linha por categoria (e rateio, para o filtro bater) no período, no último dia dela */
export const juntarFolhaDaCompetencia = <T extends LinhaDeCompetencia>(linhas: readonly T[], folha: ReadonlySet<string>, porCentro = false): T[] => juntarFolha(
  linhas, (l) => l.lista === "pagar" && folha.has(l.contaId),
  (l) => [l.categoriaId ?? "", ...(l.rateio ? [...l.rateio.categorias, ...l.rateio.centros] : []), ...(l.encargo ? [l.encargo] : []), ...(porCentro ? [l.centroCustoId ?? ""] : [])].join("-"),
  (g, k) => ({ ...semNome(g, `${PREFIXO_FOLHA}${k || "sem"}`), dia: g.map((l) => l.dia).sort().at(-1)!, condicao: "", repeticao: false }),
);

interface ParcelaComData { id: string; lado: string; data: string; vencimento: string | null; aberto: number; baixado: number; perda: number; descricao: string; nome: string; pessoa?: string | null; href: string; origem?: string; categorias?: string[]; centros?: string[]; conta?: string | null; rateio?: LinhaRateio[]; antes?: { aberto: number; baixado: number; perda: number } }

/** A parcela de folha com rateio, dividida por categoria e centro (centavos): a linha juntada não guarda o rateio de ninguém */
function dividirParcela<T extends ParcelaComData>(p: T): T[] {
  if (!p.rateio || !temRateio(p.rateio)) return [{ ...p, rateio: undefined }];
  const partes = new Map<string, T>();
  for (const campo of ["aberto", "baixado"] as const) {
    if (!p[campo]) continue;
    for (const x of dividirPeloRateio({ tipo: "SAIDA", dia: "", valor: p[campo] / 100, categoriaId: null }, p.rateio, false, (p.antes?.[campo] ?? 0) / 100)) {
      const k = `${x.categoriaId ?? ""}|${x.centroCustoId ?? ""}`;
      const parte = partes.get(k) ?? { ...p, rateio: undefined, aberto: 0, baixado: 0, categorias: x.categoriaId ? [x.categoriaId] : [], centros: x.centroCustoId ? [x.centroCustoId] : [] };
      parte[campo] += cent(x.valor);
      partes.set(k, parte);
    }
  }
  return partes.size ? [...partes.values()] : [{ ...p, rateio: undefined }];
}

const daFolha = (p: ParcelaComData, folha: ReadonlySet<string>) => p.lado === "pagar" && folha.has(p.id.split("|")[0]);
/** A Relação e a Posição de contas (valores em centavos): uma parcela por data, vencimento, categorias e centros */
export const juntarFolhaDaRelacao = <T extends ParcelaComData>(parcelas: readonly T[], folha: ReadonlySet<string>): T[] => juntarFolha(
  parcelas.flatMap((p) => (daFolha(p, folha) ? dividirParcela(p) : [p])), (p) => daFolha(p, folha),
  (p) => `${p.data}-${p.vencimento ?? ""}-${(p.categorias ?? []).join(",")}-${(p.centros ?? []).join(",")}-${p.conta ?? ""}`,
  (g, k) => ({
    ...g[0], id: `${PREFIXO_FOLHA}${k}`, descricao: ROTULO_FOLHA, nome: ROTULO_FOLHA, pessoa: "folha", href: "", origem: undefined,
    aberto: g.reduce((s, p) => s + p.aberto, 0), baixado: g.reduce((s, p) => s + p.baixado, 0), perda: 0,
  }),
);

interface BaixaDaFolha { id: string; dia: string; contaBancariaId: string | null; contaNome: string; nome: string; descricao: string; forma: string | null; principal: number; juros: number; multa: number; desconto: number; tarifa: number; liquido: number; href: string; agrupadas?: number; contaId?: string; origem?: string | null; pessoa?: string | null; vencimento?: string | null; categorias?: string[]; centros?: string[]; rateio?: LinhaRateio[]; antes?: number }
const VALORES_DA_BAIXA = ["juros", "multa", "desconto", "tarifa", "liquido"] as const;

/** O pagamento de folha com rateio em uma linha por categoria e centro: só a primeira conta como baixa */
function dividirBaixa<T extends BaixaDaFolha>(b: T): T[] {
  if (!b.rateio || !temRateio(b.rateio)) return [{ ...b, rateio: undefined }];
  const partes = new Map<string, T>();
  for (const campo of VALORES_DA_BAIXA) {
    if (!(b[campo] > 0)) continue;
    for (const x of dividirPeloRateio({ tipo: "SAIDA", dia: "", valor: b[campo], categoriaId: null }, b.rateio, false, campo === "liquido" ? b.antes ?? 0 : 0)) {
      const k = `${x.categoriaId ?? ""}|${x.centroCustoId ?? ""}`;
      const parte = partes.get(k) ?? {
        ...b, rateio: undefined, agrupadas: partes.size ? 0 : b.agrupadas, principal: 0, juros: 0, multa: 0, desconto: 0, tarifa: 0, liquido: 0,
        categorias: x.categoriaId ? [x.categoriaId] : [], centros: x.centroCustoId ? [x.centroCustoId] : [],
      };
      parte[campo] = (cent(parte[campo]) + cent(x.valor)) / 100;
      partes.set(k, parte);
    }
  }
  return partes.size ? [...partes.values()].map((x) => ({ ...x, principal: principalDaBaixa(x) })) : [{ ...b, rateio: undefined }];
}
/** A Análise de pagamentos: uma baixa por dia, conta bancária, categoria e centro de custo */
export const juntarFolhaDasBaixas = <T extends BaixaDaFolha>(baixas: readonly T[], daFolha: ReadonlySet<string>): T[] => juntarFolha(
  baixas.flatMap((b) => (daFolha.has(b.id) ? dividirBaixa(b) : [b])), (b) => daFolha.has(b.id),
  (b) => [b.dia, b.contaBancariaId ?? "", b.contaNome, ...(b.categorias?.length || b.centros?.length ? [(b.categorias ?? []).join(","), (b.centros ?? []).join(",")] : [])].join("-"),
  (g, k) => {
    const soma = (c: "principal" | "juros" | "multa" | "desconto" | "tarifa" | "liquido") => g.reduce((s, b) => s + cent(b[c]), 0) / 100;
    return {
      ...g[0], id: `${PREFIXO_FOLHA}${k}`, nome: ROTULO_FOLHA, descricao: "", href: "", forma: comum(g, (b) => b.forma), agrupadas: g.reduce((n, b) => n + (b.agrupadas ?? 1), 0),
      contaId: "", origem: undefined, pessoa: "folha", vencimento: null,
      principal: soma("principal"), juros: soma("juros"), multa: soma("multa"), desconto: soma("desconto"), tarifa: soma("tarifa"), liquido: soma("liquido"),
    };
  },
);

interface MovimentoDeCentro { tipo: string; dia: string; valor: number; categoriaId?: string | null; centroCustoId?: string | null; origem?: { lista: string; contaId: string; numero: string; descricao: string; nome: string; href: string; valorConta: number } }
/** Lançamentos por categoria e centro (já divididos pelo rateio): uma linha por categoria e centro, no último dia dela */
export const juntarFolhaDosCentros = <T extends MovimentoDeCentro>(movimentos: readonly T[], folha: ReadonlySet<string>): T[] => juntarFolha(
  movimentos, (m) => m.origem?.lista === "pagar" && folha.has(m.origem.contaId), (m) => `${m.tipo}|${m.categoriaId ?? ""}|${m.centroCustoId ?? ""}`,
  (g) => {
    const valor = g.reduce((s, m) => s + cent(m.valor), 0) / 100;
    return {
      ...g[0], valor, dia: g.map((m) => m.dia).sort().at(-1)!,
      origem: { ...g[0].origem!, contaId: "", numero: "", descricao: ROTULO_FOLHA, nome: "", href: "", valorConta: valor },
    };
  },
);
