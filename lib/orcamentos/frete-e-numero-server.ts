import type { Prisma } from "@prisma/client";
import { maiorUsado } from "@/lib/numeracao-server";
import { round2 } from "@/lib/orcamentos/calculo";
import { NUMERACOES, sequencialDe } from "@/lib/numeracao";

/**
 * Os dois campos do formulário que não são só uma coluna do orçamento (como no Conta Azul):
 *  - o FRETE é uma despesa marcada como frete: já entra no total, no documento e na fatura, sem desconto e sem ISS;
 *  - o NÚMERO vem preenchido e pode ser trocado enquanto o registro é rascunho.
 */
type Tx = Prisma.TransactionClient;

export const linhaDoFrete = (valor: number) => ({ quantidade: 1, valorUnitario: round2(valor), valorTotal: round2(valor) });

/** Grava, troca ou tira (0) o frete. O total do orçamento é de quem chama */
export async function gravarFrete(tx: Tx, orcamentoId: string, valor: number) {
  if (!(valor > 0)) return void (await tx.orcamentoDespesa.deleteMany({ where: { orcamentoId, frete: true } }));
  const linha = linhaDoFrete(valor);
  const { count } = await tx.orcamentoDespesa.updateMany({ where: { orcamentoId, frete: true }, data: linha });
  if (!count) await tx.orcamentoDespesa.create({ data: { orcamentoId, descricao: "Frete", frete: true, ordem: 999, ...linha } });
}

export class NumeroEmUso extends Error {}

/** Quanto o número digitado pode passar do maior já usado: um engano (ORC-99999999) faria a sequência inteira pular */
export const FOLGA_DO_NUMERO = 10_000;

/** O número digitado, se estiver livre na empresa; em branco ou igual, o `atual` (o automático ou o já gravado) */
export async function numeroEscolhido(tx: Tx, empresaId: string, digitado: string | undefined, atual: string, id?: string): Promise<string> {
  let codigo = digitado?.trim();
  if (!codigo) return atual;
  // Só o número: vai com o prefixo de sempre (2500 = ORC-2500)
  if (/^\d{1,9}$/.test(codigo)) codigo = `${NUMERACOES.orcamento.prefixo}-${Number(codigo)}`;
  if (codigo.toLowerCase() === atual.toLowerCase()) return atual;
  const outro = await tx.orcamento.findFirst({ where: { empresaId, codigo: { equals: codigo, mode: "insensitive" }, ...(id && { id: { not: id } }) }, select: { id: true } });
  if (outro) throw new NumeroEmUso(`O número ${codigo} já está em uso. Informe outro.`);
  const seq = sequencialDe("orcamento", codigo);
  if (seq !== null && seq > (await maiorUsado(tx, empresaId, "orcamento")) + FOLGA_DO_NUMERO) throw new NumeroEmUso("Número alto demais para a sequência atual.");
  return codigo;
}
