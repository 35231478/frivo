/**
 * "Configurar cobrança" de vários contratos de uma vez (ensaio da virada, 24/12/2026). Os contratos que vêm da planilha
 * entram suspensos e sem o dia da geração, o serviço da nota, a conta e o envio automático: era abrir um por um, 2 min
 * cada. Regra PURA: o que muda em cada contrato, o que falta e quem fica como está. Campo vazio não muda nada, e só o
 * contrato SUSPENSO entra: ele não cobra nem gera previsão, então nada chega ao cliente até alguém reativar.
 */
import { z } from "zod";
import { vencimentoFixoAntesDaGeracao } from "@/lib/contratos/vencimentos-tela";
import { MAX_ATUALIZAR } from "@/lib/contratos/atualizar";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const FORMAS_DA_COBRANCA = ["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"] as const;
const id = z.string().min(1).max(40);

export const cobrancaLoteSchema = z.object({
  ids: z.array(id).min(1, "Selecione os contratos.").max(MAX_ATUALIZAR, `No máximo ${MAX_ATUALIZAR} contratos por vez.`),
  /** Só mostra o que mudaria */
  simular: z.boolean().optional(),
  diaFaturamento: z.number().int().min(1).max(31).nullish(),
  servicoId: id.nullish(),
  contaBancariaId: id.nullish(),
  formaPagamento: z.enum(FORMAS_DA_COBRANCA).nullish(),
  /** Só liga: desligar é um contrato por vez, na ficha */
  faturamentoAutomatico: z.boolean().optional(),
  aprovacaoAutomatica: z.boolean().optional(),
  emitirNfseAuto: z.boolean().optional(),
  emitirBoletoAuto: z.boolean().optional(),
}).strict();
export type CobrancaLote = Omit<z.infer<typeof cobrancaLoteSchema>, "ids" | "simular">;

export interface ContratoDaCobranca {
  status: string; valorMensal: number | null;
  diaFaturamento: number | null; diaVencimento: number | null; tipoVencimento: string | null; diaFixoMes: number | null;
  formaPagamento: string | null; contaBancariaId: string | null;
  faturamentoAutomatico: boolean; aprovacaoAutomatica: boolean; emitirNfseAuto: boolean; emitirBoletoAuto: boolean;
  /** Serviço de cada item da cobrança (null = o item sem serviço do catálogo) */
  servicos: (string | null)[];
}
export interface NomesDaCobranca { servico?: string; conta?: string }
export interface PlanoDaCobranca {
  /** O que gravar no contrato; vazio e sem `servico` = nada muda */
  dados: Partial<Pick<ContratoDaCobranca, "diaFaturamento" | "tipoVencimento" | "diaFixoMes" | "formaPagamento" | "contaBancariaId" | "faturamentoAutomatico" | "aprovacaoAutomatica" | "emitirNfseAuto" | "emitirBoletoAuto">>;
  /** Preencher os itens sem serviço com o escolhido */
  servico: boolean;
  mudancas: string[]; avisos: string[];
  /** Por que o contrato fica como está */
  motivo: string | null;
}

export const SO_SUSPENSO = "Só o contrato suspenso: o ativo se edita na ficha dele";
export const NADA_A_MUDAR = "Já está assim";
const AUTOMACAO = { faturamentoAutomatico: "Faturamento automático", aprovacaoAutomatica: "Aprovação sem o cliente", emitirNfseAuto: "NFS-e sozinha", emitirBoletoAuto: "Boleto sozinho" } as const;
export const textoDiaGeracao = (dia: number) => (dia === 31 ? "último dia do mês" : `dia ${dia}`);

/** Alguma coisa foi escolhida na janela? */
export const temEscolha = (e: CobrancaLote) =>
  !!(e.diaFaturamento || e.servicoId || e.contaBancariaId || e.formaPagamento || e.faturamentoAutomatico || e.aprovacaoAutomatica || e.emitirNfseAuto || e.emitirBoletoAuto);

export function planoDaCobranca(c: ContratoDaCobranca, e: CobrancaLote, nomes: NomesDaCobranca = {}): PlanoDaCobranca {
  const plano: PlanoDaCobranca = { dados: {}, servico: false, mudancas: [], avisos: [], motivo: null };
  if (c.status !== "SUSPENSO") return { ...plano, motivo: SO_SUSPENSO };
  const { dados, mudancas, avisos } = plano;
  if (e.diaFaturamento && e.diaFaturamento !== c.diaFaturamento) {
    dados.diaFaturamento = e.diaFaturamento;
    mudancas.push(`Geração: ${textoDiaGeracao(e.diaFaturamento)}`);
  }
  // Com o dia da geração, sem um dia fixo o vencimento passaria a contar da geração: o dia de vencimento do contrato fica
  if ((dados.diaFaturamento ?? c.diaFaturamento) && !c.tipoVencimento && c.diaVencimento) {
    dados.tipoVencimento = "DIA_FIXO_MES"; dados.diaFixoMes = c.diaVencimento;
    mudancas.push(`Vencimento: sempre no ${textoDiaGeracao(c.diaVencimento)}`);
  }
  if (e.servicoId && c.servicos.some((s) => !s)) { plano.servico = true; mudancas.push(`Serviço: ${nomes.servico ?? "o escolhido"}`); }
  if (e.formaPagamento && e.formaPagamento !== c.formaPagamento) { dados.formaPagamento = e.formaPagamento; mudancas.push(`Pagamento: ${LABELS_FORMA_PAGAMENTO[e.formaPagamento] ?? e.formaPagamento}`); }
  if (e.contaBancariaId && e.contaBancariaId !== c.contaBancariaId) { dados.contaBancariaId = e.contaBancariaId; mudancas.push(`Conta: ${nomes.conta ?? "a escolhida"}`); }
  // As etapas só valem com o faturamento automático ligado (a mesma regra do formulário)
  const automatico = !!e.faturamentoAutomatico || c.faturamentoAutomatico;
  for (const [k, rotulo] of Object.entries(AUTOMACAO) as [keyof typeof AUTOMACAO, string][]) {
    if (!e[k] || c[k] || (k !== "faturamentoAutomatico" && !automatico)) continue;
    dados[k] = true; mudancas.push(rotulo);
  }
  if (!mudancas.length) return { ...plano, motivo: NADA_A_MUDAR };

  const geracao = dados.diaFaturamento ?? c.diaFaturamento;
  if (automatico && !c.valorMensal) avisos.push("Sem valor: nada será cobrado.");
  if (automatico && !geracao) avisos.push("Sem dia da geração: a cobrança sai no dia do vencimento.");
  if (vencimentoFixoAntesDaGeracao(dados.tipoVencimento ?? c.tipoVencimento, dados.diaFixoMes ?? c.diaFixoMes, geracao)) avisos.push("A cobrança já sai vencida: o vencimento cai antes do dia da geração.");
  if ((dados.emitirNfseAuto || c.emitirNfseAuto) && !plano.servico && c.servicos.some((s) => !s)) avisos.push("Sem serviço do catálogo: a NFS-e fica pendente.");
  return plano;
}

export interface LinhaCobranca { id: string; numero: string; cliente: string; mudancas: string[]; avisos: string[]; motivo: string | null }
export const textoResultadoCobranca = (feitos: number, falhas: number) => {
  const ok = feitos === 1 ? "1 contrato configurado." : `${feitos} contratos configurados.`;
  return falhas ? `${ok} ${falhas === 1 ? "1 não mudou." : `${falhas} não mudaram.`}` : ok;
};
