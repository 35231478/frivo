/**
 * EXECUÇÃO DO CONTRATO com órgão público ou Sistema S — quanto do valor contratado já foi faturado e quanto falta.
 * Conta pura (servidor e testes); nada é gravado nem digitado: tudo sai das cobranças e das faturas do contrato.
 *
 *  - contratado: cada parcela da vigência pelo valor DELA. A já faturada vale o que foi medido mais a glosa; a que falta,
 *    o previsto. Por isso o aditivo e o reajuste no meio do ano não reescrevem o que já passou (o "valor de agora x
 *    parcelas" reescrevia).
 *  - glosa: o desconto da fatura além do desconto do próprio contrato.
 *  - saldo: contratado − faturado. No contrato encerrado, as parcelas canceladas contam: é o saldo que não foi executado.
 */
import { competenciasDoContrato, passoCobranca, type Repeticao } from "@/lib/financeiro/contrato-previsao";

export interface ParcelaDaExecucao {
  ano: number; mes: number; status: string; valor: number;
  /** A fatura que cobrou esta parcela: o líquido dela, as retenções na fonte e o desconto. null = ainda não faturada */
  fatura: { liquido: number; retencoes: number; desconto: number } | null;
}
export interface Execucao {
  /** null = contrato sem data de término: não há valor total nem saldo */
  contratado: number | null; faturado: number; glosa: number; retido: number; recebido: number; aReceber: number;
  saldo: number | null; percentual: number | null; parcelas: { faturadas: number; total: number | null };
  encerrado: boolean;
  /** Contrato com valor global: a soma das cobranças da vigência, quando é diferente dele. Passou = falta atualizar o global */
  soma?: { valor: number; passou: boolean } | null;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ENCERRADOS = ["ENCERRADO", "CANCELADO"];

export function execucaoDoContrato(c: Repeticao & {
  status: string; dataInicio: Date; dataFim: Date | null; valorMensal: number;
  /** O desconto do próprio contrato em cada cobrança (não é glosa) */
  descontoMensal: number;
  recebido: number; aReceber: number; parcelas: ParcelaDaExecucao[];
}): Execucao {
  const encerrado = ENCERRADOS.includes(c.status);
  const porMes = new Map(c.parcelas.map((p) => [`${p.ano}-${p.mes}`, p]));
  let contratado = 0, faturado = 0, glosa = 0, retido = 0, faturadas = 0, total = 0;
  const partesDaFatura = (p: ParcelaDaExecucao) => {
    // A conta guarda o que entra (sem as retenções); a proporção dela na fatura traz o bruto desta parcela
    const base = p.fatura ? p.fatura.liquido - p.fatura.retencoes : 0;
    const parte = p.fatura && base > 0 ? p.valor / base : 1;
    const bruto = p.fatura ? r2(p.fatura.liquido * parte) : p.valor;
    const cortado = p.fatura && parte > 0.999 ? r2(Math.max(0, p.fatura.desconto - c.descontoMensal)) : 0;
    return { parte, bruto, cortado };
  };
  const somarFaturada = (p: ParcelaDaExecucao) => {
    const { parte, bruto, cortado } = partesDaFatura(p);
    faturado += bruto; glosa += cortado; retido += p.fatura ? r2(p.fatura.retencoes * parte) : 0; contratado += bruto + cortado; faturadas++;
  };
  const vistas = new Set<string>();
  // Sem término, só as já faturadas entram (a lista não tem fim)
  for (const { ano, mes } of c.dataFim ? competenciasDoContrato(c.dataInicio, c.dataFim, undefined, passoCobranca(c)) : []) {
    const k = `${ano}-${mes}`, p = porMes.get(k);
    vistas.add(k); total++;
    if (p && p.status !== "PREVISTO" && p.status !== "CANCELADO") somarFaturada(p);
    // Fatura aprovada e ainda sem nota (a conta segue prevista): a glosa e a retenção não diminuem o que foi contratado
    else if (p?.fatura && p.status === "PREVISTO" && !encerrado) { const { bruto, cortado } = partesDaFatura(p); contratado += bruto + cortado; }
    // No encerrado, a última parcela pode ter ficado só com o proporcional: o contratado do mês é o valor cheio
    else contratado += p ? (encerrado ? Math.max(p.valor, c.valorMensal) : p.status === "CANCELADO" ? c.valorMensal : p.valor) : c.valorMensal;
  }
  // Faturada fora da vigência de agora (o término foi antecipado): aconteceu, conta
  for (const p of c.parcelas) if (!vistas.has(`${p.ano}-${p.mes}`) && p.status !== "PREVISTO" && p.status !== "CANCELADO") somarFaturada(p);
  contratado = r2(contratado); faturado = r2(faturado);
  return {
    contratado: c.dataFim ? contratado : null, faturado, glosa: r2(glosa), retido: r2(retido), recebido: r2(c.recebido), aReceber: r2(c.aReceber),
    saldo: c.dataFim ? r2(Math.max(0, contratado - faturado)) : null,
    percentual: c.dataFim && contratado > 0 ? Math.round((faturado / contratado) * 1000) / 10 : null,
    parcelas: { faturadas, total: c.dataFim ? total : null }, encerrado,
  };
}

/**
 * O valor global assinado manda no contratado e no saldo; a soma das cobranças aparece ao lado quando é outra. A soma
 * acima do global quer dizer que o contrato foi renovado, reajustado ou aditado e o valor global ficou o de antes.
 */
export function comValorGlobal(e: Execucao, valorGlobal: number | null | undefined): Execucao {
  if (!valorGlobal || !(valorGlobal > 0)) return e;
  // Um centavo por parcela é arredondamento, não diferença
  const folga = Math.max(0.01, (e.parcelas.total ?? 0) * 0.01) + 0.001;
  const dif = e.contratado == null ? 0 : e.contratado - valorGlobal;
  return {
    ...e, contratado: r2(valorGlobal), saldo: r2(Math.max(0, valorGlobal - e.faturado)),
    percentual: Math.round((e.faturado / valorGlobal) * 1000) / 10,
    soma: e.contratado != null && Math.abs(dif) > folga ? { valor: e.contratado, passou: dif > 0 } : null,
  };
}
