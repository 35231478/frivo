/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6): regras puras do cadastro em passos, como no Conta Azul.
 * A tela e o servidor (lib/cadastros/especificos.ts) usam as MESMAS funções.
 *
 *  1. Escolha o tipo de conta;
 *  2. Preencha os dados, conforme o tipo;
 *  3. Informe o saldo: o início dos lançamentos no Frivo e o saldo final da conta no dia anterior.
 *
 * A conta antiga fica sem tipo (célula vazia) até alguém editar: nada é gravado sozinho. Quem edita escolhe o tipo e
 * preenche o que falta.
 */

export const TIPOS_PRINCIPAIS = ["CORRENTE", "CAIXINHA", "CARTAO_CREDITO"] as const;
export const OUTROS_TIPOS = ["INVESTIMENTO", "POUPANCA", "RECEBIMENTO", "APLICACAO_AUTOMATICA", "OUTRAS"] as const;
export const TIPOS_CONTA = [...TIPOS_PRINCIPAIS, ...OUTROS_TIPOS] as const;
export type TipoConta = (typeof TIPOS_CONTA)[number];

export const ROTULO_TIPO_CONTA: Record<TipoConta, string> = {
  CORRENTE: "Conta corrente", CAIXINHA: "Conta Caixinha", CARTAO_CREDITO: "Cartão de crédito",
  INVESTIMENTO: "Investimento", POUPANCA: "Conta poupança", RECEBIMENTO: "Conta recebimento",
  APLICACAO_AUTOMATICA: "Aplicação automática", OUTRAS: "Outras contas",
};

export const ehTipoConta = (v: unknown): v is TipoConta => typeof v === "string" && (TIPOS_CONTA as readonly string[]).includes(v);
export const rotuloTipoConta = (v: unknown) => (ehTipoConta(v) ? ROTULO_TIPO_CONTA[v] : "");

export const MODALIDADES = ["PJ", "PF"] as const;
export type Modalidade = (typeof MODALIDADES)[number];
export const ROTULO_MODALIDADE: Record<Modalidade, string> = { PJ: "Conta empresarial PJ", PF: "Conta pessoal PF" };

export const BANDEIRAS = ["Visa", "Mastercard", "Elo", "American Express", "Hipercard", "Outra"] as const;

/** O nome do campo "Nome" em cada tipo, como no Conta Azul */
export const ROTULO_NOME: Partial<Record<TipoConta, string>> = { CAIXINHA: "Nome da conta caixinha", CARTAO_CREDITO: "Nome do cartão" };
export const rotuloNome = (t: TipoConta | null | undefined) => (t && ROTULO_NOME[t]) || "Nome da conta";

/** Os dados que cada tipo pede no passo 2 (além do nome); o banco é opcional nos "outros tipos" */
export const CAMPOS_DO_TIPO: Record<TipoConta, readonly string[]> = {
  CORRENTE: ["codigoBanco", "agencia", "conta", "modalidade"],
  CAIXINHA: [],
  CARTAO_CREDITO: ["cartaoFinal", "cartaoBandeira", "cartaoEmissor", "cartaoContaPagamentoId", "cartaoDiaFechamento", "cartaoDiaVencimento"],
  INVESTIMENTO: ["codigoBanco"], POUPANCA: ["codigoBanco"], RECEBIMENTO: ["codigoBanco"], APLICACAO_AUTOMATICA: ["codigoBanco"], OUTRAS: ["codigoBanco"],
};
/** A conta padrão das receitas e despesas novas: qualquer tipo menos o cartão (o cartão é pago por outra conta) */
export const podeSerPadrao = (t: string | null | undefined) => t !== "CARTAO_CREDITO";

/** Os campos do cartão: vão vazios nos outros tipos (trocar o tipo não deixa dado de cartão para trás) */
export const CAMPOS_CARTAO = CAMPOS_DO_TIPO.CARTAO_CREDITO;

/** O que o cadastro manda (os campos da gaveta) */
export interface DadosContaFinanceira {
  tipo?: string | null;
  nome?: string | null;
  codigoBanco?: string | null; agencia?: string | null; conta?: string | null; modalidade?: string | null;
  cartaoFinal?: string | null; cartaoBandeira?: string | null; cartaoEmissor?: string | null; cartaoContaPagamentoId?: string | null;
  cartaoDiaFechamento?: number | string | null; cartaoDiaVencimento?: number | string | null;
  saldoInicial?: number | string | null; saldoInicialEm?: string | null;
}

const vazio = (v: unknown) => v == null || String(v).trim() === "";
const dia = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 31; };

/** Os erros do passo 2 (dados do tipo), por campo: vazio = pode seguir */
export function errosDosDados(d: DadosContaFinanceira): Record<string, string> {
  const e: Record<string, string> = {};
  if (!ehTipoConta(d.tipo)) { e.tipo = "Escolha o tipo de conta."; return e; }
  if (vazio(d.nome)) e.nome = `Informe o ${rotuloNome(d.tipo).toLowerCase()}.`;
  if (d.tipo === "CORRENTE") {
    if (vazio(d.codigoBanco)) e.codigoBanco = "Escolha o banco.";
    if (vazio(d.agencia)) e.agencia = "Informe a agência.";
    else if (!/^\d{1,6}$/.test(String(d.agencia).trim())) e.agencia = "Só os números da agência, sem o dígito.";
    if (vazio(d.conta)) e.conta = "Informe a conta com o dígito.";
    if (!(MODALIDADES as readonly string[]).includes(String(d.modalidade ?? ""))) e.modalidade = "Escolha a modalidade da conta.";
  }
  if (d.tipo === "CARTAO_CREDITO") {
    if (!/^\d{4}$/.test(String(d.cartaoFinal ?? "").trim())) e.cartaoFinal = "Informe os últimos 4 números do cartão.";
    if (vazio(d.cartaoBandeira)) e.cartaoBandeira = "Escolha a bandeira do cartão.";
    if (vazio(d.cartaoEmissor)) e.cartaoEmissor = "Informe o emissor do cartão.";
    if (vazio(d.cartaoContaPagamentoId)) e.cartaoContaPagamentoId = "Escolha a conta padrão para pagamento.";
    if (!dia(d.cartaoDiaFechamento)) e.cartaoDiaFechamento = "Informe o dia do fechamento (1 a 31).";
    if (!dia(d.cartaoDiaVencimento)) e.cartaoDiaVencimento = "Informe o dia do vencimento (1 a 31).";
  }
  return e;
}

/** Os erros do passo 3 (saldo): a data até hoje e o saldo do dia anterior */
export function errosDoSaldo(d: Pick<DadosContaFinanceira, "saldoInicial" | "saldoInicialEm">, hoje: string): Record<string, string> {
  const e: Record<string, string> = {};
  const em = String(d.saldoInicialEm ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(em)) e.saldoInicialEm = "Informe o início dos lançamentos no Frivo.";
  else if (em > hoje) e.saldoInicialEm = "A data vai até hoje.";
  if (vazio(d.saldoInicial) || !Number.isFinite(Number(String(d.saldoInicial).replace(/\./g, "").replace(",", ".")))) {
    e.saldoInicial = "Informe o saldo final da conta no dia anterior.";
  }
  return e;
}

/**
 * Limpa o que não é do tipo: o cartão sem os dados de conta corrente e vice-versa. Os campos que o tipo não pede vão
 * vazios (null); o nome e o saldo ficam como vieram.
 */
export function dadosDoTipo<T extends DadosContaFinanceira>(d: T): T {
  if (!ehTipoConta(d.tipo)) return d;
  const pede = new Set(CAMPOS_DO_TIPO[d.tipo]);
  const r: Record<string, unknown> = { ...d };
  for (const k of ["codigoBanco", "agencia", "conta", "modalidade", ...CAMPOS_CARTAO]) if (!pede.has(k)) r[k] = null;
  if (d.tipo === "CARTAO_CREDITO") {
    r.cartaoDiaFechamento = d.cartaoDiaFechamento == null || d.cartaoDiaFechamento === "" ? null : Number(d.cartaoDiaFechamento);
    r.cartaoDiaVencimento = d.cartaoDiaVencimento == null || d.cartaoDiaVencimento === "" ? null : Number(d.cartaoDiaVencimento);
  }
  return r as T;
}

/** O resumo do passo feito (o que foi escolhido), como no Conta Azul */
export function resumoDosDados(d: DadosContaFinanceira, nomeBanco: (codigo: string | null | undefined) => string): string {
  if (!ehTipoConta(d.tipo)) return "";
  if (d.tipo === "CORRENTE") return [d.nome, nomeBanco(d.codigoBanco), [d.agencia, d.conta].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
  if (d.tipo === "CARTAO_CREDITO") return [d.nome, d.cartaoBandeira, d.cartaoFinal && `final ${d.cartaoFinal}`].filter(Boolean).join(" · ");
  return [d.nome, nomeBanco(d.codigoBanco)].filter(Boolean).join(" · ");
}
