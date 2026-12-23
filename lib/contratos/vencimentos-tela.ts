/**
 * Os vencimentos que o formulário do contrato mostra (como no Conta Azul: "o primeiro e os próximos vencimentos"). Usa a
 * MESMA conta da previsão (lib/financeiro/contrato-previsao): a tela só traduz os campos digitados. Regra pura.
 */
import { MESES_POR_PERIODICIDADE, competenciasDoContrato, vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";

export interface CamposVencimento {
  /** AAAA-MM-DD */
  inicio: string | null | undefined;
  fim?: string | null;
  periodicidade?: string | null;
  diaFaturamento?: unknown;
  tipoVencimento?: string | null;
  diasAposVencimento?: unknown;
  diaFixoMes?: unknown;
  diaVencimento?: number | null;
  ajusteFinsDeSemana?: string | null;
  primeiroVencimento?: string | null;
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})/;
/** O dia civil como a data local (a conta da previsão lê ano, mês e dia locais) */
function local(d: string | null | undefined): Date | null {
  const m = DIA.exec(d ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
const chave = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const numero = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Os primeiros `quantidade` vencimentos (AAAA-MM-DD); com `aPartirDe`, só os desse dia em diante */
export function vencimentosPrevistos(c: CamposVencimento, o: { hoje: string; quantidade?: number; diaCliente?: number | null; aPartirDe?: string | null }): string[] {
  const inicio = local(c.inicio), hoje = local(o.hoje);
  if (!inicio || !hoje) return [];
  const passo = MESES_POR_PERIODICIDADE[c.periodicidade ?? ""] ?? 1;
  const fim = local(c.fim);
  const conta = {
    dataInicio: inicio, primeiroVencimento: local(c.primeiroVencimento), diaFaturamento: numero(c.diaFaturamento), diaVencimento: c.diaVencimento ?? null,
    tipoVencimento: c.tipoVencimento ?? null, diasAposVencimento: numero(c.diasAposVencimento), diaFixoMes: numero(c.diaFixoMes),
    ajusteFinsDeSemana: c.ajusteFinsDeSemana ?? null,
  };
  // Sem término, a janela da previsão conta de hoje; o contrato que começa mais à frente conta do início dele
  const base = inicio > hoje ? inicio : hoje;
  return competenciasDoContrato(inicio, fim, base, passo)
    .map(({ ano, mes }) => chave(vencimentoDaCompetencia(conta as unknown as Parameters<typeof vencimentoDaCompetencia>[0], ano, mes, o.diaCliente)))
    .filter((v) => !o.aPartirDe || v >= o.aPartirDe)
    .slice(0, o.quantidade ?? 4);
}
