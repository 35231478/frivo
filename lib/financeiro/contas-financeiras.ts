/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6): o cadastro em três passos do Conta Azul.
 *   1. Escolha o tipo de conta (oito tipos; três em destaque e cinco em "Outras opções");
 *   2. Preencha os dados, conforme o tipo;
 *   3. Informe o saldo: o início dos lançamentos no Frivo e o saldo final da conta no dia anterior.
 * Regra pura: a tela e o servidor usam as mesmas listas, os mesmos rótulos e as mesmas mensagens.
 */

export const TIPOS_CONTA = ["CORRENTE", "CAIXINHA", "CARTAO_CREDITO", "INVESTIMENTO", "POUPANCA", "RECEBIMENTO", "APLICACAO_AUTOMATICA", "OUTRAS"] as const;
export type TipoConta = (typeof TIPOS_CONTA)[number];

/** Os três em destaque no passo 1; o resto fica em "Outras opções" (a ordem do Conta Azul) */
export const TIPOS_DESTAQUE: readonly TipoConta[] = ["CORRENTE", "CAIXINHA", "CARTAO_CREDITO"];
export const TIPOS_OUTRAS: readonly TipoConta[] = ["INVESTIMENTO", "POUPANCA", "RECEBIMENTO", "APLICACAO_AUTOMATICA", "OUTRAS"];

/** O nome no passo 1 */
export const ROTULO_TIPO: Record<TipoConta, string> = {
  CORRENTE: "Conta corrente", CAIXINHA: "Conta Caixinha", CARTAO_CREDITO: "Cartão de crédito", INVESTIMENTO: "Investimento",
  POUPANCA: "Conta poupança", RECEBIMENTO: "Conta recebimento", APLICACAO_AUTOMATICA: "Aplicação automática", OUTRAS: "Outras contas",
};

/** Para que serve cada tipo, embaixo do nome no passo 1 */
export const FRASE_TIPO: Record<TipoConta, string> = {
  CORRENTE: "Conta no banco, com extrato e boleto.", CAIXINHA: "O dinheiro em espécie da empresa.", CARTAO_CREDITO: "As compras e as faturas do cartão.",
  INVESTIMENTO: "CDB, fundos e outros investimentos.", POUPANCA: "Dinheiro guardado na poupança.", RECEBIMENTO: "O que a maquininha ainda vai pagar.",
  APLICACAO_AUTOMATICA: "O que o banco aplica e resgata sozinho.", OUTRAS: "O que não é nenhum dos outros.",
};

/** Passo 3, "Defina a forma de cadastro": a conta em banco pode começar pelo extrato (.OFX) */
export const podeComecarPeloExtrato = (tipo: TipoConta | null) => tipo !== null && tipo !== "CAIXINHA" && tipo !== "CARTAO_CREDITO";

/**
 * O começo da conta pelo extrato: a data da primeira linha e o saldo do dia anterior (o saldo que o banco informa menos
 * o que entrou e saiu no arquivo até aquele dia). Sem o saldo no arquivo, só a data.
 */
export function inicioPeloExtrato(e: { linhas: { data: string; valor: number }[]; inicio: string | null; saldo: { valor: number; dia: string } | null }): { dia: string | null; saldo: number | null } {
  const primeira = e.linhas.reduce<string | null>((m, l) => (!m || l.data < m ? l.data : m), null);
  const dia = primeira ?? e.inicio;
  if (!e.saldo) return { dia, saldo: null };
  const centavos = e.linhas.filter((l) => l.data <= e.saldo!.dia).reduce((s, l) => s + Math.round(l.valor * 100), 0);
  return { dia, saldo: (Math.round(e.saldo.valor * 100) - centavos) / 100 };
}

/** O nome curto, na coluna "Tipo de conta" da lista (como o Conta Azul: "Corrente", "Cartão de crédito") */
export const ROTULO_TIPO_LISTA: Record<TipoConta, string> = {
  CORRENTE: "Corrente", CAIXINHA: "Caixinha", CARTAO_CREDITO: "Cartão de crédito", INVESTIMENTO: "Investimento",
  POUPANCA: "Poupança", RECEBIMENTO: "Recebimento", APLICACAO_AUTOMATICA: "Aplicação automática", OUTRAS: "Outras",
};

export const MODALIDADES = ["PJ", "PF"] as const;
export type Modalidade = (typeof MODALIDADES)[number];
export const ROTULO_MODALIDADE: Record<Modalidade, string> = { PJ: "Conta empresarial (PJ)", PF: "Conta pessoal (PF)" };

export const BANDEIRAS = ["VISA", "MASTERCARD", "ELO", "AMEX", "HIPERCARD", "DINERS", "OUTRA"] as const;
export type Bandeira = (typeof BANDEIRAS)[number];
export const ROTULO_BANDEIRA: Record<Bandeira, string> = {
  VISA: "Visa", MASTERCARD: "Mastercard", ELO: "Elo", AMEX: "American Express", HIPERCARD: "Hipercard", DINERS: "Diners Club", OUTRA: "Outra",
};

export const ehTipoConta = (v: unknown): v is TipoConta => typeof v === "string" && (TIPOS_CONTA as readonly string[]).includes(v);

/** O texto da coluna "Tipo de conta": vazio na conta antiga, sem tipo (nada é preenchido sozinho) */
export const tipoNaLista = (tipo: string | null | undefined) => (ehTipoConta(tipo) ? ROTULO_TIPO_LISTA[tipo] : "");

/** Os campos do passo 2 de cada tipo (o nome vale para todos). Campo fora da lista do tipo é gravado vazio */
export type CampoConta = "codigoBanco" | "agencia" | "conta" | "modalidade" | "padrao" | "cartaoFinal" | "cartaoBandeira" | "contaPagamentoId" | "diaFechamento" | "diaVencimento";
export const CAMPOS_DO_TIPO: Record<TipoConta, readonly CampoConta[]> = {
  CORRENTE: ["codigoBanco", "agencia", "conta", "modalidade", "padrao"],
  CAIXINHA: [],
  // O emissor do cartão é um banco da lista: fica no mesmo campo do banco da conta
  CARTAO_CREDITO: ["cartaoFinal", "cartaoBandeira", "codigoBanco", "contaPagamentoId", "diaFechamento", "diaVencimento"],
  INVESTIMENTO: ["codigoBanco"], POUPANCA: ["codigoBanco"], RECEBIMENTO: ["codigoBanco"], APLICACAO_AUTOMATICA: ["codigoBanco"], OUTRAS: ["codigoBanco"],
};

/** O rótulo do nome, no passo 2 */
export function rotuloNome(tipo: TipoConta | null | undefined): string {
  if (tipo === "CAIXINHA") return "Nome da conta caixinha";
  if (tipo === "CARTAO_CREDITO") return "Nome do cartão";
  return "Nome da conta";
}

/** O que a tela manda e o servidor confere (o que vem do formulário, já limpo) */
export interface DadosConta {
  tipo?: string | null;
  nome?: string | null;
  codigoBanco?: string | null;
  agencia?: string | null;
  conta?: string | null;
  modalidade?: string | null;
  cartaoFinal?: string | null;
  cartaoBandeira?: string | null;
  contaPagamentoId?: string | null;
  diaFechamento?: number | string | null;
  diaVencimento?: number | string | null;
  saldoInicial?: number | string | null;
  saldoInicialEm?: string | Date | null;
}

const vazio = (v: unknown) => v == null || (typeof v === "string" && !v.trim());
const dia = (v: unknown) => { const n = typeof v === "string" ? Number(v.trim()) : v; return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 31; };
const dataTexto = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" ? v.trim().slice(0, 10) : "");

/** As mensagens de cada campo (as mesmas na tela e no servidor) */
export const MSG = {
  tipo: "Escolha o tipo de conta.",
  codigoBanco: "Escolha o banco.",
  emissor: "Escolha o emissor do cartão.",
  agencia: "Informe a agência.",
  agenciaNumeros: "A agência tem só números, sem o dígito.",
  conta: "Informe a conta com o dígito.",
  modalidade: "Escolha a modalidade da conta.",
  cartaoFinal: "Informe os 4 últimos números do cartão.",
  cartaoBandeira: "Escolha a bandeira do cartão.",
  contaPagamentoId: "Escolha a conta de onde a fatura é paga.",
  diaFechamento: "Informe o dia do fechamento (1 a 31).",
  diaVencimento: "Informe o dia do vencimento (1 a 31).",
  saldoInicialEm: "Informe a data de início dos lançamentos.",
  saldoInicialFuturo: "A data de início vai até hoje.",
  saldoInicial: "Informe o saldo final da conta no dia anterior.",
} as const;

/** A agência: só números, sem o dígito (o rótulo do campo é "Agência (sem dígito)") */
export const AGENCIA_VALIDA = /^\d{1,6}$/;
export const AGENCIA_MAX = 6;

/**
 * O que o campo Agência aceita enquanto se digita: só os números, até o hífen do dígito (colar "1234-5" fica "1234").
 */
export function limparAgencia(v: string): string {
  return v.split("-")[0].replace(/\D/g, "").slice(0, AGENCIA_MAX);
}

/** Os erros do passo 2 (dados do tipo), por campo. Vazio = pode continuar */
/**
 * A conta cadastrada antes das contas financeiras não tem tipo: na edição o Frivo sugere Conta corrente quando ela tem
 * banco e Outras contas quando não tem, e quem edita confirma ao salvar (nada muda no banco até lá).
 */
export function tipoSugerido(d: { tipo?: unknown; codigoBanco?: unknown }): TipoConta {
  if (ehTipoConta(d.tipo)) return d.tipo;
  return vazio(d.codigoBanco) ? "OUTRAS" : "CORRENTE";
}

export function errosDosDados(d: DadosConta): Record<string, string> {
  const e: Record<string, string> = {};
  if (!ehTipoConta(d.tipo)) { e.tipo = MSG.tipo; return e; }
  if (vazio(d.nome)) e.nome = `Informe o ${rotuloNome(d.tipo).toLowerCase()}.`;
  if (d.tipo === "CORRENTE") {
    if (vazio(d.codigoBanco)) e.codigoBanco = MSG.codigoBanco;
    if (vazio(d.agencia)) e.agencia = MSG.agencia;
    else if (!AGENCIA_VALIDA.test(String(d.agencia).trim())) e.agencia = MSG.agenciaNumeros;
    if (vazio(d.conta)) e.conta = MSG.conta;
    if (!(MODALIDADES as readonly unknown[]).includes(d.modalidade)) e.modalidade = MSG.modalidade;
  }
  if (d.tipo === "CARTAO_CREDITO") {
    if (!/^\d{4}$/.test(String(d.cartaoFinal ?? "").trim())) e.cartaoFinal = MSG.cartaoFinal;
    if (!(BANDEIRAS as readonly unknown[]).includes(d.cartaoBandeira)) e.cartaoBandeira = MSG.cartaoBandeira;
    if (vazio(d.codigoBanco)) e.codigoBanco = MSG.emissor;
    if (vazio(d.contaPagamentoId)) e.contaPagamentoId = MSG.contaPagamentoId;
    if (!dia(d.diaFechamento)) e.diaFechamento = MSG.diaFechamento;
    if (!dia(d.diaVencimento)) e.diaVencimento = MSG.diaVencimento;
  }
  return e;
}

/** Os erros do passo 3 (Informe o saldo). `hoje` = "AAAA-MM-DD" (Brasília) */
export function errosDoSaldo(d: Pick<DadosConta, "saldoInicial" | "saldoInicialEm">, hoje: string): Record<string, string> {
  const e: Record<string, string> = {};
  const data = dataTexto(d.saldoInicialEm);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) e.saldoInicialEm = MSG.saldoInicialEm;
  else if (data > hoje) e.saldoInicialEm = MSG.saldoInicialFuturo;
  if (vazio(d.saldoInicial) || (typeof d.saldoInicial === "number" && !Number.isFinite(d.saldoInicial))) e.saldoInicial = MSG.saldoInicial;
  return e;
}

/** Os três passos juntos (o servidor confere tudo de uma vez, ao gravar com o tipo) */
export const errosDaConta = (d: DadosConta, hoje: string) => ({ ...errosDosDados(d), ...errosDoSaldo(d, hoje) });

/**
 * Os dados que vão para o banco: o que não vale para o tipo é gravado vazio (trocar de Conta corrente para Caixinha
 * tira banco, agência e conta). Só os campos do passo 2; nome, saldo e o resto passam como vieram.
 */
export function limparParaTipo<T extends Record<string, unknown>>(tipo: TipoConta, d: T): T {
  const vale = new Set<string>(CAMPOS_DO_TIPO[tipo]);
  const todos: CampoConta[] = ["codigoBanco", "agencia", "conta", "modalidade", "cartaoFinal", "cartaoBandeira", "contaPagamentoId", "diaFechamento", "diaVencimento"];
  const out: Record<string, unknown> = { ...d };
  for (const k of todos) if (!vale.has(k)) out[k] = null;
  if (!vale.has("codigoBanco")) out.banco = null;
  // "Use esta conta como padrão" é só da conta corrente. Caçada FI4-3: nos outros tipos grava "não" (antes ficava o
  // que estava: a corrente padrão trocada para cartão seguia padrão, e Nova receita já vinha com o cartão escolhido)
  if (!vale.has("padrao")) out.padrao = false;
  return out as T;
}

/** Por que esta conta não pode ser a padrão da empresa (null = pode). A mesma regra na tela, na API e na planilha */
export function motivoSemPadrao(c: { tipo?: unknown; ativo?: unknown }): string | null {
  if (c.ativo === false) return "Conta inativa não pode ser a padrão: reative antes.";
  if (ehTipoConta(c.tipo) && c.tipo !== "CORRENTE") return "Só a conta corrente pode ser a padrão.";
  return null;
}

/** O resumo do passo feito (o passo fecha e mostra o que foi escolhido, com "Editar") */
export function resumoDosDados(d: DadosConta & { bancoNome?: string; contaPagamentoNome?: string }): string {
  if (!ehTipoConta(d.tipo)) return "";
  const partes: string[] = [String(d.nome ?? "").trim()];
  if (d.tipo === "CORRENTE") partes.push(d.bancoNome ?? "", [d.agencia, d.conta].filter(Boolean).join(" / "), d.modalidade === "PF" ? "PF" : d.modalidade === "PJ" ? "PJ" : "");
  if (d.tipo === "CARTAO_CREDITO") partes.push(d.cartaoFinal ? `final ${d.cartaoFinal}` : "", d.bancoNome ?? "");
  if (!["CORRENTE", "CARTAO_CREDITO", "CAIXINHA"].includes(d.tipo) && d.bancoNome) partes.push(d.bancoNome);
  return partes.filter(Boolean).join(" · ");
}

/**
 * "Editar saldo da conta" (docs/financeiro/paridade-demais-telas.md, Parte 3; pergunta 1): a pessoa informa o saldo de
 * hoje no banco e o Frivo acerta o SALDO INICIAL pela diferença, sem criar lançamento. O saldo de hoje é o saldo
 * inicial mais o que entrou menos o que saiu desde a data dele; somar a diferença ao saldo inicial leva o saldo de
 * hoje ao valor informado. Sem a data do saldo inicial não há de onde contar: devolve null (a tela pede o saldo
 * inicial antes). Em centavos, para não somar erro de ponto flutuante.
 */
export function saldoInicialParaAcertar(conta: { saldoInicial: number | null; saldoInicialEm: string | null; saldo: number }, saldoHoje: number): number | null {
  if (!conta.saldoInicialEm || !Number.isFinite(saldoHoje)) return null;
  const c = (v: number) => Math.round(v * 100);
  return (c(conta.saldoInicial ?? 0) + c(saldoHoje) - c(conta.saldo)) / 100;
}
