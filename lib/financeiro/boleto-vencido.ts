/**
 * O boleto vencido para quem paga e para quem cobra. Fica fora de boleto-situacao.ts, que é da emissão do Inter e não muda.
 */
import { ehDiaUtil, feriadosNacionais, nomeDoFeriado } from "@/lib/dias-uteis";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";

/** Os feriados que a empresa cadastrou (lib/atendimento/prazo-server, feriadosDaEmpresa) */
interface Feriados { datas: ReadonlySet<string>; todoAno: ReadonlySet<string> }

const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Dia em que o banco não abre: fim de semana, feriado nacional, Carnaval, Corpus Christi ou feriado da empresa */
function semBanco(dia: string, f?: Feriados): boolean {
  if (!ehDiaUtil(dia) || f?.datas.has(dia) || f?.todoAno.has(dia.slice(5))) return true;
  const sexta = [...feriadosNacionais(Number(dia.slice(0, 4)))].find((d) => nomeDoFeriado(d) === "Sexta-feira Santa")!;
  return [-46, -45, 62].some((n) => dia === somar(sexta, n));
}

/**
 * O boleto em aberto está em atraso? Passou do vencimento e, se ele caiu em dia sem banco, também do primeiro dia útil
 * (até lá o banco recebe sem multa nem juros).
 */
export function boletoComAtraso(vencimento: Date | string | null | undefined, feriados?: Feriados, agora: Date = new Date()): boolean {
  if (!vencimento) return false;
  let limite = chaveDiaCivil(vencimento);
  // Uma sequência de feriados cadastrados não passa disso: a busca sempre termina
  for (let i = 0; i < 30 && semBanco(limite, feriados); i++) limite = somar(limite, 1);
  return chaveDiaBR(agora) > limite;
}

/** O que o cliente lê no boleto vencido. Sem número: a multa e os juros são os gravados no boleto, e quem calcula é o banco */
export const MSG_BOLETO_VENCIDO = "Boleto vencido. A multa e os juros previstos nele entram no pagamento, calculados pelo banco.";
/** Editar vencimento de um boleto vencido */
export const MSG_VENCIMENTO_TIRA_ENCARGOS = "Boleto vencido: com o vencimento novo, o banco deixa de cobrar a multa e os juros do atraso. Para cobrar os dois, usar Renegociar.";
export const MSG_VENCIMENTO_SEM_AVISO = "O cliente não recebe aviso da mudança. Depois de salvar, enviar o boleto pelo WhatsApp ou pelo e-mail.";
