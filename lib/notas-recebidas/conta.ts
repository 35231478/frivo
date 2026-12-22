/**
 * NOTAS RECEBIDAS, PR2 — regras puras da conta a pagar que nasce da NFS-e recebida (Gerar) e do vínculo com uma conta
 * que já existia (Vincular). Sem banco: o servidor (lib/notas-recebidas/lancar-server.ts) chama.
 *
 *  - O valor da conta é o LÍQUIDO da nota (o que vai para o fornecedor; o ISS ou o IR retido o tomador recolhe à
 *    parte). Sem o líquido no XML, o valor da nota.
 *  - Vencimento = dia da emissão (no fuso de Brasília), como no Conta Azul; a conta é editável depois.
 *  - Competência = a da nota (a DRE por competência fica certa); sem ela, o dia da emissão.
 *  - Possível duplicidade: uma conta da empresa, não cancelada, do mesmo fornecedor (cadastro ou CNPJ), com o valor da
 *    nota (o cheio ou o líquido) e vencimento perto da emissão. Paga também conta: a Termofrio pode ter lançado à mão
 *    antes de a busca começar. Com duplicidade, a nota fica "A informar" e quem decide é a pessoa.
 *  - Sozinha, só a nota emitida a partir do mês em que a busca foi ligada (geraSozinha).
 */
import { chaveDiaBR, inicioMesBR } from "@/lib/fuso";
import { serieNumero } from "@/lib/notas-recebidas/regras";

/** A janela da duplicidade, em dias, em volta da emissão: antes (lançada adiantada) e depois (vencimento a prazo) */
export const DIAS_ANTES_DUPLICIDADE = 60;
export const DIAS_DEPOIS_DUPLICIDADE = 90;
const DIA_MS = 86_400_000;

const centavos = (v: number) => Math.round(v * 100);
const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export interface NotaParaConta {
  serie: string | null;
  numero: string;
  chave: string;
  dataEmissao: Date;
  /** "AAAA-MM-DD" ou null */
  competencia: string | null;
  valor: number;
  valorLiquido: number | null;
  descricao: string | null;
}

/** O que a conta a pagar paga: o líquido, quando a nota traz um líquido válido; senão o valor da nota */
export function valorAPagar(valor: number, valorLiquido: number | null): number {
  return valorLiquido != null && valorLiquido > 0 && valorLiquido <= valor ? valorLiquido : valor;
}

/** Os campos de texto e de data da conta (o resto, fornecedor, categoria e conta de pagamento, vem do servidor) */
export function dadosDaConta(n: NotaParaConta) {
  const vencimento = chaveDiaBR(n.dataEmissao);
  const servico = n.descricao?.replace(/\s+/g, " ").trim();
  return {
    descricao: `Serviço NFS-e ${serieNumero(n.serie, n.numero)}`,
    valor: valorAPagar(n.valor, n.valorLiquido),
    dataVencimento: vencimento,
    dataCompetencia: n.competencia ?? vencimento,
    observacao: [`NFS-e recebida, chave ${n.chave}.`, servico ? `Serviço: ${servico.slice(0, 400)}` : null].filter(Boolean).join(" "),
  };
}

/**
 * Por que não dá para gerar a conta desta nota (null = pode). O que vale é ter a conta: se a conta gerada for
 * excluída, o banco limpa o vínculo e a nota volta a ser "A informar" (situacaoNaTela).
 */
export function motivoNaoGerar(n: { cancelada: boolean; temConta: boolean }): string | null {
  if (n.temConta) return "Esta nota já tem conta a pagar.";
  if (n.cancelada) return "A nota foi cancelada pelo fornecedor.";
  return null;
}

/** A situação que a tela mostra: sem a conta (excluída depois), "A informar" de novo */
export function situacaoNaTela(situacao: string, temConta: boolean): string {
  return temConta ? situacao : "A_INFORMAR";
}

export interface ContaComparavel {
  fornecedorId: string | null;
  fornecedorCnpj: string | null;
  valorTotal: number;
  /** O vencimento; sem ele, quando a conta foi criada */
  data: Date;
}

/** A conta parece ser a mesma desta nota? (mesmo fornecedor, mesmo valor, data perto da emissão) */
export function pareceMesmaConta(
  nota: { fornecedorId: string | null; emitenteCnpj: string; valor: number; valorLiquido: number | null; dataEmissao: Date },
  c: ContaComparavel,
): boolean {
  const mesmoFornecedor = (!!nota.fornecedorId && c.fornecedorId === nota.fornecedorId)
    || (digitos(c.fornecedorCnpj).length >= 11 && digitos(c.fornecedorCnpj) === digitos(nota.emitenteCnpj));
  if (!mesmoFornecedor) return false;
  const valores = new Set([centavos(nota.valor), ...(nota.valorLiquido != null ? [centavos(nota.valorLiquido)] : [])]);
  if (!valores.has(centavos(c.valorTotal))) return false;
  const t = c.data.getTime(), e = nota.dataEmissao.getTime();
  return t >= e - DIAS_ANTES_DUPLICIDADE * DIA_MS && t <= e + DIAS_DEPOIS_DUPLICIDADE * DIA_MS;
}

/**
 * A nota pode virar conta sozinha? Só as emitidas a partir do mês em que a busca foi ligada: a primeira busca também
 * traz o mês anterior, de antes de a empresa usar o Frivo (pode já ter sido paga em outro sistema). Essas ficam "A
 * informar", com Gerar e Vincular à mão. Sem a data da ativação, todas.
 */
export function geraSozinha(dataEmissao: Date, ativadaEm: Date | null): boolean {
  return !ativadaEm || dataEmissao.getTime() >= inicioMesBR(ativadaEm).getTime();
}

/** A faixa de datas da busca das contas parecidas (o servidor filtra o resto com pareceMesmaConta) */
export function janelaDuplicidade(dataEmissao: Date) {
  return { gte: new Date(dataEmissao.getTime() - DIAS_ANTES_DUPLICIDADE * DIA_MS), lte: new Date(dataEmissao.getTime() + DIAS_DEPOIS_DUPLICIDADE * DIA_MS) };
}
