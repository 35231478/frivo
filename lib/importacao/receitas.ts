/**
 * Importar receitas por planilha (Contas a receber, PR 9: Importar ▾ › Por planilha manualmente) — as regras puras:
 * o valor em centavos, as opções de forma de pagamento, a chave que impede lançar a mesma receita duas vezes e os
 * motivos para o desfazer do lote deixar uma receita importada onde está. A tela, o motor e o servidor leem daqui.
 *
 * Uma linha = uma receita à vista, criada pelo mesmo caminho da Nova receita (lib/financeiro/nova-receita-server):
 * sem rateio, parcelamento nem repetição (isso continua na Nova receita).
 */
import type { Celula } from "@/lib/folha/planilha";
import { chaveNome, numero, opcao, texto, type OpcaoRef } from "@/lib/importacao/motor";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const ENTIDADE_RECEITAS = "receitas";
/** A tela de importação (Importar ▾ › Por planilha manualmente) */
export const URL_IMPORTAR_RECEITAS = "/financeiro/contas-receber/importar";

/**
 * De onde a importação foi aberta (o Importar ▾ do Extrato e da Competência também levam a ela, como no Conta Azul):
 * o "voltar" e o botão do fim levam de volta à tela de origem. Sem origem (ou desconhecida), o Contas a receber.
 */
const ORIGENS_IMPORTAR = {
  extrato: { href: "/financeiro/extrato", rotulo: "Ver extrato" },
  competencia: { href: "/financeiro/competencia", rotulo: "Ver competência" },
} as const;
export type OrigemImportar = keyof typeof ORIGENS_IMPORTAR;
export const hrefImportarReceitas = (de?: OrigemImportar) => (de ? `${URL_IMPORTAR_RECEITAS}?de=${de}` : URL_IMPORTAR_RECEITAS);
export function voltarDaImportacao(de: string | undefined): { href: string; rotulo: string; acao: string } {
  const o = de && Object.hasOwn(ORIGENS_IMPORTAR, de) ? ORIGENS_IMPORTAR[de as OrigemImportar] : null;
  return o ? { ...o, acao: `ver-${de}` } : { href: "/financeiro/contas-receber", rotulo: "Ver contas a receber", acao: "ver-contas-receber" };
}

/** Os mesmos tamanhos da Nova receita (o formulário e a rota) */
export const MAX_DESCRICAO_RECEITA = 500;
export const MAX_OBSERVACAO_RECEITA = 2000;
export const MAX_CODIGO_REFERENCIA = 60;
export const MAX_NSU_RECEITA = 40;
/** O maior valor que a coluna guarda (DECIMAL(12,2)), em centavos */
export const MAX_CENTAVOS_RECEITA = 999_999_999_999;

/** As formas de pagamento da Nova receita, com o que as pessoas costumam digitar */
const APELIDOS_FORMA: Record<string, string[]> = {
  BOLETO: ["boleto bancario"], PIX: ["pix", "pix cobranca"], TRANSFERENCIA: ["ted", "doc", "transferencia bancaria", "deposito", "deposito bancario"],
  DINHEIRO: ["especie"], CARTAO: ["cartao de credito", "cartao de debito", "credito", "debito", "cartao de credito via link"], CHEQUE: [],
};
export const OPCOES_FORMA_RECEITA: OpcaoRef[] = Object.entries(LABELS_FORMA_PAGAMENTO).map(([valor, rotulo]) => ({ valor, rotulo, aceitos: APELIDOS_FORMA[valor] ?? [] }));
/** Formas que o sistema anterior tem e o Frivo não: o campo é opcional, então a linha entra sem ela, e a prévia avisa */
const FORMAS_SEM_PAR = new Set(["debito automatico", "debito em conta", "carteira digital", "cashback", "credito da loja", "credito de loja", "credito virtual", "vale alimentacao", "programa de fidelidade", "sem pagamento", "permuta", "outro", "outros", "outras"]);
export function lerForma(v: Celula, campo: string, erros: string[], avisos: string[]): string | undefined {
  const t = texto(v);
  if (t && FORMAS_SEM_PAR.has(chaveNome(t))) { avisos.push(`${campo}: “${t}” não existe no Frivo e fica em branco.`); return undefined; }
  const forma = opcao(v, OPCOES_FORMA_RECEITA, campo);
  if (forma.erro) erros.push(forma.erro);
  return forma.valor;
}

export const MSG_VALOR_NEGATIVO_RECEITA = "valor: o sinal de menos marca uma saída (como na planilha do Conta Azul): importe essa linha nas despesas.";
/** Como no Conta Azul ("Linha N com baixa em data futura"): o pagamento ou recebimento da planilha não pode ser futuro (D-14: a mesma regra das telas) */
export { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";

/**
 * Valor da receita: obrigatório, maior que zero, em reais com no máximo duas casas ("1.250,00", "1250.5", 1250).
 * Devolve o valor em reais já arredondado nos centavos; o que não serve vira erro (nunca vira zero).
 */
export function lerValorReceita(v: Celula, erros: string[], op: { saida?: boolean } = {}): number | undefined {
  let n = numero(v);
  if (n === undefined) { erros.push("valor: obrigatório."); return undefined; }
  if (Number.isNaN(n)) { erros.push(`valor: “${String(v).trim()}” não é um número. Escreva como 1250,00.`); return undefined; }
  // A planilha do Conta Azul marca a saída com o sinal de menos ("-154,00"): nas despesas o sinal é aceito e some; nas
  // receitas, a linha negativa é uma despesa que veio no arquivo errado
  if (n < 0) {
    if (!op.saida) { erros.push(MSG_VALOR_NEGATIVO_RECEITA); return undefined; }
    n = -n;
  }
  const c = Math.round(n * 100);
  // A célula numérica do Excel traz 1234.5600000001: isso é centavo; 10,555 não é
  if (Math.abs(n * 100 - c) > 1e-6) { erros.push("valor: use no máximo duas casas decimais (centavos)."); return undefined; }
  if (c <= 0) { erros.push("valor: precisa ser maior que zero."); return undefined; }
  if (c > MAX_CENTAVOS_RECEITA) { erros.push("valor: acima do limite de R$ 9.999.999.999,99."); return undefined; }
  return c / 100;
}

export const centavos = (v: number) => Math.round(v * 100);
/** O código de referência comparável: sem diferença de maiúsculas e de espaços */
export const chaveCodigoReferencia = (c: string) => c.trim().replace(/\s+/g, " ").toUpperCase();

/**
 * A CHAVE que impede lançar a mesma receita duas vezes (a 2ª rodada da mesma planilha, a mesma linha repetida):
 *  - com código de referência: o cliente, o código e o vencimento ("ref:…"). O código é o que o cliente usa para
 *    identificar a cobrança (o pedido dele); as parcelas de um mesmo pedido têm vencimentos diferentes e entram;
 *  - sem código: o cliente, a descrição (sem acento e maiúsculas), o vencimento e o valor em centavos ("rec:…").
 * `vencimento` em "AAAA-MM-DD".
 */
export function chaveReceita(p: { clienteId: string; codigoReferencia?: string | null; descricao: string; vencimento: string; valor: number }): string {
  const cod = p.codigoReferencia?.trim();
  return cod
    ? `ref:${p.clienteId}|${chaveCodigoReferencia(cod)}|${p.vencimento}`
    : `rec:${p.clienteId}|${chaveNome(p.descricao)}|${p.vencimento}|${centavos(p.valor)}`;
}

/**
 * As chaves de uma conta que JÁ existe (de qualquer origem: Nova receita, contrato, medição, importação anterior): a
 * de "sem código" sempre (a linha sem código que repete uma conta com código também é a mesma receita) e a de
 * código quando ela tem. Sem vencimento, nenhuma.
 */
export function chavesDaConta(c: { clienteId: string | null; codigoReferencia?: string | null; descricao: string; dataVencimento: Date | string | null; valor: unknown }): string[] {
  // Sem cliente (entrada criada pela conciliação), não há com quem comparar a planilha
  if (!c.dataVencimento || !c.clienteId) return [];
  const vencimento = (c.dataVencimento instanceof Date ? c.dataVencimento.toISOString() : String(c.dataVencimento)).slice(0, 10);
  const base = { clienteId: c.clienteId, descricao: c.descricao, vencimento, valor: Number(c.valor) };
  const cod = c.codigoReferencia?.trim();
  return [chaveReceita(base), ...(cod ? [chaveReceita({ ...base, codigoReferencia: cod })] : [])];
}

/** "2027-01-10" → "10/01/2027" (sem fuso: a data da planilha é dia civil) */
export const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/* ───────────────────────── O recebimento que a própria importação registra ───────────────────────── */

/** O comentário do recebimento lançado pela planilha (fica na linha do tempo e identifica o recebimento no desfazer) */
export const OBS_RECEBIMENTO_IMPORTADO = "Recebimento importado por planilha";
/** O motivo do estorno e da exclusão quando o lote é desfeito */
export const MOTIVO_DESFAZER_IMPORTACAO = "Importação desfeita (Implantação › Importações)";

/**
 * Por que o desfazer do lote deixa uma receita importada onde está (vazio = pode sair). Os vínculos do schema
 * (nota fiscal, anexo, rateio, parcelas, renegociação) e a edição depois da importação são conferidos pelo motor
 * dos lotes; aqui, o que mora na própria conta: o recebimento que não foi o da planilha, o boleto, a perda, a
 * renegociação e o cancelamento.
 */
export function motivosDaReceitaImportada(c: {
  status: string; boletoId?: string | null; boletoStatus?: string | null; perdaEm?: Date | string | null;
  renegociadaEmId?: string | null; recebimentosDeFora: number;
}): string[] {
  const m: string[] = [];
  if (c.recebimentosDeFora > 0) m.push(`recebimentos depois da importação: ${c.recebimentosDeFora}`);
  if (c.boletoId || c.boletoStatus) m.push("boleto emitido");
  if (c.perdaEm || c.status === "PERDA") m.push("marcada como perda");
  if (c.renegociadaEmId || c.status === "RENEGOCIADO") m.push("renegociada");
  if (c.status === "CANCELADO") m.push("cancelada depois da importação");
  return m;
}

/** A nota da prévia do desfazer de um lote de receitas */
export const NOTA_DESFAZER_RECEITAS =
  "Conta lançada não se apaga: desfazer EXCLUI cada receita como o Excluir da linha (ela sai da lista e dos totais; o " +
  "registro e o histórico ficam). A que entrou recebida pela planilha tem esse recebimento estornado antes. Fica a " +
  "receita que teve movimento depois da importação (outro recebimento, boleto, nota fiscal, renegociação, perda, " +
  "anexo ou edição).";

/* ───────────────────────── Ligar a receita ao contrato (virada de sistema) ───────────────────────── */

/**
 * Coluna opcional "contrato": na virada, a mensalidade que o sistema antigo já cobrou entra LIGADA ao contrato e à
 * competência (contratoId + refAno/refMes). É a mesma ligação da cobrança que o Frivo gera: a rotina de faturamento
 * e o painel de contratos tratam esse mês como já cobrado e não cobram de novo quando o contrato for ativado.
 */
export const AJUDA_CONTRATO_RECEITA =
  "Número do contrato (como ficou no Frivo, ex.: CT-101) quando a receita é a mensalidade de um contrato. Liga a receita ao contrato no mês da competência: o Frivo não cobra esse mês de novo ao ativar o contrato";

/** O número do contrato comparável: sem diferença de maiúsculas e de espaços */
export const chaveNumeroContrato = (n: string) => n.trim().replace(/\s+/g, "").toUpperCase();

/** O id do contrato da coluna: o número exato (sem maiúsculas e espaços) ou, só com dígitos, o CT-dígitos ("101" → CT-101) */
export function contratoDaLinha(t: string, porNumero: Map<string, string> | undefined): string | undefined {
  if (!porNumero) return undefined;
  const k = chaveNumeroContrato(t);
  return porNumero.get(k) ?? (/^\d+$/.test(k) ? porNumero.get(`CT-${Number(k)}`) : undefined);
}

/** A competência do contrato a que a receita pertence: o mês da data de competência (vazia = do vencimento) */
export function refDaReceita(competencia: string): { refAno: number; refMes: number } {
  const [a, m] = competencia.split("-").map(Number);
  return { refAno: a, refMes: m };
}

/** A chave contrato + mês da cobrança ligada (para recusar o mês que já tem cobrança) */
export const chaveCobrancaDoMes = (contratoId: string, refAno: number, refMes: number) => `${contratoId}:${refAno}-${refMes}`;

/** "Contratos: 37 mensalidades ligadas (12/2026: 30, 01/2027: 7)": o que a importação ligou, para a conferência */
export function resumoLigadasAContrato(refs: { refAno: number; refMes: number }[]): string | null {
  if (!refs.length) return null;
  const porMes = new Map<string, number>();
  for (const r of [...refs].sort((a, b) => a.refAno - b.refAno || a.refMes - b.refMes)) {
    const k = `${String(r.refMes).padStart(2, "0")}/${r.refAno}`;
    porMes.set(k, (porMes.get(k) ?? 0) + 1);
  }
  // Até 3 meses, cada um com a quantidade; mais que isso, só de onde a onde (pouco texto na tela)
  const ks = [...porMes.keys()];
  const meses = ks.length <= 3 ? [...porMes].map(([k, n]) => `${k}: ${n}`).join(", ") : `de ${ks[0]} a ${ks[ks.length - 1]}`;
  return `${refs.length} ${refs.length === 1 ? "receita ficou ligada" : "receitas ficaram ligadas"} a contrato (${meses}): o Frivo não cobra esses meses de novo ao ativar os contratos.`;
}
