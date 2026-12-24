/**
 * O vencimento em fim de semana ou feriado: o boleto pode ser pago no dia útil seguinte sem multa nem juros (Lei
 * 7.089/1983). Puro: o formulário, Importações, a lista e o detalhe dizem o mesmo. Só avisa: a data da conta não muda, e a
 * situação segue o vencimento, como no Conta Azul.
 *
 * Além dos feriados nacionais, os dois dias de Carnaval e o Corpus Christi, em que os bancos não abrem. Feriado estadual e
 * municipal não entram: não há cadastro. Imposto (DARF, GPS) pode ser o contrário, antecipado: por isso o texto diz "boleto".
 */
import { ehDiaUtil, feriadosNacionais, nomeDoFeriado } from "@/lib/dias-uteis";

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
const somar = (chave: string, dias: number) => new Date(Date.parse(`${chave}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
const semana = (chave: string) => SEMANA[new Date(`${chave}T00:00:00Z`).getUTCDay()];
const diaMes = (chave: string) => `${chave.slice(8, 10)}/${chave.slice(5, 7)}`;
const ehDia = (chave: string | null | undefined): chave is string => !!chave && /^\d{4}-\d{2}-\d{2}$/.test(chave) && !Number.isNaN(Date.parse(`${chave}T00:00:00Z`));

/** "Carnaval" ou "Corpus Christi" no dia, contados da Sexta-feira Santa (dois dias antes da Páscoa) */
function diaSemBanco(chave: string): string | null {
  const sexta = [...feriadosNacionais(Number(chave.slice(0, 4)))].find((d) => nomeDoFeriado(d) === "Sexta-feira Santa")!;
  if (chave === somar(sexta, -46) || chave === somar(sexta, -45)) return "Carnaval";
  return chave === somar(sexta, 62) ? "Corpus Christi" : null;
}

/** O último dia para pagar o boleto sem juros: o próprio vencimento ou o dia útil seguinte */
export function ultimoDiaSemJuros(vencimento: string): string {
  let d = vencimento;
  while (!ehDiaUtil(d) || diaSemBanco(d)) d = somar(d, 1);
  return d;
}

/** "Domingo. Boleto sem juros até segunda, 16/11." ou null, no dia útil */
export function avisoVencimentoSemBanco(vencimento: string | null | undefined): string | null {
  if (!ehDia(vencimento)) return null;
  const ate = ultimoDiaSemJuros(vencimento);
  if (ate === vencimento) return null;
  const feriado = nomeDoFeriado(vencimento) ?? diaSemBanco(vencimento), dia = semana(vencimento);
  return `${feriado ? `Feriado: ${feriado}` : dia[0].toUpperCase() + dia.slice(1)}. Boleto sem juros até ${semana(ate)}, ${diaMes(ate)}.`;
}

/** "sem juros até 23/11", ou "até hoje" no último dia; null antes do vencimento, no dia útil e depois do prazo */
export function textoSemJuros(vencimento: string | null | undefined, hoje: string): string | null {
  if (!ehDia(vencimento) || vencimento >= hoje) return null;
  const ate = ultimoDiaSemJuros(vencimento);
  return hoje > ate ? null : `sem juros até ${hoje === ate ? "hoje" : diaMes(ate)}`;
}
