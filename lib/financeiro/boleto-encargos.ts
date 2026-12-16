/**
 * Multa e juros do boleto. A empresa guarda os dela (Configurações › Banco Inter; padrão de fábrica 2% de
 * multa e 1% de juros ao mês). Na emissão, outros valores só com a permissão Financeiro › "Mudar multa e
 * juros do boleto". Arquivo puro: serve à tela e ao servidor.
 */
export interface Encargos { multaPercentual: number; jurosPercentualMes: number }

export const ENCARGOS_FABRICA: Encargos = { multaPercentual: 2, jurosPercentualMes: 1 };
/** Teto de cada um (%): barra o erro de digitação (20 em vez de 2,0) */
export const ENCARGO_MAXIMO = 10;

const centavos = (n: number) => Math.round(n * 100);
export const encargoValido = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= ENCARGO_MAXIMO;

const pct = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
/** "Multa de 2% e juros de 1% ao mês" (zero: "Sem multa", "sem juros") */
export function textoEncargos(e: Encargos): string {
  const multa = e.multaPercentual > 0 ? `Multa de ${pct(e.multaPercentual)}%` : "Sem multa";
  const juros = e.jurosPercentualMes > 0 ? `juros de ${pct(e.jurosPercentualMes)}% ao mês` : "sem juros";
  return `${multa} e ${juros}`;
}

/**
 * Os encargos de uma emissão: o padrão da empresa; o que vier diferente só vale para quem pode mudar.
 * Devolve o erro em texto para a tela (permissão ou valor fora da faixa).
 */
export function encargosDaEmissao(
  padrao: Encargos, pedido: Partial<Encargos>, podeMudar: boolean,
): { ok: true; encargos: Encargos } | { ok: false; erro: string; status: number } {
  const e: Encargos = {
    multaPercentual: pedido.multaPercentual ?? padrao.multaPercentual,
    jurosPercentualMes: pedido.jurosPercentualMes ?? padrao.jurosPercentualMes,
  };
  if (!encargoValido(e.multaPercentual) || !encargoValido(e.jurosPercentualMes)) {
    return { ok: false, status: 400, erro: `Multa e juros vão de 0 a ${ENCARGO_MAXIMO}%.` };
  }
  const mudou = centavos(e.multaPercentual) !== centavos(padrao.multaPercentual) || centavos(e.jurosPercentualMes) !== centavos(padrao.jurosPercentualMes);
  if (mudou && !podeMudar) {
    return { ok: false, status: 403, erro: `Sem permissão para mudar a multa e os juros. O padrão da empresa é: ${textoEncargos(padrao).toLowerCase()}.` };
  }
  return { ok: true, encargos: e };
}
