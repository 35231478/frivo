/**
 * Forma de pagamento do orçamento: uma opção da lista (climatização / corporativo) ou "Outro" com
 * texto livre. O que vai para o banco e para o documento é o TEXTO (campo `formaPagamento`, o mesmo
 * de sempre): orçamento antigo com texto livre abre como "Outro", com o texto dele.
 */

export interface OpcaoPagamento {
  valor: string;
  rotulo: string;
  /** Pede o número de parcelas (2x a 12x) */
  parcelas?: boolean;
}

export const FORMAS_PAGAMENTO: readonly OpcaoPagamento[] = [
  { valor: "A_VISTA", rotulo: "À vista" },
  { valor: "PIX", rotulo: "PIX" },
  { valor: "BOLETO_A_VISTA", rotulo: "Boleto à vista" },
  { valor: "TRANSFERENCIA", rotulo: "Transferência / TED" },
  { valor: "CARTAO_CREDITO", rotulo: "Cartão de crédito" },
  { valor: "CARTAO_PARCELADO", rotulo: "Cartão de crédito parcelado", parcelas: true },
  { valor: "PARCELADO_BOLETO", rotulo: "Parcelado no boleto", parcelas: true },
  { valor: "ENTRADA_SALDO", rotulo: "Entrada + saldo na entrega/conclusão" },
  { valor: "FATURADO_30", rotulo: "Faturado 30 dias" },
  { valor: "PRAZO_30_60_90", rotulo: "30/60/90 dias" },
  { valor: "CONFORME_CONTRATO", rotulo: "Conforme contrato" },
];

export const OPCAO_OUTRO = "OUTRO";
export const PARCELAS_MIN = 2;
export const PARCELAS_MAX = 12;
export const PARCELAS_PADRAO = 3;
export const FORMA_PAGAMENTO_MAX = 200;

export interface EscolhaPagamento {
  /** "" = não informado; um valor de FORMAS_PAGAMENTO; ou OPCAO_OUTRO */
  opcao: string;
  parcelas: number;
  outro: string;
}

const parcelasValidas = (n: unknown) => {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) ? Math.min(PARCELAS_MAX, Math.max(PARCELAS_MIN, v)) : PARCELAS_PADRAO;
};

/** O texto que vai para o banco/documento ("" = não informado). */
export function textoFormaPagamento(e: EscolhaPagamento): string {
  if (!e.opcao) return "";
  if (e.opcao === OPCAO_OUTRO) return e.outro.replace(/\s+/g, " ").trim().slice(0, FORMA_PAGAMENTO_MAX);
  const op = FORMAS_PAGAMENTO.find((o) => o.valor === e.opcao);
  if (!op) return "";
  return op.parcelas ? `${op.rotulo} em ${parcelasValidas(e.parcelas)}x` : op.rotulo;
}

/** Lê o texto gravado de volta para a escolha (o contrário de textoFormaPagamento). */
export function lerFormaPagamento(texto: string | null | undefined): EscolhaPagamento {
  const t = (texto ?? "").trim();
  if (!t) return { opcao: "", parcelas: PARCELAS_PADRAO, outro: "" };
  const chave = t.toLocaleLowerCase("pt-BR");
  for (const op of FORMAS_PAGAMENTO) {
    const rotulo = op.rotulo.toLocaleLowerCase("pt-BR");
    if (!op.parcelas && chave === rotulo) return { opcao: op.valor, parcelas: PARCELAS_PADRAO, outro: "" };
    if (op.parcelas) {
      const m = new RegExp(`^${rotulo.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")} em (\\d{1,2})x$`).exec(chave);
      if (m && Number(m[1]) >= PARCELAS_MIN && Number(m[1]) <= PARCELAS_MAX) return { opcao: op.valor, parcelas: Number(m[1]), outro: "" };
    }
  }
  // Texto livre (de antes da lista, ou digitado em "Outro")
  return { opcao: OPCAO_OUTRO, parcelas: PARCELAS_PADRAO, outro: t };
}

/** "Entrada + saldo na entrega/conclusão": a forma que pede a Entrada do pagamento (valor, data e parcelas do saldo) */
export const formaPedeEntrada = (texto: string | null | undefined): boolean => lerFormaPagamento(texto).opcao === "ENTRADA_SALDO";

const PARCELADO_BOLETO = "PARCELADO_BOLETO";

/** A forma "Parcelado no boleto em Nx" manda na Condição de pagamento; as outras não dizem em quantas a cobrança sai (null) */
export function parcelasDaForma(texto: string | null | undefined): number | null {
  const e = lerFormaPagamento(texto);
  return e.opcao === PARCELADO_BOLETO ? e.parcelas : null;
}

/**
 * A Condição de pagamento mudou: o "Parcelado no boleto" acompanha, para o documento do cliente e a cobrança dizerem o
 * mesmo número. À vista vira "Boleto à vista"; acima de 12x (fora da lista) vira texto. As outras formas ficam como estão.
 */
export function formaComParcelas(texto: string, parcelas: number): string {
  if (parcelasDaForma(texto) === null) return texto;
  if (parcelas < PARCELAS_MIN) return textoFormaPagamento({ opcao: "BOLETO_A_VISTA", parcelas: PARCELAS_PADRAO, outro: "" });
  if (parcelas > PARCELAS_MAX) return `Parcelado no boleto em ${parcelas}x`;
  return textoFormaPagamento({ opcao: PARCELADO_BOLETO, parcelas, outro: "" });
}

/** As formas em que um recebimento é registrado (o enum FormaPagamento do financeiro) */
export type FormaRecebimento = "BOLETO" | "PIX" | "TRANSFERENCIA" | "DINHEIRO" | "CARTAO" | "CHEQUE";

/** Opção do orçamento → forma do recebimento. As que não dizem o meio (à vista, 30 dias, conforme contrato) ficam de fora */
const RECEBIMENTO_DA_OPCAO: Record<string, FormaRecebimento> = {
  PIX: "PIX", BOLETO_A_VISTA: "BOLETO", PARCELADO_BOLETO: "BOLETO", TRANSFERENCIA: "TRANSFERENCIA",
  CARTAO_CREDITO: "CARTAO", CARTAO_PARCELADO: "CARTAO",
};

/** Texto livre ("Outro"): a palavra do meio de pagamento, quando é UMA só ("PIX na entrega" = PIX; "PIX ou boleto" = nenhuma) */
const PALAVRAS: [FormaRecebimento, RegExp][] = [
  ["PIX", /\bpix\b/], ["BOLETO", /\bboletos?\b/], ["TRANSFERENCIA", /\b(transferencia|ted|doc)\b/],
  ["CARTAO", /\bcartao\b|\bcartoes\b/], ["DINHEIRO", /\b(dinheiro|especie)\b/], ["CHEQUE", /\bcheques?\b/],
];

/**
 * QA-65: a forma do RECEBIMENTO que a forma de pagamento do orçamento indica (PIX, boleto, cartão...). null quando o
 * texto não diz o meio ("À vista", "30/60/90 dias") ou diz mais de um: aí quem informa o recebimento escolhe.
 */
export function formaRecebimentoDoOrcamento(texto: string | null | undefined): FormaRecebimento | null {
  const e = lerFormaPagamento(texto);
  if (!e.opcao) return null;
  if (e.opcao !== OPCAO_OUTRO) return RECEBIMENTO_DA_OPCAO[e.opcao] ?? null;
  const t = e.outro.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const achadas = PALAVRAS.filter(([, re]) => re.test(t)).map(([f]) => f);
  return achadas.length === 1 ? achadas[0] : null;
}
