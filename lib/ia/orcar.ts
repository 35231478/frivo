/**
 * Frivo IA, "Orçamento pela conversa": o FORMULÁRIO do cartão do orçamento novo. Puro, para o servidor montar e a tela
 * desenhar.
 *
 * Cada item diz de onde veio o preço. Sem preço em lugar nenhum, o campo fica em branco e o Confirmar espera a pessoa
 * preencher: nenhum valor é estimado. O total usa a mesma conta do orçamento (lib/orcamentos/calculo e materiais), e o
 * servidor a refaz no Confirmar: se der outro número, nada é gravado.
 */
import { MAX_PARCELAS, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import type { EntradaDoCartao } from "@/lib/ia/entrada-da-fala";
import { calcularOrcamento, round2, type TotaisOrcamento } from "@/lib/orcamentos/calculo";
import { motivoDaEntrada, planoComEntrada, SEM_DATA_DA_ENTRADA } from "@/lib/orcamentos/entrada";
import { prepararServicosComMateriais, regraDeCobranca, type CobrancaMateriais, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { formatarMoeda } from "@/lib/utils";

/** De onde veio o preço do item */
export const ORIGENS_PRECO = ["DITO", "TABELA", "ORCAMENTO", "CADASTRO", "SUGERIDO", "DIGITADO", "SEM"] as const;
export type OrigemPreco = (typeof ORIGENS_PRECO)[number];
const TEXTO_ORIGEM: Record<Exclude<OrigemPreco, "SEM">, string> = {
  DITO: "Preço dito na conversa",
  TABELA: "Preço da tabela do cliente",
  ORCAMENTO: "Preço de orçamento anterior",
  CADASTRO: "Preço do cadastro",
  SUGERIDO: "Preço sugerido pela formação de preço do serviço",
  DIGITADO: "Preço digitado no cartão",
};
/** O orçamento anterior de onde veio o preço. `cliente` vazio: é do mesmo cliente */
export interface BaseDoPreco { id: string; codigo: string; /** AAAA-MM-DD */ data: string; cliente: string; preco: number }
const dataCurta = (d: string) => d.split("-").reverse().join("/");
/** De onde veio o preço, ou por que está em branco. O preço do cadastro aparece quando não é o do orçamento anterior */
export function textoDaOrigem(i: Pick<ItemOrcar, "origem" | "catalogoId" | "opcoes"> & Partial<Pick<ItemOrcar, "base" | "cadastro" | "faltas" | "maisOpcoes">>): string {
  if (i.origem === "ORCAMENTO" && i.base) {
    const { codigo, data, cliente, preco } = i.base;
    return `Preço do orçamento ${codigo}, ${dataCurta(data)}, ${cliente || "mesmo cliente"}${i.cadastro != null && round2(i.cadastro) !== round2(preco) ? `. No cadastro: ${formatarMoeda(i.cadastro)}` : ""}`;
  }
  if (i.origem !== "SEM") return `${TEXTO_ORIGEM[i.origem]}${i.catalogoId ? "" : ", item fora do cadastro"}`;
  if (i.catalogoId) {
    const f = i.faltas ?? [];
    return f.length ? `Sem preço no cadastro. Falta para o preço sugerido: ${f[0].charAt(0).toLowerCase()}${f[0].slice(1)}${f.length > 1 ? ` e mais ${f.length - 1}` : ""}.` : "Sem preço no cadastro. Informe o preço.";
  }
  if (i.maisOpcoes) return `Mais de ${i.opcoes.length} itens parecidos no cadastro. Detalhe o item no pedido ou informe o preço.`;
  return i.opcoes.length ? "Item não identificado. Escolha no cadastro ou informe o preço." : "Item fora do cadastro. Informe o preço.";
}

export type TipoItemOrcar = "SERVICO" | "PRODUTO";
/** Um item do cadastro parecido com o que a pessoa disse */
export interface OpcaoItem { id: string; tipo: TipoItemOrcar; nome: string; preco: number | null; origem: OrigemPreco; /** O preço da tabela do cliente, quando o item está nela */ tabela: number | null; base: BaseDoPreco | null; /** O preço do cadastro, para comparar com o do orçamento anterior */ cadastro: number | null; /** Sem preço: o que falta informar para a formação de preço sugerir um */ faltas?: string[] }
/** Os metros de linha do kit do serviço: os do cartão, o que o kit cobre e o valor do metro a mais */
export interface MetrosDoItem { linha: number; padrao: number; valor: number }

export interface ItemOrcar {
  chave: string;
  /** As palavras da pessoa: valem quando o item não é do cadastro */
  dito: string;
  tipo: TipoItemOrcar;
  catalogoId: string | null;
  nome: string;
  quantidade: number | null;
  preco: number | null;
  origem: OrigemPreco;
  tabela: number | null;
  /** O orçamento anterior com este item (o preço só vem dele quando `origem` é ORCAMENTO) */
  base: BaseDoPreco | null;
  cadastro: number | null;
  /** Sem preço: o que falta informar para a formação de preço sugerir um */
  faltas?: string[];
  metros: MetrosDoItem | null;
  materiais: MaterialOrcamento[];
  opcoes: OpcaoItem[];
  /** O cadastro tem mais parecidos do que os de `opcoes` */
  maisOpcoes?: true;
  /** O que foi dito e não cabe em outro campo: vai na observação da linha */
  nota: string;
}

export interface FormularioOrcar {
  /** `id` vazio: fornecedor que ainda não tem cadastro de cliente */
  cliente: { id: string; nome: string };
  /** O valor do campo de cliente (com o prefixo de quem ainda não tem a etiqueta Cliente) */
  escolha: string;
  unidadeId: string;
  /** Os locais do cliente, com a alíquota de ISS de cada um */
  locais: { id: string; nome: string; iss: number }[];
  /** A alíquota sem local escolhido (a cidade do cliente ou a da empresa) */
  iss: number;
  regra: CobrancaMateriais;
  podeAlterarTabela: boolean;
  motivoTabela: string;
  itens: ItemOrcar[];
  prazo: string;
  garantiaServico: string;
  garantiaPecas: string;
  /** AAAA-MM-DD */
  validade: string;
  descricao: string;
  /** A pessoa mexeu na descrição: ela para de acompanhar os itens */
  descricaoDigitada: boolean;
  /** De qual orçamento anterior vieram prazo e garantias (null: nenhum) */
  condicoes: { id: string; codigo: string; quais: string[] } | null;
  /** A entrada, e o saldo em parcelas mensais (null: sem entrada, e a cobrança segue a regra de sempre) */
  entrada: EntradaDoCartao | null;
}

/** O que o Confirmar manda junto do selo (app/api/ia/acoes/orcar confere) */
export interface EdicaoOrcar {
  unidadeId: string | null;
  /** `chave`: o item do cartão, para a memória da empresa ligar o nome dito ao que a pessoa escolheu */
  itens: { chave?: string; tipo: TipoItemOrcar; catalogoId: string | null; descricao: string; quantidade: number; preco: number; metros: number | null; nota: string }[];
  prazo: string; garantiaServico: string; garantiaPecas: string; validade: string | null; descricao: string;
  motivoTabela: string;
  /** Não veio (cartão de antes da entrada) ou null: sem entrada */
  entrada?: EntradaDoCartao | null;
  /** O total que a pessoa viu */
  total: number;
}

export const MAX_ITENS_ORCAR = 12;
/** Os parecidos do cadastro que o cartão leva, com busca no campo. Acima disso, o item avisa (`maisOpcoes`) */
export const MAX_OPCOES_ITEM = 40;
export const LIMITE_TEXTO_ORCAR = 5000;
export const LIMITE_CONDICAO = 200;
export const PRECO_MAX = 9_999_999;
export const MOTIVO_TABELA_MIN = 5;
export const MSG_TOTAL_MUDOU = "O valor mudou depois que o cartão foi preparado. Peça o orçamento de novo.";

/* ───────── a conta ───────── */

type LinhaDaConta = Pick<ItemOrcar, "tipo" | "nome" | "quantidade" | "preco" | "metros" | "materiais">;

/**
 * A linha do serviço como o orçamento a grava. O valor do metro a mais é por linha; os metros do cartão são de cada
 * unidade ("5 m cada"), então ele entra multiplicado pela quantidade.
 */
export const camposDosMetros = (metros: MetrosDoItem | null, quantidade: number) =>
  (metros ? { metrosLinha: metros.linha, metrosPadrao: metros.padrao, valorMetroAdicional: round2(metros.valor * quantidade) } : {});

export function totaisDoCartao(itens: readonly LinhaDaConta[], regra: CobrancaMateriais, issAliquota: number): TotaisOrcamento {
  const dita = (i: LinhaDaConta) => ({ quantidade: i.quantidade ?? 0, valorUnitario: i.preco ?? 0 });
  const prep = prepararServicosComMateriais(itens.filter((i) => i.tipo === "SERVICO").map((i) => ({ descricao: i.nome, ...dita(i), materiais: i.materiais, ...camposDosMetros(i.metros, i.quantidade ?? 0) })), regra);
  return calcularOrcamento({
    servicos: prep.linhas.map((l) => ({ quantidade: l.linha.quantidade, valorUnitario: l.valor.valorUnitario, valorTotal: l.valor.valorTotal })),
    produtos: [...itens.filter((i) => i.tipo === "PRODUTO").map(dita), ...prep.pecas.map((p) => ({ quantidade: p.quantidade, valorUnitario: p.valorUnitario, valorTotal: p.valorTotal }))],
    issAliquota,
  });
}

/** O valor de um item e o que ele leva dentro: os metros a mais e o que é cobrado à parte */
export function valoresDoItem(i: ItemOrcar, regra: CobrancaMateriais): { total: number; metros: number; aParte: number } {
  if (i.tipo === "PRODUTO") return { total: totaisDoCartao([i], regra, 0).totalGeral, metros: 0, aParte: 0 };
  const { linhas: [l], pecas } = prepararServicosComMateriais([{ descricao: i.nome, quantidade: i.quantidade ?? 0, valorUnitario: i.preco ?? 0, materiais: i.materiais, ...camposDosMetros(i.metros, i.quantidade ?? 0) }], regra);
  return { total: l.valor.valorTotal, metros: l.valor.ajusteMetros, aParte: round2(pecas.reduce((s, p) => s + p.valorTotal, 0)) };
}

export const issDoCartao = (f: Pick<FormularioOrcar, "unidadeId" | "locais" | "iss">) => f.locais.find((l) => l.id === f.unidadeId)?.iss ?? f.iss;

/** A descrição da proposta: só o que está nos itens e no local. Acompanha o cartão até a pessoa escrever outra */
export function descricaoDoCartao(f: Pick<FormularioOrcar, "itens" | "locais" | "unidadeId">): string {
  const local = f.locais.find((l) => l.id === f.unidadeId)?.nome;
  const itens = f.itens.map((i) => `${i.quantidade !== null && i.quantidade !== 1 ? `${i.quantidade.toLocaleString("pt-BR")} x ` : ""}${i.nome}${i.metros && i.metros.linha !== i.metros.padrao ? `, ${i.metros.linha.toLocaleString("pt-BR")} m de linha por unidade` : ""}`);
  return `${itens.join("; ")}.${local ? ` Local: ${local}.` : ""}`.slice(0, LIMITE_TEXTO_ORCAR);
}
export const comDescricao = (f: FormularioOrcar): FormularioOrcar => (f.descricaoDigitada ? f : { ...f, descricao: descricaoDoCartao(f) });

/* ───────── a entrada ───────── */

/** A entrada e cada parcela do saldo, com a conta do orçamento. Vazio: sem entrada, sem total ou sem data */
export const planoDoCartao = (e: EntradaDoCartao | null | undefined, total: number): ParcelaPlano[] =>
  (e && total > 0 ? planoComEntrada({ total, entrada: { tipo: e.tipo, valor: e.valor }, vencimento: e.vencimento, parcelas: e.parcelas, primeiroDoSaldo: e.primeiro }) : []);

export interface FaltasEntrada { entrada?: string; dataEntrada?: string; primeiro?: string }
/** O que impede a entrada, no campo de cada coisa (null: nada) */
export function faltasDaEntrada(e: EntradaDoCartao | null | undefined, total: number): FaltasEntrada | null {
  if (!e) return null;
  const motivo = motivoDaEntrada(total, { tipo: e.tipo, valor: e.valor }, e.vencimento);
  const primeiro = !e.primeiro ? "Informe o vencimento." : e.vencimento && e.primeiro < e.vencimento ? "O saldo vence depois da entrada." : undefined;
  if (motivo === SEM_DATA_DA_ENTRADA) return { dataEntrada: motivo, ...(primeiro && { primeiro }) };
  return motivo || primeiro ? { ...(motivo && { entrada: motivo }), ...(primeiro && { primeiro }) } : null;
}

/* ───────── o que falta ───────── */

export const foraDaTabela = (i: Pick<ItemOrcar, "tabela" | "preco">) => i.tabela !== null && i.preco !== null && round2(i.preco) !== round2(i.tabela);
export const semPreco = (i: Pick<ItemOrcar, "preco">) => !(i.preco !== null && i.preco > 0 && i.preco <= PRECO_MAX);
export const semQuantidade = (i: Pick<ItemOrcar, "quantidade">) => !(i.quantidade !== null && i.quantidade > 0 && i.quantidade <= 9999);

export interface FaltasOrcar { itens: Record<string, { preco?: string; quantidade?: string }>; motivo?: string; entrada?: FaltasEntrada }
/** O que impede o Confirmar, no campo de cada coisa (null: nada) */
export function faltasDoCartao(f: FormularioOrcar): FaltasOrcar | null {
  const itens: FaltasOrcar["itens"] = {};
  for (const i of f.itens) {
    const e = { ...(semPreco(i) && { preco: "Informe o preço." }), ...(semQuantidade(i) && { quantidade: "Informe a quantidade." }) };
    if (Object.keys(e).length) itens[i.chave] = e;
  }
  const motivo = f.itens.some(foraDaTabela) && f.motivoTabela.trim().length < MOTIVO_TABELA_MIN ? "Informe o motivo da alteração do preço de tabela." : undefined;
  const entrada = faltasDaEntrada(f.entrada, totaisDoCartao(f.itens, f.regra, issDoCartao(f)).totalGeral);
  return Object.keys(itens).length || motivo || entrada ? { itens, ...(motivo && { motivo }), ...(entrada && { entrada }) } : null;
}

/** As escolhas do cartão para o Confirmar; null quando falta algo */
export function montarEdicaoOrcar(f: FormularioOrcar): EdicaoOrcar | null {
  if (!f.itens.length || faltasDoCartao(f)) return null;
  return {
    unidadeId: f.unidadeId || null,
    itens: f.itens.map((i) => ({ chave: i.chave, tipo: i.tipo, catalogoId: i.catalogoId, descricao: i.nome.slice(0, 200), quantidade: i.quantidade!, preco: i.preco!, metros: i.metros?.linha ?? null, nota: i.nota })),
    prazo: f.prazo.trim(), garantiaServico: f.garantiaServico.trim(), garantiaPecas: f.garantiaPecas.trim(), validade: f.validade || null, descricao: f.descricao.trim(),
    motivoTabela: f.itens.some(foraDaTabela) ? f.motivoTabela.trim() : "",
    ...(f.entrada && { entrada: f.entrada }),
    total: totaisDoCartao(f.itens, f.regra, issDoCartao(f)).totalGeral,
  };
}

/** O item trocado por outro do cadastro, ou pelas palavras da pessoa (null). Preço dito na conversa fica */
export function comOpcao(i: ItemOrcar, o: OpcaoItem | null, podeAlterarTabela: boolean): ItemOrcar {
  const dito = i.origem === "DITO" || i.origem === "DIGITADO";
  const daPessoa = dito && !(o?.tabela != null && !podeAlterarTabela);
  return {
    ...i, catalogoId: o?.id ?? null, nome: o?.nome ?? i.dito, tipo: o?.tipo ?? i.tipo, tabela: o?.tabela ?? null, base: o?.base ?? null, cadastro: o?.cadastro ?? null, faltas: o?.faltas, metros: null, materiais: [],
    ...(daPessoa ? {} : { preco: o?.preco ?? null, origem: o?.origem ?? "SEM" as const }),
  };
}

/** O resumo do item numa linha: vai ao modelo, ao histórico e ao cartão de quem está sem o formulário */
export function linhaDoItem(i: Pick<ItemOrcar, "nome" | "quantidade" | "preco" | "metros">): string {
  const valor = i.preco === null ? "sem preço" : formatarMoeda(i.preco);
  return `${i.nome}${i.metros && i.metros.linha !== i.metros.padrao ? ` (${i.metros.linha.toLocaleString("pt-BR")} m de linha)` : ""}: ${i.quantidade === 1 ? valor : `${(i.quantidade ?? 0).toLocaleString("pt-BR")} x ${valor}`}`;
}

/* ───────── o que veio do servidor ou da conversa guardada ───────── */

type Obj = Record<string, unknown>;
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 100) : null);
const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const lista = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is Obj => !!x && typeof x === "object").slice(0, max) : []);
const tipoDe = (v: unknown): TipoItemOrcar => (v === "PRODUTO" ? "PRODUTO" : "SERVICO");
const origemDe = (v: unknown): OrigemPreco => (ORIGENS_PRECO.includes(v as OrigemPreco) ? v as OrigemPreco : "SEM");

function baseValida(v: unknown): BaseDoPreco | null {
  const b = v as Obj | null | undefined, preco = numero(b?.preco);
  return b && id(b.id) && texto(b.codigo, 40) && /^\d{4}-\d{2}-\d{2}$/.test(String(b.data)) && preco !== null ? { id: id(b.id)!, codigo: texto(b.codigo, 40), data: String(b.data), cliente: texto(b.cliente, 200), preco } : null;
}

const faltasDoPreco = (v: unknown) => { const faltas = Array.isArray(v) ? v.slice(0, 50).flatMap((x) => texto(x, 200) || []) : []; return faltas.length ? { faltas } : {}; };

/** O material sem o custo: o cartão só precisa do que entra na conta do cliente */
export function materiaisDoCartao(v: unknown): MaterialOrcamento[] {
  return lista(v, 200).flatMap((m) => {
    const quantidade = numero(m.quantidade), quantidadePadrao = numero(m.quantidadePadrao), valorVendaUnit = numero(m.valorVendaUnit);
    if (quantidade === null || quantidadePadrao === null || valorVendaUnit === null || !texto(m.descricao, 300)) return [];
    return [{
      produtoId: id(m.produtoId), descricao: texto(m.descricao, 300), unidade: texto(m.unidade, 20) || "un", comportamento: m.comportamento === "VENDA_A_PARTE" ? "VENDA_A_PARTE" : "INCLUSO_NO_SERVICO",
      quantidade, quantidadePadrao, valorVendaUnit, origem: m.origem === "KIT" ? "KIT" : "SOLTO",
      // Quanto uma unidade do serviço usa: a conta multiplica pela quantidade do cartão
      ...(numero(m.quantidadePorUnidade) !== null && { quantidadePorUnidade: numero(m.quantidadePorUnidade) }),
      ...(m.escalaComprimento === true && { escalaComprimento: true, arredondaCima: m.arredondaCima === true, quantidadePorMetro: numero(m.quantidadePorMetro), alteradoMao: false }),
    } as MaterialOrcamento];
  });
}
export function metrosDoCartao(v: unknown, linha?: number | null): MetrosDoItem | null {
  const m = v as Obj | null | undefined;
  const padrao = numero(m?.padrao ?? m?.metrosPadrao);
  return m && padrao ? { padrao, valor: numero(m.valor ?? m.valorMetroAdicional) ?? 0, linha: linha ?? numero(m.linha) ?? padrao } : null;
}

function entradaValida(v: unknown): EntradaDoCartao | null {
  const e = v as Obj | null | undefined, valor = numero(e?.valor), parcelas = numero(e?.parcelas);
  const dia = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : "");
  return e && typeof e === "object" && valor !== null && parcelas !== null && parcelas >= 1 && parcelas < MAX_PARCELAS
    ? { tipo: e.tipo === "VALOR" ? "VALOR" : "PERCENTUAL", valor, vencimento: dia(e.vencimento), parcelas: Math.trunc(parcelas), primeiro: dia(e.primeiro) } : null;
}

export function orcarValido(v: unknown): FormularioOrcar | null {
  const f = v as Obj | null;
  const c = f?.cliente as Obj | undefined;
  const escolha = id(f?.escolha);
  if (!f || typeof f !== "object" || !c || typeof c !== "object" || !escolha) return null;
  const itens = lista(f.itens, MAX_ITENS_ORCAR).flatMap((i): ItemOrcar[] => {
    const nome = texto(i.nome, 200), chave = id(i.chave);
    if (!nome || !chave) return [];
    return [{
      chave, nome, dito: texto(i.dito, 200) || nome, tipo: tipoDe(i.tipo), catalogoId: id(i.catalogoId), quantidade: numero(i.quantidade), preco: numero(i.preco), origem: origemDe(i.origem), tabela: numero(i.tabela), base: baseValida(i.base), cadastro: numero(i.cadastro), ...faltasDoPreco(i.faltas),
      ...(i.maisOpcoes === true && { maisOpcoes: true as const }), nota: texto(i.nota, 200), metros: metrosDoCartao(i.metros), materiais: materiaisDoCartao(i.materiais),
      opcoes: lista(i.opcoes, MAX_OPCOES_ITEM).flatMap((o) => (id(o.id) && texto(o.nome, 200) ? [{ id: id(o.id)!, tipo: tipoDe(o.tipo), nome: texto(o.nome, 200), preco: numero(o.preco), origem: origemDe(o.origem), tabela: numero(o.tabela), base: baseValida(o.base), cadastro: numero(o.cadastro), ...faltasDoPreco(o.faltas) }] : [])),
    }];
  });
  if (!itens.length) return null;
  const cond = f.condicoes as Obj | null | undefined;
  return {
    cliente: { id: texto(c.id, 100), nome: texto(c.nome, 200) }, escolha, unidadeId: texto(f.unidadeId, 100),
    locais: lista(f.locais, 200).flatMap((l) => (id(l.id) ? [{ id: id(l.id)!, nome: texto(l.nome, 200), iss: numero(l.iss) ?? 0 }] : [])), iss: numero(f.iss) ?? 0,
    regra: regraDeCobranca(f.regra), podeAlterarTabela: f.podeAlterarTabela === true, motivoTabela: texto(f.motivoTabela, 300), itens,
    prazo: texto(f.prazo, LIMITE_CONDICAO), garantiaServico: texto(f.garantiaServico, LIMITE_CONDICAO), garantiaPecas: texto(f.garantiaPecas, LIMITE_CONDICAO),
    validade: /^\d{4}-\d{2}-\d{2}$/.test(String(f.validade)) ? String(f.validade) : "", descricao: texto(f.descricao, LIMITE_TEXTO_ORCAR), descricaoDigitada: f.descricaoDigitada !== false,
    condicoes: cond && id(cond.id) && texto(cond.codigo, 40) && Array.isArray(cond.quais) ? { id: id(cond.id)!, codigo: texto(cond.codigo, 40), quais: cond.quais.filter((x): x is string => typeof x === "string").slice(0, 3).map((x) => x.slice(0, 40)) } : null,
    entrada: entradaValida(f.entrada),
  };
}
