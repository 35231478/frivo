/**
 * PROJETOS / OBRAS (O-2) — as regras PURAS das planilhas da obra (sem banco, sem React): a do CONTRATO (o que foi
 * vendido) e a de CUSTO (interna). Os totais, a validação da grade (o que a tela manda ao salvar), a leitura de números
 * digitados ou colados ("1.234,56"), a importação (linhas de uma planilha → capítulos e itens, com erro por linha), a
 * trilha do que mudou de valor e o aviso de divergência com o valor fechado. O servidor está em
 * lib/projetos/planilha-server.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { z } from "zod";

export const PLANILHAS = ["CONTRATO", "CUSTO"] as const;
export type Planilha = (typeof PLANILHAS)[number];
export const ehPlanilha = (p: unknown): p is Planilha => typeof p === "string" && (PLANILHAS as readonly string[]).includes(p);
export const LABEL_PLANILHA: Record<Planilha, string> = { CONTRATO: "Planilha do contrato", CUSTO: "Planilha de custo" };

/** Os grupos do resultado previsto (só na planilha de custo) */
export const GRUPOS_CUSTO = ["MATERIAL", "MAO_DE_OBRA", "TERCEIROS", "INDIRETOS", "IMPOSTOS"] as const;
export type GrupoCusto = (typeof GRUPOS_CUSTO)[number];
export const LABEL_GRUPO: Record<GrupoCusto, string> = {
  MATERIAL: "Material", MAO_DE_OBRA: "Mão de obra", TERCEIROS: "Terceiros", INDIRETOS: "Despesas indiretas", IMPOSTOS: "Impostos",
};

/** A origem do item da planilha do contrato: o vendido ou o que entrou por aditivo (O-6) */
export const ORIGENS_ITEM = ["CONTRATO", "ADITIVO"] as const;
export type OrigemItem = (typeof ORIGENS_ITEM)[number];

/* ───────── números ───────── */

/**
 * O número como a pessoa digita ou cola (de uma planilha brasileira ou não): "1.234,56", "1234,56", "1234.56",
 * "R$ 1.234,56", "12,5%". Vazio ou inválido = null.
 */
export function lerNumero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let t = v.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "").replace(/%$/, "");
  if (!t) return null;
  const virgula = t.lastIndexOf(","), ponto = t.lastIndexOf(".");
  if (virgula >= 0 && ponto >= 0) t = virgula > ponto ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (virgula >= 0) t = t.replace(/\./g, "").replace(",", ".");
  // Milhar nunca começa com zero: "0.369" é 0,369 (virava 369)
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const r4 = (n: number) => Math.round(n * 10000) / 10000;
export const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
export const textoNumero = (n: number | null, casas = 4) => (n === null ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: casas }));

/* ───────── totais ───────── */

export interface ItemCalc { quantidade: number; valorUnitario: number }
export const totalItem = (i: ItemCalc) => r2(i.quantidade * i.valorUnitario);
export interface CapituloCalc<I extends ItemCalc = ItemCalc> { itens: readonly I[] }
export const subtotalCapitulo = (c: CapituloCalc) => r2(c.itens.reduce((s, i) => s + totalItem(i), 0));
export const totalPlanilha = (caps: readonly CapituloCalc[]) => r2(caps.reduce((s, c) => s + subtotalCapitulo(c), 0));

/**
 * O total da planilha do contrato contra o valor fechado: igual (até 1 centavo), maior ou menor — e a diferença.
 * Sem planilha (ou sem valor fechado), nada a comparar.
 */
export function divergenciaContrato(total: number | null, valorFechado: number | null): { situacao: "IGUAL" | "MAIOR" | "MENOR"; diferenca: number } | null {
  if (total === null || valorFechado === null) return null;
  const d = r2(total - valorFechado);
  return { situacao: Math.abs(d) < 0.01 ? "IGUAL" : d > 0 ? "MAIOR" : "MENOR", diferenca: d };
}
export function textoDivergencia(d: ReturnType<typeof divergenciaContrato>, rotulo = "valor fechado"): string | null {
  if (!d || d.situacao === "IGUAL") return null;
  return `O total da planilha está ${reais(Math.abs(d.diferenca))} ${d.situacao === "MAIOR" ? "acima" : "abaixo"} do ${rotulo}.`;
}

/* ───────── o que a grade manda ao salvar ───────── */

export const MSG_DESCRICAO = "Informe a descrição.";
export const MSG_NOME_CAPITULO = "Informe o nome do capítulo.";
export const MSG_QUANTIDADE = "Quantidade inválida. Confira o campo.";
export const MSG_VALOR = "Valor inválido. Confira o campo.";
export const MAX_ITENS_PLANILHA = 3000;

const textoOpc = (max: number) => z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, max) || null);
const num = (msg: string, min = 0) => z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = lerNumero(v);
  if (n === null || n < min || n > 1e11) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r4(n);
});
const numOpc = (msg: string) => z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
  if (v === null || v === undefined || v === "") return null;
  const n = lerNumero(v);
  if (n === null || n < 0 || n > 1e7) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r2(n);
});

export const itemGradeSchema = z.object({
  /** O id do item gravado; vazio = item novo */
  id: z.string().optional().nullable(),
  codigo: textoOpc(40),
  descricao: z.string({ required_error: MSG_DESCRICAO }).trim().min(1, MSG_DESCRICAO).max(500, "Até 500 caracteres."),
  unidade: textoOpc(20),
  quantidade: num(MSG_QUANTIDADE),
  valorUnitario: num(MSG_VALOR),
  etapaId: textoOpc(40),
  // planilha de custo (PR B)
  produtoId: textoOpc(40),
  cargoId: textoOpc(40),
  pessoas: numOpc(MSG_QUANTIDADE),
  dias: numOpc(MSG_QUANTIDADE),
  custoDiaOrigem: z.union([z.literal("MEDIA"), z.literal("DIGITADO"), z.null(), z.undefined()]).transform((v) => v ?? null),
});
export const capituloGradeSchema = z.object({
  id: z.string().optional().nullable(),
  codigo: textoOpc(40),
  nome: z.string({ required_error: MSG_NOME_CAPITULO }).trim().min(1, MSG_NOME_CAPITULO).max(160, "Até 160 caracteres."),
  grupo: z.union([z.enum(GRUPOS_CUSTO), z.null(), z.undefined()]).transform((v) => v ?? null),
  itens: z.array(itemGradeSchema).max(MAX_ITENS_PLANILHA),
});
/** A planilha inteira (a grade salva tudo de uma vez); `base` = a versão que a tela carregou (o servidor recusa se mudou) */
export const planilhaGradeSchema = z.object({
  base: z.string().nullable(),
  capitulos: z.array(capituloGradeSchema).max(300),
}).superRefine((d, ctx) => {
  const n = d.capitulos.reduce((s, c) => s + c.itens.length, 0);
  if (n > MAX_ITENS_PLANILHA) ctx.addIssue({ code: "custom", path: ["capitulos"], message: `Até ${MAX_ITENS_PLANILHA} itens por planilha.` });
});
export type PlanilhaGrade = z.infer<typeof planilhaGradeSchema>;
export type CapituloGrade = z.infer<typeof capituloGradeSchema>;
export type ItemGrade = z.infer<typeof itemGradeSchema>;

/** A mão de obra: a quantidade é pessoas × dias (quando os dois vêm) */
export function normalizarItem(i: ItemGrade): ItemGrade {
  if (i.pessoas !== null && i.dias !== null) return { ...i, quantidade: r4(i.pessoas * i.dias) };
  return i;
}

export const MSG_PLANILHA_MUDOU = "A planilha foi alterada por outra pessoa enquanto estava aberta. Recarregue para ver a versão atual.";

/* ───────── a trilha do que mudou de valor ───────── */

export interface ItemTrilha { id: string; descricao: string; quantidade: number; valorUnitario: number }

/**
 * O que mudou de VALOR entre a planilha gravada e a nova (para a trilha da obra): itens novos, excluídos, quantidade e
 * valor unitário alterados, e o total. Descrição, código e ordem sozinhos não entram (não mudam valor).
 */
export function diferencasDeValor(antes: readonly ItemTrilha[], depois: readonly (ItemTrilha & { novo?: boolean })[], limite = 30): string[] {
  const porId = new Map(antes.map((i) => [i.id, i]));
  const ficam = new Set(depois.filter((d) => !d.novo).map((d) => d.id));
  const linhas: string[] = [];
  for (const d of depois) {
    const a = d.novo ? undefined : porId.get(d.id);
    if (!a) { linhas.push(`Item novo: ${d.descricao} (${textoNumero(d.quantidade)} × ${reais(d.valorUnitario)})`); continue; }
    const partes: string[] = [];
    if (a.quantidade !== d.quantidade) partes.push(`quantidade ${textoNumero(a.quantidade)} → ${textoNumero(d.quantidade)}`);
    if (a.valorUnitario !== d.valorUnitario) partes.push(`valor unitário ${reais(a.valorUnitario)} → ${reais(d.valorUnitario)}`);
    if (partes.length) linhas.push(`${d.descricao}: ${partes.join(", ")}`);
  }
  for (const a of antes) if (!ficam.has(a.id)) linhas.push(`Item excluído: ${a.descricao} (${reais(totalItem(a))})`);
  const tA = r2(antes.reduce((s, i) => s + totalItem(i), 0)), tD = r2(depois.reduce((s, i) => s + totalItem(i), 0));
  const corte = linhas.length > limite ? [...linhas.slice(0, limite), `e mais ${linhas.length - limite} alterações`] : linhas;
  if (tA !== tD) corte.push(`Total: ${reais(tA)} → ${reais(tD)}`);
  return corte;
}

/* ───────── importar do Excel ───────── */

/** Os campos que a importação liga às colunas da planilha do cliente */
export const CAMPOS_IMPORTACAO = [
  { id: "capitulo", rotulo: "Capítulo", obrigatorio: false, apelidos: ["capitulo", "capítulo", "grupo", "etapa", "seção", "secao"] },
  { id: "codigo", rotulo: "Código", obrigatorio: false, apelidos: ["codigo", "código", "item", "cod", "cód", "ref", "referencia", "referência"] },
  { id: "descricao", rotulo: "Descrição", obrigatorio: true, apelidos: ["descricao", "descrição", "discriminação", "discriminacao", "especificação", "especificacao", "serviço", "servico", "material"] },
  { id: "unidade", rotulo: "Unidade", obrigatorio: false, apelidos: ["unidade", "und", "un", "unid", "un."] },
  { id: "quantidade", rotulo: "Quantidade", obrigatorio: false, apelidos: ["quantidade", "qtd", "qtde", "quant", "quant."] },
  { id: "valorUnitario", rotulo: "Valor unitário", obrigatorio: false, apelidos: ["valor unitário", "valor unitario", "preço unitário", "preco unitario", "unitário", "unitario", "custo unitário", "custo unitario", "vl unit", "p. unit", "pu"] },
  { id: "total", rotulo: "Total (conferência)", obrigatorio: false, apelidos: ["total", "valor total", "preço total", "preco total", "subtotal"] },
] as const;
export type CampoImportacao = (typeof CAMPOS_IMPORTACAO)[number]["id"];
export type Ligacao = Partial<Record<CampoImportacao, number>>;

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9. ]/g, " ").replace(/\s+/g, " ").trim();

/** A ligação sugerida pelo cabeçalho (a pessoa confere e troca na tela) */
export function sugerirLigacao(cabecalho: readonly string[]): Ligacao {
  const l: Ligacao = {};
  const usados = new Set<number>();
  for (const campo of CAMPOS_IMPORTACAO) {
    const apelidos = campo.apelidos.map(normalizar);
    // primeiro o nome exato, depois o que começa com o apelido
    let i = cabecalho.findIndex((h, k) => !usados.has(k) && apelidos.includes(normalizar(h)));
    if (i < 0) i = cabecalho.findIndex((h, k) => !usados.has(k) && apelidos.some((a) => a.length > 2 && normalizar(h).startsWith(a)));
    if (i >= 0) { l[campo.id] = i; usados.add(i); }
  }
  return l;
}

/** A linha do cabeçalho: a primeira, entre as 15 primeiras, que tem uma coluna de descrição reconhecível */
export function acharCabecalho(linhas: readonly (readonly string[])[]): number {
  for (let i = 0; i < Math.min(15, linhas.length); i++) if (sugerirLigacao(linhas[i]).descricao !== undefined) return i;
  return 0;
}

export interface LinhaImportada { linha: number; tipo: "CAPITULO" | "ITEM"; capitulo: string | null; codigo: string | null; descricao: string; unidade: string | null; quantidade: number; valorUnitario: number }
export interface ErroImportacao { linha: number; campo: string; mensagem: string }
export interface ResultadoImportacao { linhas: LinhaImportada[]; erros: ErroImportacao[]; ignoradas: number; total: number }

/**
 * As linhas da planilha do cliente (depois do cabeçalho) → capítulos e itens.
 *  - Com a coluna "Capítulo" ligada, ela diz o capítulo de cada item.
 *  - Sem ela, a linha com descrição e sem quantidade nem valor é um CAPÍTULO (o jeito das planilhas de orçamento:
 *    "1 DUTOS", depois "1.1 …").
 *  - Linha toda vazia, ou de total ("Total", "Subtotal"), é ignorada.
 *  - Erro por linha (com o número da linha na planilha original): descrição vazia com valores, número que não é número,
 *    total que não confere com quantidade × unitário (tolerância de 1 centavo por unidade arredondada).
 */
export type CelulaImportada = string | number | null | undefined;
export function interpretarLinhas(linhas: readonly (readonly CelulaImportada[])[], ligacao: Ligacao, primeiraLinha = 2): ResultadoImportacao {
  const r: ResultadoImportacao = { linhas: [], erros: [], ignoradas: 0, total: 0 };
  const bruto = (l: readonly CelulaImportada[], c: CampoImportacao) => (ligacao[c] === undefined ? null : l[ligacao[c]!] ?? null);
  const cel = (l: readonly CelulaImportada[], c: CampoImportacao) => String(bruto(l, c) ?? "").trim();
  // A célula numérica do Excel já é número (1.234 é um vírgula dois três quatro, não mil duzentos e trinta e quatro);
  // o texto (CSV, ou número digitado como texto) passa pela leitura brasileira
  const numero = (l: readonly CelulaImportada[], c: CampoImportacao) => { const v = bruto(l, c); return typeof v === "number" ? (Number.isFinite(v) ? v : null) : lerNumero(v ?? ""); };
  let capituloAtual: string | null = null;
  linhas.forEach((l, k) => {
    const n = primeiraLinha + k;
    const descricao = cel(l, "descricao"), qTxt = cel(l, "quantidade"), vTxt = cel(l, "valorUnitario"), tTxt = cel(l, "total");
    const codigo = cel(l, "codigo") || null, unidade = cel(l, "unidade") || null, capCol = cel(l, "capitulo") || null;
    if (!descricao && !qTxt && !vTxt && !codigo) { r.ignoradas++; return; }
    if (/^(sub)?total\b/i.test(normalizar(descricao || codigo || ""))) { r.ignoradas++; return; }
    if (!descricao) { r.erros.push({ linha: n, campo: "descricao", mensagem: "Linha sem descrição." }); return; }
    const q = qTxt ? numero(l, "quantidade") : null, v = vTxt ? numero(l, "valorUnitario") : null;
    if (qTxt && (q === null || q < 0)) { r.erros.push({ linha: n, campo: "quantidade", mensagem: `Quantidade inválida: "${qTxt}".` }); return; }
    if (vTxt && (v === null || v < 0)) { r.erros.push({ linha: n, campo: "valorUnitario", mensagem: `Valor unitário inválido: "${vTxt}".` }); return; }
    // Capítulo: pela coluna ligada, ou a linha só com descrição (sem quantidade, valor e total)
    if (ligacao.capitulo === undefined && q === null && v === null && !tTxt) {
      capituloAtual = descricao;
      r.linhas.push({ linha: n, tipo: "CAPITULO", capitulo: descricao, codigo, descricao, unidade: null, quantidade: 0, valorUnitario: 0 });
      return;
    }
    const capitulo = capCol ?? capituloAtual;
    const item: LinhaImportada = { linha: n, tipo: "ITEM", capitulo, codigo, descricao, unidade, quantidade: r4(q ?? 0), valorUnitario: r4(v ?? 0) };
    if (tTxt) {
      const t = numero(l, "total");
      if (t === null) { r.erros.push({ linha: n, campo: "total", mensagem: `Total inválido: "${tTxt}".` }); return; }
      if (Math.abs(t - totalItem(item)) > 0.01 + Math.abs(item.quantidade) * 0.005) {
        r.erros.push({ linha: n, campo: "total", mensagem: `O total (${reais(t)}) não confere com quantidade × unitário (${reais(totalItem(item))}).` });
        return;
      }
    }
    r.linhas.push(item);
    r.total = r2(r.total + totalItem(item));
  });
  return r;
}

/** As linhas importadas → capítulos da grade (o item sem capítulo vai para "Itens importados") */
export function capitulosDaImportacao(linhas: readonly LinhaImportada[], semCapitulo = "Itens importados"): CapituloGrade[] {
  const caps: CapituloGrade[] = [];
  const porNome = new Map<string, CapituloGrade>();
  const capitulo = (nome: string, codigo: string | null = null) => {
    let c = porNome.get(nome);
    if (!c) { c = { id: null, codigo, nome: nome.slice(0, 160), grupo: null, itens: [] }; porNome.set(nome, c); caps.push(c); }
    return c;
  };
  for (const l of linhas) {
    if (l.tipo === "CAPITULO") { capitulo(l.descricao, l.codigo); continue; }
    capitulo(l.capitulo ?? semCapitulo).itens.push({
      id: null, codigo: l.codigo, descricao: l.descricao.slice(0, 500), unidade: l.unidade, quantidade: l.quantidade, valorUnitario: l.valorUnitario,
      etapaId: null, produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null,
    });
  }
  return caps.filter((c) => c.itens.length);
}

/* ───────── colar da área de transferência ───────── */

/**
 * O texto colado na grade (de uma planilha: colunas por TAB, linhas por quebra) → linhas de itens na ordem das colunas
 * da grade a partir da coluna onde se colou: código, descrição, unidade, quantidade, valor unitário.
 */
export const COLUNAS_GRADE = ["codigo", "descricao", "unidade", "quantidade", "valorUnitario"] as const;
export type ColunaGrade = (typeof COLUNAS_GRADE)[number];
export function lerColagem(texto: string, colunaInicial: ColunaGrade = "codigo"): Partial<Record<ColunaGrade, string>>[] {
  const ini = COLUNAS_GRADE.indexOf(colunaInicial);
  return texto.replace(/\r/g, "").split("\n").filter((l, i, todas) => l.trim() || i < todas.length - 1).filter((l) => l.trim())
    .map((l) => {
      const cels = l.split("\t");
      const o: Partial<Record<ColunaGrade, string>> = {};
      cels.forEach((c, k) => { const col = COLUNAS_GRADE[ini + k]; if (col) o[col] = c.trim(); });
      return o;
    });
}

/** A ligação por nome de coluna (o formato da tela de ligar colunas) → por índice; e o contrário */
export function ligacaoPorNomes(cabecalho: readonly string[], ligadas: Record<string, string | null>): Ligacao {
  const l: Ligacao = {};
  for (const c of CAMPOS_IMPORTACAO) {
    const nome = ligadas[c.id];
    if (nome) { const i = cabecalho.indexOf(nome); if (i >= 0) l[c.id] = i; }
  }
  return l;
}
export function ligadasPorNome(cabecalho: readonly string[], l: Ligacao): Record<string, string | null> {
  return Object.fromEntries(CAMPOS_IMPORTACAO.map((c) => [c.id, l[c.id] === undefined ? null : cabecalho[l[c.id]!] ?? null]));
}
/** As colunas no formato da tela de ligar colunas (lib/importacao/motor › ColunaImportacao) */
export const COLUNAS_LIGAR = CAMPOS_IMPORTACAO.map((c) => ({ chave: c.id, titulo: c.rotulo, obrig: c.obrigatorio, ajuda: "", exemplo: "" }));
