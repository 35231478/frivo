/**
 * D-28 (fiscalização do PMOC) — a APROVAÇÃO do registro do mês pelo responsável técnico, no sistema. Regras puras.
 *
 *  - opcional: o registro do mês sai igual sem ela (as linhas de assinatura continuam no PDF);
 *  - só o RT do plano aprova (o usuário ligado ao técnico que é o RT), e só o mês já encerrado da vigência;
 *  - o PDF diz quem aprovou, com o registro e a data, sem dizer que substitui a assinatura;
 *  - desfazer é do próprio RT; aprovar de novo grava a data nova.
 */
import { dataBR } from "@/lib/pmoc";
import { competenciaValida } from "@/lib/pmoc-relatorio-mensal";

export const MSG_SO_RT = "Só o responsável técnico do plano aprova o mês. O usuário precisa estar ligado ao técnico que é o RT.";
export const MSG_MES_APROVACAO = "Só o mês já encerrado da vigência pode ser aprovado.";
export const MSG_PLANO_PUBLICADO = "Publique o plano antes de aprovar o mês.";
export const MSG_SEM_APROVACAO = "Este mês não está aprovado.";

/** O mês pode ser aprovado hoje: é da vigência e já terminou */
export function mesAprovavel(mes: unknown, plano: { dataInicio: string; dataExpiracao: string }, hoje: string): mes is string {
  return competenciaValida(mes, plano, hoje) && mes < hoje.slice(0, 7);
}

const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const diaBR = (d: Date) => dataBR(d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }));

/** "Aprovado no sistema por Paula Rezende · CREA GO-0000123/D em 05/01/2027 às 14:32." */
export function textoDaAprovacao(a: { rtNome: string; rtRegistro: string | null; aprovadoEm: Date | string }): string {
  const em = new Date(a.aprovadoEm);
  return `Aprovado no sistema por ${[a.rtNome, a.rtRegistro].filter(Boolean).join(" · ")} em ${diaBR(em)} às ${hora(em)}.`;
}
