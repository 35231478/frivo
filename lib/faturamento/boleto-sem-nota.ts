/**
 * O boleto da fatura da OS pode sair antes da nota fiscal (decisão do dono, 01/01/2027). Regras puras, usadas pela tela da
 * fatura, pelo Fechar a OS e pelo boleto pedido à Frivo IA:
 *  - quem decide é a pessoa, com o aviso de que a nota ainda não saiu; nada sai sozinho;
 *  - com retenção prevista, o boleto é do líquido, e o aviso diz o valor;
 *  - a nota que sai depois com outro valor vira aviso na fatura, e o boleto fica como está.
 * Fatura de contrato, Faturar o mês e a rotina automática continuam esperando a nota.
 */
import { detalharRetencoes, type FaturaComRetencao as ComRetencao } from "@/lib/financeiro/retencao-por-servico";
import { baseRetencoes } from "@/lib/financeiro/retencoes";
import { formatarMoeda } from "@/lib/utils";

export const MSG_SEM_NOTA = "A nota ainda não foi emitida.";
const MSG_FALTA_NOTA = "Falta emitir nota desta fatura.";
/** O aviso é o da nota que não saiu? (o cartão mostra um só para todas as contas) */
export const ehAvisoSemNota = (s: string) => s.startsWith(MSG_SEM_NOTA) || s.startsWith(MSG_FALTA_NOTA);
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/** A fatura que cobre a OS: a dela ou a do orçamento que gerou a OS, sempre fora do contrato */
export const cobreOs = (f: { avulsa: boolean; itens: { ordemServicoId?: string | null; orcamento?: { osGerada?: { id: string } | null } | null }[] }) =>
  f.avulsa && f.itens.some((i) => !!i.ordemServicoId || !!i.orcamento?.osGerada);

/** O aviso curto antes de emitir. `valor`: o que os boletos cobram, já sem o retido */
export function avisoBoletoSemNota(p: { valor: number; retido: number; boletos?: number; comNota?: boolean }): string {
  const nota = p.comNota ? MSG_FALTA_NOTA : MSG_SEM_NOTA;
  if (!(p.retido > 0)) return nota;
  return `${nota} ${(p.boletos ?? 1) > 1 ? `Os ${p.boletos} boletos somam o líquido` : "O boleto sai pelo líquido"}: ${formatarMoeda(p.valor)}.`;
}

type FaturaComRetencao = Omit<ComRetencao, "itens"> & { valorLiquido: unknown; itens: (ComRetencao["itens"][number] & { id: string; tipo: string })[] };

export interface NotaDaFatura {
  status: string; valorServicos: unknown; valorDesconto: unknown; aliquotaIss: unknown; issRetido: boolean;
  criadoEm: Date; autorizadaEm: Date | null; itens: { medicaoItemId: string | null }[];
}

/**
 * O líquido da fatura pelas notas: os serviços das notas, menos o ISS que elas retêm e os impostos federais da fatura, na
 * proporção, mais os produtos, que ficam fora da NFS-e. O ISS é arredondado em cada nota.
 */
export function liquidoPelasNotas(f: FaturaComRetencao, notas: readonly NotaDaFatura[]): number {
  const retencoes = detalharRetencoes(f);
  const base = cent(baseRetencoes(f));
  const iss = cent(retencoes.linhas.find((l) => l.chave === "iss")?.valor);
  const federais = cent(retencoes.total) - iss;
  const valor = (n: NotaDaFatura) => cent(n.valorServicos) - cent(n.valorDesconto);
  const servicos = notas.reduce((s, n) => s + valor(n), 0);
  // Nota que retém sem dizer a alíquota: vale o ISS da fatura
  const semAliquota = notas.some((n) => n.issRetido && n.aliquotaIss == null);
  const issDasNotas = semAliquota ? iss : notas.reduce((s, n) => s + (n.issRetido ? Math.round((valor(n) * Number(n.aliquotaIss)) / 100) : 0), 0);
  const federaisDasNotas = base > 0 ? Math.round((federais * servicos) / base) : 0;
  return (cent(f.valorLiquido) - base + servicos - issDasNotas - federaisDasNotas) / 100;
}

/**
 * As notas saíram depois do boleto com outro valor? O texto do aviso da fatura, ou null. Só compara com todos os serviços
 * em nota: com uma de duas notas, a diferença é a que falta. Um centavo por nota é arredondamento, não diferença.
 */
export function avisoNotaDiferente(
  f: FaturaComRetencao,
  notas: readonly NotaDaFatura[],
  cobrancas: readonly { valor: unknown; boletoStatus?: string | null; boletoEmitidoEm?: Date | null }[],
): string | null {
  const vivas = notas.filter((n) => n.status === "CONCLUIDO");
  const boletos = cobrancas.filter((c) => (c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO") && c.boletoEmitidoEm);
  if (!vivas.length || !boletos.length) return null;
  const emNota = new Set(vivas.flatMap((n) => n.itens.map((i) => i.medicaoItemId)));
  if (f.itens.some((i) => i.tipo === "SERVICO" && Number(i.valorTotal) > 0 && !emNota.has(i.id))) return null;
  const chegou = Math.max(...vivas.map((n) => Math.max(n.criadoEm.getTime(), n.autorizadaEm?.getTime() ?? 0)));
  if (!boletos.some((c) => c.boletoEmitidoEm!.getTime() < chegou)) return null;
  const pelaNota = liquidoPelasNotas(f, vivas), cobrado = cobrancas.reduce((s, c) => s + cent(c.valor), 0);
  if (Math.abs(cent(pelaNota) - cobrado) <= vivas.length) return null;
  const varios = cobrancas.length > 1;
  return `A nota saiu com valor diferente do boleto. Líquido pela nota: ${formatarMoeda(pelaNota)}. ${varios ? "Cobranças" : "Boleto"}: ${formatarMoeda(cobrado / 100)}. ${boletos.length > 1 ? "Os boletos não mudam sozinhos." : "O boleto não muda sozinho."}`;
}
