/**
 * Importar despesas por planilha (Contas a pagar: Importar ▾ › Por planilha manualmente, como no Conta Azul) — as
 * regras puras: a chave que impede lançar a mesma despesa duas vezes, o fornecedor da linha (CNPJ/CPF ou nome) e os
 * motivos para o desfazer do lote deixar uma despesa importada onde está. A tela, o motor e o servidor leem daqui.
 *
 * O molde é a importação de receitas (lib/importacao/receitas): uma linha = uma despesa à vista, criada pelo mesmo
 * caminho da Nova despesa (lib/financeiro/nova-despesa-server), sem rateio, parcelamento nem repetição.
 */
import { chaveNome } from "@/lib/importacao/motor";
import { centavos, chaveCodigoReferencia } from "@/lib/importacao/receitas";

export const ENTIDADE_DESPESAS = "despesas";
/** A tela de importação (Contas a pagar › Importar ▾ › Por planilha manualmente) */
export const URL_IMPORTAR_DESPESAS = "/financeiro/contas-pagar/importar";

/** Os mesmos tamanhos da Nova despesa (o formulário e a rota) */
export const MAX_DESCRICAO_DESPESA = 500;
export const MAX_OBSERVACAO_DESPESA = 2000;

/**
 * A CHAVE que impede lançar a mesma despesa duas vezes (a 2ª rodada da mesma planilha, a mesma linha repetida). O
 * fornecedor é opcional na despesa (tarifa de banco, imposto), como na Nova despesa: sem ele, "-".
 *  - com código de referência: o fornecedor, o código e o vencimento ("dref:…"). As parcelas de uma mesma nota têm
 *    vencimentos diferentes e entram;
 *  - sem código: o fornecedor, a descrição (sem acento e maiúsculas), o vencimento e o valor em centavos ("desp:…").
 * `vencimento` em "AAAA-MM-DD".
 */
export function chaveDespesa(p: { fornecedorId?: string | null; codigoReferencia?: string | null; descricao: string; vencimento: string; valor: number }): string {
  const f = p.fornecedorId || "-";
  const cod = p.codigoReferencia?.trim();
  return cod
    ? `dref:${f}|${chaveCodigoReferencia(cod)}|${p.vencimento}`
    : `desp:${f}|${chaveNome(p.descricao)}|${p.vencimento}|${centavos(p.valor)}`;
}

/**
 * As chaves de uma despesa que JÁ existe (de qualquer origem: Nova despesa, nota de compra, repetição, importação
 * anterior): a de "sem código" sempre e a de código quando ela tem. Sem vencimento, nenhuma. A cancelada não conta
 * (quem chama a deixa de fora): desfeita a importação, dá para importar de novo.
 */
export function chavesDaDespesa(c: { fornecedorId?: string | null; codigoReferencia?: string | null; descricao: string; dataVencimento: Date | string | null; valorTotal: unknown }): string[] {
  if (!c.dataVencimento) return [];
  const vencimento = (c.dataVencimento instanceof Date ? c.dataVencimento.toISOString() : String(c.dataVencimento)).slice(0, 10);
  const base = { fornecedorId: c.fornecedorId, descricao: c.descricao, vencimento, valor: Number(c.valorTotal) };
  const cod = c.codigoReferencia?.trim();
  return [chaveDespesa(base), ...(cod ? [chaveDespesa({ ...base, codigoReferencia: cod })] : [])];
}

/** A coluna "fornecedor": um CNPJ/CPF (11 ou 14 dígitos, com ou sem pontuação) ou o nome do cadastro */
export function tipoDoFornecedor(t: string): { doc: string } | { nome: string } {
  const so = t.replace(/[.\-/\s]/g, "");
  return /^\d{11}$|^\d{14}$/.test(so) ? { doc: so } : { nome: chaveNome(t) };
}

/* ───────────────────────── O pagamento que a própria importação registra ───────────────────────── */

/** O comentário do pagamento lançado pela planilha (identifica o pagamento no desfazer) */
export const OBS_PAGAMENTO_IMPORTADO = "Pagamento importado por planilha";
/** O motivo do estorno e do cancelamento quando o lote é desfeito */
export const MOTIVO_DESFAZER_DESPESA = "Importação desfeita (Implantação › Importações)";

/**
 * Por que o desfazer do lote deixa uma despesa importada onde está (vazio = pode sair). Os vínculos do schema
 * (rateio, parcelas, anexos, reembolso) e a edição depois da importação são conferidos pelo motor dos lotes; aqui, o
 * que mora na própria conta: o pagamento que não foi o da planilha, o agendamento, o boleto e o cancelamento.
 */
export function motivosDaDespesaImportada(c: {
  status: string; agendadoEm?: Date | string | null; linhaDigitavel?: string | null; codigoBarrasBoleto?: string | null; pagamentosDeFora: number;
}): string[] {
  const m: string[] = [];
  if (c.pagamentosDeFora > 0) m.push(`pagamentos depois da importação: ${c.pagamentosDeFora}`);
  if (c.agendadoEm) m.push("pagamento agendado");
  if (c.linhaDigitavel || c.codigoBarrasBoleto) m.push("boleto informado");
  if (c.status === "CANCELADO") m.push("cancelada depois da importação");
  return m;
}

/** A nota da prévia do desfazer de um lote de despesas */
export const NOTA_DESFAZER_DESPESAS =
  "Conta lançada não se apaga: desfazer EXCLUI cada despesa como o Excluir da linha (ela sai da lista e dos totais; o " +
  "registro e o histórico ficam). A que entrou paga pela planilha tem esse pagamento estornado antes. Fica a despesa " +
  "que teve movimento depois da importação (outro pagamento, agendamento, boleto, rateio, anexo ou edição).";

/** A dica da página de importação (o "?" do título) */
export const AJUDA_IMPORTAR_DESPESAS =
  "Cada linha da planilha vira uma despesa à vista, como na Nova despesa: com a categoria de despesa, o fornecedor " +
  "(opcional, já cadastrado) e a conta de pagamento (vazia, a conta padrão). Rateio, parcelamento e repetição continuam " +
  "na Nova despesa. Nada é gravado antes da conferência, e a mesma planilha enviada de novo não lança nada em dobro.";
