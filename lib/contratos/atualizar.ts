/**
 * "Atualizar contratos" (pedido do Edione, 23/12, como no Conta Azul): renovar por mais meses e aplicar o reajuste anual
 * dos contratos escolhidos, numa janela só. Regras puras: o que muda em cada um e por que os outros ficam como estão.
 */
import { textoCompetencia, type SugestaoReajuste } from "@/lib/contratos/reajuste";
import { fimMaisMeses } from "@/lib/contratos/renovacao";

export interface ContratoEscolhido { id: string; numero: string; cliente: string }
export type ReajusteAberto = SugestaoReajuste & { contratoId: string; numero?: string; cliente?: string };
export interface LinhaAtualizar { contrato: ContratoEscolhido; reajuste: ReajusteAberto }
export interface LinhaSemReajuste { contrato: ContratoEscolhido; motivo: string }

export const MOTIVO_SEM_REAJUSTE = "Sem reajuste anual para aplicar";

/** O marcado em outra página da lista chega só com o id: o número vem do reajuste em aberto, quando há */
const DE_OUTRA_PAGINA = "Contrato de outra página";

/** O que impede de aplicar agora, com as palavras da tela de Reajustes */
const IMPEDIMENTO = { PERCENTUAL: "Falta informar o percentual do reajuste", RENOVACAO: "O contrato termina antes da primeira cobrança com o valor novo: renove junto", ACEITE: "Falta registrar o aceite do cliente" } as const;

/** O reajuste entra? null = entra; senão, o motivo. `renovando`: a vigência nova resolve o "termina antes" */
function motivoDoReajuste(r: ReajusteAberto | undefined, renovando: boolean): string | null {
  if (!r) return MOTIVO_SEM_REAJUSTE;
  if (r.falta && !(r.falta === "RENOVACAO" && renovando)) return IMPEDIMENTO[r.falta];
  // A falta mostrada é uma só, e a renovação vem antes do aceite: renovando, o aceite que falta ainda impede
  if (r.falta === "RENOVACAO" && r.exigeAceite && !r.aceite) return IMPEDIMENTO.ACEITE;
  // O do mês que vem já pode ser aplicado (`aplicavel`); o que ainda vai chegar, não
  if (!(r.aplicavel ?? r.situacao !== "EM_BREVE") && !r.falta) return `O reajuste vale a partir de ${textoCompetencia(r.aniversario)}`;
  return null;
}

/** Pendente, adiado e o do mês que vem entram; o que ainda vai chegar e o sem reajuste em aberto ficam, com o motivo */
export function separarParaAtualizar(escolhidos: readonly ContratoEscolhido[], abertos: readonly ReajusteAberto[]): { atualizar: LinhaAtualizar[]; fora: LinhaSemReajuste[] } {
  const { linhas, fora } = planoDeAtualizacao(escolhidos, { reajustes: abertos, vigencias: [], renovarMeses: null, reajustar: true });
  return { atualizar: linhas.map((l) => ({ contrato: l.contrato, reajuste: l.reajuste! })), fora };
}

/** Seleção máxima da janela: os contratos vão um a um, e cada um recalcula as previsões */
export const MAX_ATUALIZAR = 100;

export interface VigenciaDoContrato { contratoId: string; numero: string; cliente: string; fim: string | null; renovavel: boolean }
export interface LinhaPlano {
  contrato: ContratoEscolhido;
  /** Vai renovar: do fim de agora ao novo */
  renovacao: { fim: string; fimNovo: string } | null;
  reajuste: ReajusteAberto | null;
  /** O que foi pedido e não entra neste contrato (o resto dele muda) */
  aviso: string | null;
}

/**
 * O que "Atualizar contratos" vai fazer com cada escolhido, como no Conta Azul: renovar por mais meses, reajustar ou os
 * dois, cada um com a sua chave. Quem não muda em nada vai para `fora`, com o motivo.
 */
export function planoDeAtualizacao(escolhidos: readonly ContratoEscolhido[], o: {
  reajustes: readonly ReajusteAberto[]; vigencias: readonly VigenciaDoContrato[]; renovarMeses: number | null; reajustar: boolean;
}): { linhas: LinhaPlano[]; fora: LinhaSemReajuste[] } {
  const reajustes = new Map(o.reajustes.map((r) => [r.contratoId, r])), vigencias = new Map(o.vigencias.map((v) => [v.contratoId, v]));
  const linhas: LinhaPlano[] = [], fora: LinhaSemReajuste[] = [];
  for (const e of escolhidos) {
    const r = reajustes.get(e.id), v = vigencias.get(e.id);
    const contrato = { id: e.id, numero: e.numero || v?.numero || r?.numero || DE_OUTRA_PAGINA, cliente: e.cliente || v?.cliente || r?.cliente || "" };
    const renova = o.renovarMeses != null && !!v?.renovavel && !!v.fim;
    const semRenovar = o.renovarMeses == null || renova ? null : v && !v.fim ? "Vigência indeterminada: não há o que renovar" : "Só o contrato ativo se renova";
    const semReajuste = o.reajustar ? motivoDoReajuste(r, renova) : null;
    const reajusta = o.reajustar && !semReajuste;
    if (!renova && !reajusta) { fora.push({ contrato, motivo: semReajuste ?? semRenovar ?? "Nada a atualizar" }); continue; }
    linhas.push({
      contrato, reajuste: reajusta ? r! : null,
      renovacao: renova ? { fim: v!.fim!, fimNovo: fimMaisMeses(v!.fim!, o.renovarMeses!) } : null,
      // "Sem reajuste" num contrato que renova é o normal: só o que falta fazer vira aviso
      aviso: semRenovar ?? (semReajuste && semReajuste !== MOTIVO_SEM_REAJUSTE ? semReajuste : null),
    });
  }
  return { linhas, fora };
}

/** "3 contratos atualizados. 1 não mudou." */
export function textoResultadoAtualizar(feitos: number, falhas: number): string {
  const ok = feitos === 1 ? "1 contrato atualizado." : `${feitos} contratos atualizados.`;
  return falhas ? `${ok} ${falhas === 1 ? "1 não mudou." : `${falhas} não mudaram.`}` : ok;
}
