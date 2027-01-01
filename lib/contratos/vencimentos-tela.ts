/**
 * Os vencimentos que o formulário do contrato mostra (como no Conta Azul: "o primeiro e os próximos vencimentos"). Usa a
 * MESMA conta da previsão (lib/financeiro/contrato-previsao): a tela só traduz os campos digitados. Regra pura.
 */
import { dataPrimeiraVenda } from "@/lib/orcamentos/recorrencia";
import { PRAZO_PADRAO_DIAS, passoCobranca, competenciasDoContrato, vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";

export interface CamposVencimento {
  /** AAAA-MM-DD */
  inicio: string | null | undefined;
  fim?: string | null;
  periodicidade?: string | null;
  intervaloMeses?: number | null;
  diaFaturamento?: unknown;
  tipoVencimento?: string | null;
  diasAposVencimento?: unknown;
  diaFixoMes?: unknown;
  diaVencimento?: number | null;
  ajusteFinsDeSemana?: string | null;
  primeiroVencimento?: string | null;
}

/**
 * O vencimento que o formulário abre. O contrato da planilha traz só o dia do vencimento: ele abre como dia fixo do mês. Sem
 * isso, o campo dizia "Dia da geração" e, ao escolher o dia da geração, o vencimento da planilha se perdia sem aviso.
 */
export function vencimentoParaEditar(c: { diaFaturamento?: number | null; tipoVencimento?: string | null; diasAposVencimento?: number | null; diaFixoMes?: number | null; diaVencimento?: number | null }) {
  const soDaPlanilha = !c.tipoVencimento && c.diaFaturamento == null && c.diasAposVencimento == null && c.diaFixoMes == null && c.diaVencimento != null;
  if (soDaPlanilha) return { tipoVencimento: "DIA_FIXO_MES" as const, diaFixoMes: c.diaVencimento!, diasAposVencimento: undefined };
  // Sem prazo gravado, o contrato que fatura no dia 1 vence 30 dias depois (diasDoPrazo): o campo mostra o que vale
  const trinta = c.diaFaturamento === 1 && c.tipoVencimento !== "DIA_FIXO_MES" ? PRAZO_PADRAO_DIAS : undefined;
  return { tipoVencimento: (c.tipoVencimento ?? undefined) as "DIAS_APOS_FATURAMENTO" | "DIA_FIXO_MES" | undefined, diaFixoMes: c.diaFixoMes ?? undefined, diasAposVencimento: c.diasAposVencimento ?? trinta };
}

/** Dia fixo antes do dia da geração, no mesmo mês: a cobrança já nasce vencida */
export function vencimentoFixoAntesDaGeracao(tipo: unknown, diaFixo: unknown, diaGeracao: unknown): boolean {
  return tipo === "DIA_FIXO_MES" && Number(diaFixo) > 0 && Number(diaGeracao) > 0 && Number(diaFixo) < Number(diaGeracao);
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})/;
/** O dia civil à meia-noite UTC, como o banco guarda e a conta da previsão lê: igual no servidor e em qualquer fuso do navegador */
function civil(d: string | null | undefined): Date | null {
  const m = DIA.exec(d ?? "");
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}
const chave = (d: Date) => d.toISOString().slice(0, 10);
const numero = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Os primeiros `quantidade` vencimentos (AAAA-MM-DD); com `aPartirDe`, só os desse dia em diante. `doMesAtual`: contrato
 * novo com início no passado, em que os meses já passados não viram cobrança (a mesma regra da previsão)
 */
export function vencimentosPrevistos(c: CamposVencimento, o: { hoje: string; quantidade?: number; diaCliente?: number | null; aPartirDe?: string | null; doMesAtual?: boolean }): string[] {
  const inicio = civil(c.inicio), hoje = civil(o.hoje);
  if (!inicio || !hoje) return [];
  const passo = passoCobranca(c);
  const fim = civil(c.fim);
  const conta = {
    dataInicio: inicio, primeiroVencimento: civil(c.primeiroVencimento), diaFaturamento: numero(c.diaFaturamento), diaVencimento: c.diaVencimento ?? null,
    tipoVencimento: c.tipoVencimento ?? null, diasAposVencimento: numero(c.diasAposVencimento), diaFixoMes: numero(c.diaFixoMes),
    ajusteFinsDeSemana: c.ajusteFinsDeSemana ?? null,
  };
  // Sem término, a janela da previsão conta de hoje; o contrato que começa mais à frente conta do início dele
  const base = inicio > hoje ? inicio : hoje;
  return competenciasDoContrato(inicio, fim, base, passo)
    .filter(({ ano, mes }) => !o.doMesAtual || ano * 12 + mes >= hoje.getUTCFullYear() * 12 + hoje.getUTCMonth() + 1)
    .map(({ ano, mes }) => chave(vencimentoDaCompetencia(conta as unknown as Parameters<typeof vencimentoDaCompetencia>[0], ano, mes, o.diaCliente)))
    .filter((v) => !o.aPartirDe || v >= o.aPartirDe)
    .slice(0, o.quantidade ?? 4);
}

/** O aviso do formulário, igual na proposta e no contrato */
export const MSG_COBRANCA_JA_VENCIDA = "A cobrança já sai vencida. Mude o vencimento ou o dia da geração.";

/**
 * A 1ª cobrança do contrato novo vence antes da 1ª venda ("vencer sempre no dia 10" num contrato que começa no dia 15)?
 * Sem a data de início, vale a comparação dos dois dias.
 */
export function primeiraCobrancaJaVencida(c: CamposVencimento, o: { hoje: string; diaCliente?: number | null }): boolean {
  if (!c.inicio) return vencimentoFixoAntesDaGeracao(c.tipoVencimento, c.diaFixoMes, c.diaFaturamento);
  const venda = dataPrimeiraVenda(c.inicio, numero(c.diaFaturamento));
  const [vencimento] = vencimentosPrevistos(c, { ...o, quantidade: 1, doMesAtual: true });
  return !!venda && !!vencimento && vencimento < venda;
}
