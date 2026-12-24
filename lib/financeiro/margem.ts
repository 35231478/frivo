/**
 * MARGEM POR OS, OBRA, CONTRATO, CLIENTE E TÉCNICO (Relatórios › Análise financeira; fila do Edione, 21/12, item 2): a receita menos o
 * material, a mão de obra e a despesa de campo de cada linha no período; o lucro bruto e a margem, no
 * total e mês a mês. Regras PURAS: o servidor (lib/financeiro/margem-server.ts) lê os registros e manda os
 * lançamentos já com a data e a quem pertencem.
 *
 * De onde vem cada valor (cada real de uma fonte só, as regras do custo real das obras, lib/projetos/custo-real.ts):
 *  - RECEITA: as contas a receber do período pela competência (as mesmas da DRE), com as retenções na fonte somadas de
 *    volta (a receita é o valor faturado). A conta da fatura vai para as OS dos itens, na proporção de cada item; a do
 *    orçamento, para a OS que ele gerou. A obra e o contrato levam a conta inteira quando ela é deles; senão, a parte das
 *    OS deles.
 *  - MATERIAL: as saídas do estoque para a OS (pelo último custo de compra até o dia da saída), as compras em campo
 *    (despesa de campo Material) e, na obra, os itens das notas de compra ligados a ela que não passaram pelo estoque.
 *  - MÃO DE OBRA: as horas das atividades concluídas no período × o custo por hora de quem trabalhou (o congelado na
 *    conclusão; sem ele, o de hoje).
 *  - DESPESA DE CAMPO: as despesas de campo aprovadas (fora as de Material).
 *  - TERCEIROS (só na obra e no cliente dela): as contas a pagar com a obra que não vêm de nota, reembolso nem colaborador.
 *
 * CLIENTE: toda conta a receber do período, inteira, no cliente dela (com a mensalidade do contrato), e os custos das OS
 * e das obras dele. O que não tem cliente fica na linha "Sem cliente": a receita soma a da DRE mais as retenções.
 * TÉCNICO: os mesmos valores da visão por OS, com a receita, o material e a despesa de cada OS divididos pelas horas de
 * quem trabalhou nela (todas as atividades concluídas, de qualquer mês); a mão de obra é a da própria pessoa. A OS sem
 * hora de ninguém fica em "Sem técnico": o total é sempre o da visão por OS. Mostra o custo de cada pessoa, então só abre
 * com a permissão Custo de pessoal.
 */
import { reajustarValores } from "@/lib/financeiro/parcelas";
import type { FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_MARGEM = "Margem de lucro";
export const SUB_MARGEM = "Receita menos material, mão de obra e despesa de campo: o lucro bruto e a margem";
export const URL_MARGEM = "/financeiro/relatorios/margem";
export const API_MARGEM = "/api/financeiro/relatorios/margem";

export const VISOES_MARGEM = ["os", "obra", "contrato", "cliente", "tecnico"] as const;
export type VisaoMargem = (typeof VISOES_MARGEM)[number];
export const ROTULO_VISAO: Record<VisaoMargem, string> = { os: "Por OS", obra: "Por obra", contrato: "Por contrato", cliente: "Por cliente", tecnico: "Por técnico" };
/** "por OS", "por obra", "por contrato" (no meio da frase) */
export const visaoNaFrase = (v: VisaoMargem) => ROTULO_VISAO[v].replace(/^Por /, "por ");
export const SINGULAR_VISAO: Record<VisaoMargem, string> = { os: "OS", obra: "Obra", contrato: "Contrato", cliente: "Cliente", tecnico: "Técnico" };
/** As linhas do que não tem dono na visão: o total continua fechando com as outras */
export const SEM_CLIENTE = "sem-cliente";
export const SEM_TECNICO = "sem-tecnico";
/** A visão por técnico mostra o custo de cada pessoa: só com a permissão Custo de pessoal */
export const visoesPermitidas = (verFolha: boolean): VisaoMargem[] => VISOES_MARGEM.filter((v) => v !== "tecnico" || verFolha);
/** O número como a pessoa vê ("OS-0102", "CT-7"); o número só com algarismos leva o nome na frente ("OS 102") */
export const rotuloNumero = (prefixo: string, numero: string) => (/^\d/.test(numero) ? `${prefixo} ${numero}` : numero);
export const visaoDaUrl = (v: string | null | undefined): VisaoMargem =>
  (VISOES_MARGEM as readonly string[]).includes(v ?? "") ? (v as VisaoMargem) : "os";

export const TIPOS_CUSTO = ["material", "maoDeObra", "despesaCampo", "terceiros"] as const;
export type TipoCusto = (typeof TIPOS_CUSTO)[number];
export type TipoLancamentoMargem = "receita" | TipoCusto;

/**
 * Um valor (sempre positivo) num dia, e a quem ele pertence em cada visão: a mesma receita pode ir para a OS em parte
 * e para a obra inteira. Sem a chave da visão, o lançamento não entra nela.
 */
export interface LancamentoMargem {
  tipo: TipoLancamentoMargem;
  valor: number;
  /** "AAAA-MM-DD" */
  dia: string;
  os?: string | null;
  obra?: string | null;
  contrato?: string | null;
  cliente?: string | null;
  tecnico?: string | null;
}

/** As horas de uma pessoa numa OS (somadas as atividades dela) */
export interface HorasNaOs { tecnicoId: string; horas: number }

/**
 * Os lançamentos das OS na visão por técnico: a receita, o material e a despesa de cada OS na proporção das horas de
 * quem trabalhou nela, em centavos que somam o valor da OS. A OS sem horas fica em "Sem técnico". A mão de obra já vem
 * por pessoa e não passa por aqui.
 */
export function dividirPorTecnico(lancamentos: readonly LancamentoMargem[], horas: ReadonlyMap<string, readonly HorasNaOs[]>): LancamentoMargem[] {
  return lancamentos.flatMap((l) => {
    if (!l.os || l.tipo === "maoDeObra") return [];
    const quem = (horas.get(l.os) ?? []).filter((h) => h.horas > 0);
    const base = { tipo: l.tipo, dia: l.dia };
    if (!quem.length) return [{ ...base, valor: l.valor, tecnico: SEM_TECNICO }];
    // As horas em décimos de milésimo (4 casas): pesos inteiros
    const partes = reajustarValores(quem.map((h) => h.horas * 100), l.valor);
    return quem.map((h, i) => ({ ...base, valor: partes[i], tecnico: h.tecnicoId })).filter((x) => x.valor !== 0);
  });
}

/** O que a linha mostra: a OS, a obra, o contrato, o cliente ou o técnico */
export interface EntidadeMargem { id: string; rotulo: string; detalhe: string; href: string }

export interface ValoresMargem {
  receita: number;
  material: number;
  maoDeObra: number;
  despesaCampo: number;
  terceiros: number;
  custo: number;
  lucro: number;
  /** Lucro bruto ÷ receita (%); null sem receita */
  margem: number | null;
}

export interface LinhaMargem extends ValoresMargem, EntidadeMargem {}
export interface MesMargem extends ValoresMargem { mes: string; rotulo: string }

export interface Margem {
  visao: VisaoMargem;
  linhas: LinhaMargem[];
  total: ValoresMargem;
  /** Mês a mês: de todas as linhas, ou só do item escolhido */
  meses: MesMargem[];
  /** O item escolhido (o mês a mês dele), quando há */
  item: EntidadeMargem | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

const zerados = () => ({ receita: 0, material: 0, maoDeObra: 0, despesaCampo: 0, terceiros: 0 });
type Somas = ReturnType<typeof zerados>;

function fechar(s: Somas): ValoresMargem {
  const receita = r2(s.receita), material = r2(s.material), maoDeObra = r2(s.maoDeObra), despesaCampo = r2(s.despesaCampo), terceiros = r2(s.terceiros);
  const custo = r2(material + maoDeObra + despesaCampo + terceiros);
  const lucro = r2(receita - custo);
  return { receita, material, maoDeObra, despesaCampo, terceiros, custo, lucro, margem: receita > 0 ? r1((lucro / receita) * 100) : null };
}

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABREV_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "dez/2026" */
export const rotuloMesMargem = (mes: string) => `${ABREV_MES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
/** "dezembro de 2026" */
export const rotuloMesLongo = (mes: string) => `${NOMES_MES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

/** Os meses ("AAAA-MM") de `de` a `ate`, inclusive */
export function mesesDoPeriodo(de: string, ate: string): string[] {
  const out: string[] = [];
  let [a, m] = [Number(de.slice(0, 4)), Number(de.slice(5, 7))];
  const fim = ate.slice(0, 7);
  for (let i = 0; i < 600; i++) {
    const k = `${a}-${String(m).padStart(2, "0")}`;
    if (k > fim) break;
    out.push(k);
    if (++m > 12) { m = 1; a++; }
  }
  return out;
}

/**
 * As linhas da visão (cada OS, obra ou contrato com receita ou custo no período, da maior receita para a menor), o
 * total e o mês a mês (de todas, ou só do `item`). A entidade que o servidor não achou (apagada) entra com o id.
 */
export function montarMargem(p: {
  lancamentos: readonly LancamentoMargem[];
  visao: VisaoMargem;
  entidades: ReadonlyMap<string, EntidadeMargem>;
  meses: readonly string[];
  item?: string | null;
}): Margem {
  const porId = new Map<string, Somas>();
  const total = zerados();
  const porMes = new Map<string, Somas>(p.meses.map((m) => [m, zerados()]));
  const item = p.item && p.entidades.has(p.item) ? p.item : null;
  for (const l of p.lancamentos) {
    const id = l[p.visao];
    if (!id || !(l.valor !== 0)) continue;
    const s = porId.get(id) ?? zerados();
    s[l.tipo] += l.valor;
    porId.set(id, s);
    total[l.tipo] += l.valor;
    if (item && id !== item) continue;
    const m = porMes.get(l.dia.slice(0, 7));
    if (m) m[l.tipo] += l.valor;
  }
  const linhas: LinhaMargem[] = [...porId].map(([id, s]) => ({
    ...(p.entidades.get(id) ?? { id, rotulo: id, detalhe: "", href: "" }),
    ...fechar(s),
  })).filter((l) => l.receita !== 0 || l.custo !== 0)
    .sort((a, b) => b.receita - a.receita || a.lucro - b.lucro || a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true }));
  return {
    visao: p.visao,
    linhas,
    total: fechar(total),
    meses: p.meses.map((mes) => ({ mes, rotulo: rotuloMesMargem(mes), ...fechar(porMes.get(mes)!) })),
    item: item ? p.entidades.get(item)! : null,
  };
}

/* ───────── A URL ───────── */

export interface ParamsMargem {
  visao?: VisaoMargem | null; item?: string | null;
  mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null;
}

/** A tela, ou o Exportar quando vem o formato (a visão, o item e o período) */
export function hrefMargem(p: ParamsMargem = {}, formato?: FormatoTabela): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  if (p.visao && p.visao !== "os") q.set("visao", p.visao);
  for (const k of ["item", "mes", "de", "ate", "periodo", "ref"] as const) if (p[k]) q.set(k, p[k]!);
  const s = q.toString();
  return `${formato ? API_MARGEM : URL_MARGEM}${s ? `?${s}` : ""}`;
}

/* ───────── As colunas e o Exportar ───────── */

export interface ColunaMargem { chave: keyof ValoresMargem; titulo: string; tipo: "valor" | "percentual"; custo?: boolean }

/** As colunas de valores; Terceiros só na obra e no cliente dela (a OS e o contrato não têm conta a pagar própria) */
export function colunasMargem(visao: VisaoMargem): ColunaMargem[] {
  return [
    { chave: "receita", titulo: "Receita", tipo: "valor" },
    { chave: "material", titulo: "Material", tipo: "valor", custo: true },
    { chave: "maoDeObra", titulo: "Mão de obra", tipo: "valor", custo: true },
    { chave: "despesaCampo", titulo: "Despesa de campo", tipo: "valor", custo: true },
    ...(visao === "obra" || visao === "cliente" ? [{ chave: "terceiros", titulo: "Terceiros", tipo: "valor", custo: true } as ColunaMargem] : []),
    { chave: "custo", titulo: "Custo total", tipo: "valor", custo: true },
    { chave: "lucro", titulo: "Lucro bruto", tipo: "valor" },
    { chave: "margem", titulo: "Margem", tipo: "percentual" },
  ];
}

/** O custo vai com sinal negativo no Exportar (como a DRE); a margem como número (12,3 = 12,3 %) */
const celulasDe = (v: ValoresMargem, cols: ColunaMargem[]) => cols.map((c) => {
  const x = v[c.chave];
  return x === null ? null : c.custo ? (x ? -x : 0) : x;
});

/** O relatório em tabela (lib/relatorios/tabela): as linhas da visão com o total e o mês a mês */
export function tabelaMargem(m: Margem, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  const cols = colunasMargem(m.visao);
  const nome = SINGULAR_VISAO[m.visao];
  // Na visão por cliente e por técnico a linha já é a pessoa: sem a coluna Cliente
  const comCliente = m.visao !== "cliente" && m.visao !== "tecnico";
  const linhas: LinhaTabela[] = m.linhas.map((l) => ({ celulas: [l.rotulo, ...(comCliente ? [l.detalhe] : []), ...celulasDe(l, cols)] }));
  if (linhas.length) linhas.push({ celulas: ["Total", ...(comCliente ? [""] : []), ...celulasDe(m.total, cols)], estilo: "total" });
  const mensal: LinhaTabela[] = m.meses.map((x) => ({ celulas: [x.rotulo, ...celulasDe(x, cols)] }));
  const totalMeses = fechar(m.meses.reduce((s, x) => {
    for (const k of ["receita", ...TIPOS_CUSTO] as const) s[k] += x[k];
    return s;
  }, zerados()));
  if (mensal.length > 1) mensal.push({ celulas: ["Total", ...celulasDe(totalMeses, cols)], estilo: "total" });
  const valores = cols.map((c) => ({ titulo: c.titulo, tipo: c.tipo }));
  return {
    titulo: TITULO_MARGEM,
    filtros: [
      `Período: ${o.rotuloPeriodo}`,
      `Visão: ${visaoNaFrase(m.visao)}`,
      ...(m.item ? [`${nome}: ${m.item.rotulo}${m.item.detalhe ? ` (${m.item.detalhe})` : ""}`] : []),
      "Receita pela competência (com as retenções); custos pela data do consumo",
    ],
    arquivo: o.arquivo,
    secoes: [
      {
        titulo: `Margem ${visaoNaFrase(m.visao)}`,
        colunas: [{ titulo: nome, largura: comCliente ? 28 : 40 }, ...(comCliente ? [{ titulo: "Cliente", largura: 32 }] : []), ...valores],
        linhas,
        vazio: "Nenhuma receita nem custo neste período.",
      },
      {
        titulo: m.item ? `Mês a mês: ${m.item.rotulo}` : "Lucro bruto e margem por mês",
        colunas: [{ titulo: "Mês", largura: 14 }, ...valores],
        linhas: m.linhas.length ? mensal : [],
        vazio: "Nenhuma receita nem custo neste período.",
      },
    ],
  };
}

/** "margem-por-os-2026" ou "margem-por-obra-2026-01-01-a-2026-06-30" */
export function arquivoMargem(visao: VisaoMargem, dias: { de: string | null; ate: string | null } | null | undefined, mes: string | null): string {
  const ano = dias?.de && dias?.ate && dias.de.slice(5) === "01-01" && dias.ate.slice(5) === "12-31" && dias.de.slice(0, 4) === dias.ate.slice(0, 4) ? dias.de.slice(0, 4) : null;
  return `margem-por-${visao}-${mes ?? ano ?? (dias?.de && dias?.ate ? `${dias.de}-a-${dias.ate}` : "periodo")}`;
}
