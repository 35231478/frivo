/**
 * Estoque — regras PURAS (sem banco): como cada operação vira um lançamento no razão, a situação do
 * saldo (negativo / abaixo do mínimo) e a validação do lançamento manual.
 *
 * O razão (movimentacoes_estoque) guarda `quantidade` COM SINAL: + entra, − sai. O saldo do produto
 * é a soma do razão (o campo `saldo` do produto é só um cache, atualizado na mesma transação).
 */
import { z } from "zod";

export type TipoMov = "ENTRADA" | "SAIDA" | "AJUSTE" | "DEVOLUCAO" | "RESERVA";
/** ENTRADA_MANUAL (ES-03, varredura 16/12): a entrada lançada à mão; antes ia como COMPRA (os antigos continuam assim) */
export type OrigemMov = "COMPRA" | "OS" | "AJUSTE" | "INVENTARIO" | "ENTRADA_MANUAL";
/**
 * O que se quer fazer. AJUSTE e INVENTARIO informam o saldo FINAL; os outros, a quantidade. RESERVA (E4.1, separação
 * para a OS) subtrai como a saída; ESTORNO_RESERVA (separação desfeita) devolve ao disponível — também fica no razão
 * como RESERVA, com sinal +: a soma das RESERVAs de uma OS é o que está separado para ela. ESTORNO_SAIDA (E4.2, consumo
 * desfeito) idem para a SAIDA: fica no razão como SAIDA com sinal +. DEVOLUCAO (E4.3, a sobra separada que volta ao
 * estoque) soma; ESTORNO_DEVOLUCAO (devolução desfeita) é DEVOLUCAO com sinal −.
 */
export type Operacao = "ENTRADA" | "SAIDA" | "ESTORNO_SAIDA" | "DEVOLUCAO" | "ESTORNO_DEVOLUCAO" | "RESERVA" | "ESTORNO_RESERVA" | "AJUSTE" | "INVENTARIO" | "DIFERENCA_CONTAGEM"
  /** Lacunas de Compras e Estoque: o custo médio passa a ser o informado (quantidade não muda; lançamento com 0) */
  | "CUSTO_MEDIO"
  /** Lacunas de Compras e Estoque: devolução ao fornecedor do que entrou pela compra (saída pelo custo da compra) */
  | "DEVOLUCAO_COMPRA";

export const CASAS = 3;
export const arred = (n: number) => Math.round(n * 10 ** CASAS) / 10 ** CASAS;

/**
 * O valor do que a empresa tem (disponível + reservado, sem negativo) pelo custo médio, em centavos inteiros. A soma é
 * arredondada antes de multiplicar: 68,648 + 1,35 kg é 69,998, e reservar não tira um centavo do estoque.
 */
export const valorEmEstoque = (disponivel: number, reservado: number, medio: number | null | undefined): number | null =>
  medio == null ? null : Math.round(Number((Math.max(0, arred(disponivel + reservado)) * medio * 100).toFixed(4))) / 100;

/** Rótulo de tela do tipo (o extrato). RESERVA é o movimento da separação para a OS: na tela, "Separação" (o dado gravado segue RESERVA) */
export const LABEL_TIPO: Record<TipoMov, string> = { ENTRADA: "Entrada", SAIDA: "Saída", AJUSTE: "Ajuste", DEVOLUCAO: "Devolução", RESERVA: "Separação" };
/** No histórico entra também a transferência entre locais, que mora em tabela própria (lib/estoque/transferencias-server) */
export type TipoExtrato = TipoMov | "TRANSFERENCIA";
export const LABEL_TIPO_EXTRATO: Record<TipoExtrato, string> = { ...LABEL_TIPO, TRANSFERENCIA: "Transferência" };
export const LABEL_ORIGEM: Record<OrigemMov, string> = { COMPRA: "Compra", ENTRADA_MANUAL: "Entrada manual", OS: "Ordem de serviço", AJUSTE: "Ajuste manual", INVENTARIO: "Inventário" };

/**
 * QA-38: a venda de produto sem OS (lib/estoque/venda-server) é uma SAIDA reconhecida pelo ref_id com este prefixo, sem
 * valor novo no enum do banco. No extrato ela aparece e se filtra como "Venda".
 */
export const PREFIXO_VENDA = "venda:";
/**
 * O custo que a planilha de saldo deu ao produto que não tinha nenhum: o lançamento que o trouxe leva este prefixo e o id
 * do lote da importação. Desfazer a importação tira o custo e a marca (lib/importacao/lotes); a quantidade fica.
 */
export const PREFIXO_SALDO_INICIAL = "saldo-inicial:";
export type OrigemExtrato = OrigemMov | "VENDA" | "SALDO_INICIAL";
export const LABEL_ORIGEM_EXTRATO: Record<OrigemExtrato, string> = { ...LABEL_ORIGEM, VENDA: "Venda", SALDO_INICIAL: "Saldo inicial" };
export const origemNoExtrato = (m: { origem: OrigemMov; refId?: string | null }): OrigemExtrato =>
  m.refId?.startsWith(PREFIXO_VENDA) ? "VENDA" : m.refId?.startsWith(PREFIXO_SALDO_INICIAL) ? "SALDO_INICIAL" : m.origem;
/** Quem importou e quando, na linha do histórico que trouxe o custo. O valor, só para quem vê custo */
export const textoSaldoInicial = (m: { custoUnitario: number | null; usuario: string | null; quando: string }, veCusto: boolean) =>
  `Custo médio${veCusto && m.custoUnitario !== null ? ` de ${m.custoUnitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 })}` : ""}, importado${m.usuario ? ` por ${m.usuario}` : ""} em ${m.quando}.`;

/**
 * As entradas que servem de referência de preço ("Última compra" do pedido e o histórico da sugestão de compra): a
 * compra pela NF e a entrada manual com custo — esta, antes do ES-03, era gravada como COMPRA e já contava.
 */
export const ORIGENS_ENTRADA_COM_PRECO: readonly OrigemMov[] = ["COMPRA", "ENTRADA_MANUAL"];

/**
 * Lançamento que a operação gera, dado o saldo atual:
 *  - ENTRADA / DEVOLUCAO somam a quantidade; SAIDA / RESERVA subtraem;
 *  - AJUSTE / INVENTARIO levam o saldo ao valor informado: o lançamento é a DIFERENÇA (pode ser 0
 *    no inventário — a contagem que confirma o saldo também fica registrada);
 *  - DIFERENCA_CONTAGEM lança a diferença informada (com sinal, nunca 0).
 */
export function calcularMovimento(op: Operacao, saldoAtual: number, valor: number): { tipo: TipoMov; origem: OrigemMov; delta: number } {
  const v = arred(valor);
  switch (op) {
    case "ENTRADA": return { tipo: "ENTRADA", origem: "COMPRA", delta: v };
    case "DEVOLUCAO": return { tipo: "DEVOLUCAO", origem: "OS", delta: v };
    case "ESTORNO_DEVOLUCAO": return { tipo: "DEVOLUCAO", origem: "OS", delta: -v };
    case "SAIDA": return { tipo: "SAIDA", origem: "OS", delta: -v };
    case "ESTORNO_SAIDA": return { tipo: "SAIDA", origem: "OS", delta: v };
    case "RESERVA": return { tipo: "RESERVA", origem: "OS", delta: -v };
    case "ESTORNO_RESERVA": return { tipo: "RESERVA", origem: "OS", delta: v };
    case "AJUSTE": return { tipo: "AJUSTE", origem: "AJUSTE", delta: arred(v - saldoAtual) };
    case "INVENTARIO": return { tipo: "AJUSTE", origem: "INVENTARIO", delta: arred(v - saldoAtual) };
    // Contagem de estoque aprovada (lib/estoque/contagem): a DIFERENÇA contado − sistema (com sinal), lançada sobre o
    // saldo de agora — o que entrou e saiu depois da contagem continua valendo
    case "DIFERENCA_CONTAGEM": return { tipo: "AJUSTE", origem: "INVENTARIO", delta: v };
    // O custo médio passa a ser o informado: fica no razão como um ajuste de quantidade 0, com o custo novo
    case "CUSTO_MEDIO": return { tipo: "AJUSTE", origem: "AJUSTE", delta: 0 };
    // Devolução ao fornecedor: sai do saldo pela origem Compra (o custo da compra desfaz a média; ver custoMedioMovel)
    case "DEVOLUCAO_COMPRA": return { tipo: "SAIDA", origem: "COMPRA", delta: -v };
  }
}

/**
 * A situação do saldo, da mais grave para a mais branda — a mesma em toda tela que mostra estoque:
 *  - "negativo": saldo < 0 (permitido, não bloqueia, mas é inconsistência a conferir);
 *  - "zerado":   saldo 0 — SEM ESTOQUE, tenha ou não mínimo cadastrado. Antes, saldo 0 sem mínimo
 *                aparecia como "OK", o que escondia justamente o produto que acabou;
 *  - "abaixo":   saldo > 0 e ≤ estoque mínimo (no mínimo ou abaixo: hora de repor);
 *  - "ok":       com saldo (acima do mínimo, ou sem mínimo cadastrado).
 */
export type Situacao = "negativo" | "zerado" | "abaixo" | "ok";
export const SITUACOES_ESTOQUE: readonly Situacao[] = ["negativo", "zerado", "abaixo", "ok"];
export const ROTULO_SITUACAO_ESTOQUE: Record<Situacao, string> = {
  negativo: "Saldo negativo", zerado: "Sem estoque", abaixo: "Abaixo do mínimo", ok: "Em estoque",
};
export function situacaoEstoque(saldo: number, minimo: number | null | undefined): Situacao {
  const s = arred(saldo); // o saldo é decimal de até 3 casas: 0,0000001 de sobra de conta é zero
  if (s < 0) return "negativo";
  if (s === 0) return "zerado";
  if (minimo != null && s <= minimo) return "abaixo";
  return "ok";
}

/**
 * O aviso do topo da lista: uma frase por situação que pede atenção, da mais grave para a mais branda,
 * cada uma levando ao filtro dela. Sem nada a avisar, lista vazia (o aviso não aparece).
 */
export function avisosEstoque(a: { semEstoque: number; abaixo: number; negativo: number }) {
  const produtos = (n: number) => `${n} ${n === 1 ? "produto" : "produtos"}`;
  return ([
    ["negativo", a.negativo, `${produtos(a.negativo)} com saldo negativo`],
    ["zerado", a.semEstoque, `${produtos(a.semEstoque)} sem estoque`],
    ["abaixo", a.abaixo, `${produtos(a.abaixo)} abaixo do mínimo`],
  ] as const).filter(([, n]) => n > 0).map(([situacao, , texto]) => ({ situacao, texto, href: `/estoque?situacao=${situacao}` }));
}

/** 1234.5 → "1.234,5" (até 3 casas, sem zeros sobrando) */
export const formatarQtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: CASAS });
/** Quantidade do razão com sinal: "+10", "−3,5" */
export const formatarDelta = (n: number) => (n > 0 ? `+${formatarQtd(n)}` : n < 0 ? `−${formatarQtd(-n)}` : "0");

export function avisoSaldo(saldo: number, unidade = "") {
  return saldo < 0 ? `Atenção: o saldo ficou negativo (${formatarQtd(saldo)}${unidade ? ` ${unidade}` : ""}). O lançamento foi feito; confira as entradas.` : null;
}

/* ───────── Custo médio (ANOTAÇÕES 02/12) ───────── */
/** Uma ENTRADA do razão que tem custo, na ordem em que entrou: quantidade (> 0), custo por unidade e o saldo logo depois. */
export interface EntradaComCusto {
  quantidade: number; custoUnitario: number; saldoApos: number;
  /** Ajuste de custo médio: o médio passa a ser `custoUnitario`, sem mexer na quantidade */
  redefine?: boolean;
  /** O separado para OS naquele momento: já saiu do saldo, mas ainda é da empresa, pelo custo médio */
  separado?: number;
}

/**
 * CUSTO MÉDIO PONDERADO MÓVEL (o do estoque nas empresas e no ERP), por unidade do produto, a partir das ENTRADAS com
 * custo (compra pela NF, entrada manual com custo, planilha de estoque com custo), na ordem do razão:
 *  - a cada entrada com custo, o custo médio passa a ser a média entre o que JÁ estava no estoque (o saldo de antes,
 *    pelo custo médio de antes) e o que entrou (pelo custo da entrada):
 *        novo = (saldo antes × médio antes + quantidade × custo) ÷ (saldo antes + quantidade);
 *  - saída, reserva, devolução, ajuste e inventário NÃO mudam o custo médio (saem/voltam pelo próprio médio);
 *  - saldo de antes zero ou negativo: o médio recomeça no custo da entrada (não há o que ponderar);
 *  - o que estava no estoque antes da PRIMEIRA entrada com custo não tem custo conhecido: não entra na média;
 *  - nenhuma entrada com custo: null (a tela mostra "—");
 *  - AJUSTE DE CUSTO MÉDIO (`redefine`): o médio passa a ser o informado, sem mexer na quantidade;
 *  - DEVOLUÇÃO AO FORNECEDOR (quantidade negativa, pelo custo da compra): desfaz a entrada na média,
 *        novo = (saldo antes × médio antes − devolvido × custo) ÷ saldo depois
 *    (saldo depois zero ou negativo, ou médio novo negativo: o médio fica como estava).
 * O saldo de antes vem do próprio razão (saldo depois − quantidade), mais o SEPARADO para OS naquele momento: ele vale pelo
 * custo médio no valor do estoque, então pesa na média. Arredondado a 4 casas (a do custo unitário).
 */
export function custoMedioMovel(entradas: readonly EntradaComCusto[]): number | null {
  let medio: number | null = null;
  for (const e of entradas) {
    if (!(e.custoUnitario >= 0) || !Number.isFinite(e.custoUnitario)) continue;
    if (e.redefine) { medio = e.custoUnitario; continue; }
    const apos = e.saldoApos + (e.separado ?? 0);
    if (e.quantidade < 0) {
      if (medio == null) continue;
      const antes = arred(apos - e.quantidade), depois = arred(apos);
      if (!(antes > 0) || !(depois > 0)) continue;
      const novo: number = (antes * medio + e.quantidade * e.custoUnitario) / depois;
      if (novo >= 0) medio = novo;
      continue;
    }
    if (!(e.quantidade > 0)) continue;
    const antes: number = medio == null ? 0 : Math.max(0, arred(apos - e.quantidade));
    medio = (antes * (medio ?? 0) + e.quantidade * e.custoUnitario) / (antes + e.quantidade);
  }
  return medio == null ? null : Math.round(medio * 10_000) / 10_000;
}

/**
 * Origem da operação quando é lançamento MANUAL (tela): a saída avulsa (perda/uso) não é de OS, é ajuste manual; a
 * entrada ("Chegou material") não é compra pela NF, é entrada manual (ES-03, varredura 16/12). O ajuste já é AJUSTE.
 */
export const origemManual = (op: Operacao): OrigemMov | undefined =>
  op === "SAIDA" ? "AJUSTE" : op === "ENTRADA" ? "ENTRADA_MANUAL" : undefined;

/* ───────── Lançamento manual (tela) ───────── */
/** Número vindo da tela: aceita "2,5" e "1.234,5"; string vazia = ausente */
export const numeroBr = (msg: string) => z.preprocess((v) => {
  if (typeof v === "string") { const t = v.trim().replace(/\./g, (m, i, s) => (s.includes(",") ? "" : m)).replace(",", "."); return t === "" ? undefined : Number(t); }
  return v;
}, z.number({ required_error: msg, invalid_type_error: msg }).finite(msg));
const numero = numeroBr;
export const temAteTresCasas = (n: number) => Math.abs(n * 10 ** CASAS - Math.round(n * 10 ** CASAS)) < 1e-6;
const casas = temAteTresCasas;
const MAX = 1_000_000_000;
const obs = z.string().trim().max(500, "Observação: no máximo 500 caracteres.");

export const lancamentoManualSchema = z.discriminatedUnion("operacao", [
  z.object({
    operacao: z.literal("ENTRADA"),
    quantidade: numero("Informe a quantidade.").refine((n) => n > 0, "A quantidade precisa ser maior que zero.").refine((n) => n < MAX, "Quantidade grande demais.").refine(casas, "Use no máximo 3 casas decimais."),
    custoUnitario: numero("Custo inválido. Confira o campo.").refine((n) => n >= 0, "O custo não pode ser negativo. Informe zero ou mais.").optional(),
    observacao: obs.optional(),
  }).strict(),
  z.object({
    operacao: z.literal("SAIDA"),
    quantidade: numero("Informe a quantidade.").refine((n) => n > 0, "A quantidade precisa ser maior que zero.").refine((n) => n < MAX, "Quantidade grande demais.").refine(casas, "Use no máximo 3 casas decimais."),
    observacao: z.string({ required_error: "Saída exige o motivo (observação)." }).trim().max(500, "Observação: no máximo 500 caracteres.").min(3, "Saída exige o motivo (observação)."),
  }).strict(),
  z.object({
    operacao: z.literal("AJUSTE"),
    novoSaldo: numero("Informe o saldo correto.").refine((n) => n >= 0, "O saldo correto não pode ser negativo. Informe zero ou mais.").refine((n) => n < MAX, "Valor grande demais.").refine(casas, "Use no máximo 3 casas decimais."),
    observacao: z.string({ required_error: "Ajuste exige o motivo (observação)." }).trim().max(500, "Observação: no máximo 500 caracteres.").min(3, "Ajuste exige o motivo (observação)."),
  }).strict(),
  // Ajuste de custo médio: o custo médio passa a ser o informado (quem pode ver custo de compra; a rota confere)
  z.object({
    operacao: z.literal("CUSTO_MEDIO"),
    custoMedio: numero("Informe o custo médio.").refine((n) => n >= 0, "O custo médio não pode ser negativo. Informe zero ou mais.").refine((n) => n < MAX, "Valor grande demais."),
    observacao: z.string({ required_error: "Ajuste de custo médio exige o motivo." }).trim().max(500, "Observação: no máximo 500 caracteres.").min(3, "Ajuste de custo médio exige o motivo."),
  }).strict(),
]);
export type LancamentoManual = z.infer<typeof lancamentoManualSchema>;

/**
 * Valor que vai para calcularMovimento (quantidade, ou o saldo final). ES-5 (decidido 07/12): Ajuste e Inventário
 * viram um só; o lançamento manual corrige o saldo só pelo Ajuste (o contado vai em "Saldo correto"). A operação
 * INVENTARIO continua no razão para as Contagens e o saldo inicial da implantação.
 */
export const valorDoLancamento = (l: LancamentoManual) =>
  l.operacao === "ENTRADA" || l.operacao === "SAIDA" ? l.quantidade : l.operacao === "AJUSTE" ? l.novoSaldo : 0;

export function mensagemLancamento(e: z.ZodError) {
  const i = e.issues[0];
  if (!i) return "Dados inválidos. Confira os campos e tente de novo.";
  if (i.code === "unrecognized_keys") return `Campo não permitido: ${i.keys.join(", ")}.`;
  if (i.code === "invalid_union_discriminator") return "Escolha entrada, saída, ajuste ou custo médio.";
  if (i.path.length === 0) return "Dados inválidos. Confira os campos e tente de novo.";
  return i.message;
}
