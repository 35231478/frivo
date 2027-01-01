/**
 * "Atualizar contratos" (pedido do Edione, 23/12, como no Conta Azul): renovar por mais meses e aplicar o reajuste anual
 * dos contratos escolhidos, numa janela só. Regras puras: o que muda em cada um e por que os outros ficam como estão.
 */
import { textoCompetencia, textoIndice, valorNovoDe, type Competencia, type SugestaoReajuste } from "@/lib/contratos/reajuste";
import type { DescontoContrato, ItemContrato } from "@/lib/contratos/itens";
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

/** O que o percentual informado na janela encontra no contrato: a base da conta e o que impede (o servidor confere de novo) */
export interface BaseDoPercentual {
  valorMensal: number; itens: readonly ItemContrato[]; desconto: DescontoContrato;
  /** O índice combinado no reajuste anual, quando há */
  indice: string | null;
  /** O aniversário em aberto (ou no mês que vem) que este percentual decide; null = reajuste avulso */
  aniversario: Competencia | null;
  /** O mesmo, com a vigência renovada: o primeiro aniversário pode cair depois do fim de agora */
  aniversarioRenovando?: Competencia | null;
  /** Renovando junto, a 1ª cobrança com o valor novo, do percentual informado ou do previsto: a da vigência nova */
  valeDesdeRenovando?: Competencia | null;
  /** TERMINA e INATIVO se resolvem quando o contrato renova junto */
  impede: "SEM_VALOR" | "ACEITE" | "INATIVO" | "TERMINA" | null;
}
export interface PercentualInformado { indice: string; percentual: number }
export interface VigenciaDoContrato { contratoId: string; numero: string; cliente: string; fim: string | null; renovavel: boolean; base?: BaseDoPercentual }
export interface LinhaPlano {
  contrato: ContratoEscolhido;
  /** Vai renovar: do fim de agora ao novo */
  renovacao: { fim: string; fimNovo: string } | null;
  reajuste: ReajusteAberto | null;
  /** Vai reajustar com o percentual informado na janela, no lugar do previsto */
  informado: (PercentualInformado & { valorAtual: number; valorNovo: number; aniversario: Competencia | null }) | null;
  /** Renova e reajusta: a 1ª cobrança com o valor novo */
  valeDesde: Competencia | null;
  /** O que foi pedido e não entra neste contrato (o resto dele muda) */
  aviso: string | null;
}

const IMPEDE_INFORMADO = {
  SEM_VALOR: "O contrato está sem valor", ACEITE: "Pede o aceite do cliente: reajuste em Contratos › Reajustes",
  INATIVO: "Só o contrato ativo se reajusta", TERMINA: IMPEDIMENTO.RENOVACAO,
} as const;

/** O percentual informado entra neste contrato? null = entra; senão, o motivo */
function motivoDoInformado(b: BaseDoPercentual | undefined, renovando: boolean): string | null {
  if (!b) return "Contrato não encontrado. Atualize a página.";
  if (!b.impede || (renovando && (b.impede === "TERMINA" || b.impede === "INATIVO"))) return null;
  return IMPEDE_INFORMADO[b.impede];
}

/**
 * O que "Atualizar contratos" vai fazer com cada escolhido, como no Conta Azul: renovar por mais meses, reajustar ou os
 * dois, cada um com a sua chave. O reajuste é o anual previsto de cada um ou, com `informado`, o mesmo percentual em
 * todos (a conta do Renovar contrato). Quem não muda em nada vai para `fora`, com o motivo.
 */
export function planoDeAtualizacao(escolhidos: readonly ContratoEscolhido[], o: {
  reajustes: readonly ReajusteAberto[]; vigencias: readonly VigenciaDoContrato[]; renovarMeses: number | null; reajustar: boolean;
  informado?: PercentualInformado | null;
}): { linhas: LinhaPlano[]; fora: LinhaSemReajuste[] } {
  const reajustes = new Map(o.reajustes.map((r) => [r.contratoId, r])), vigencias = new Map(o.vigencias.map((v) => [v.contratoId, v]));
  const linhas: LinhaPlano[] = [], fora: LinhaSemReajuste[] = [];
  for (const e of escolhidos) {
    const r = reajustes.get(e.id), v = vigencias.get(e.id);
    const contrato = { id: e.id, numero: e.numero || v?.numero || r?.numero || DE_OUTRA_PAGINA, cliente: e.cliente || v?.cliente || r?.cliente || "" };
    const renova = o.renovarMeses != null && !!v?.renovavel && !!v.fim;
    const semRenovar = o.renovarMeses == null || renova ? null : v && !v.fim ? "Vigência indeterminada: não há o que renovar" : "Só o contrato ativo se renova";
    const informado = o.reajustar ? o.informado ?? null : null;
    const semReajuste = !o.reajustar ? null : informado ? motivoDoInformado(v?.base, renova) : motivoDoReajuste(r, renova);
    const reajusta = o.reajustar && !semReajuste;
    if (!renova && !reajusta) { fora.push({ contrato, motivo: semReajuste ?? semRenovar ?? "Nada a atualizar" }); continue; }
    linhas.push({
      contrato, reajuste: reajusta && !informado ? r! : null,
      informado: reajusta && informado ? { ...informado, valorAtual: v!.base!.valorMensal, valorNovo: valorNovoDe(v!.base!, informado.percentual), aniversario: (renova ? v!.base!.aniversarioRenovando : null) ?? v!.base!.aniversario } : null,
      valeDesde: renova && reajusta ? v!.base?.valeDesdeRenovando ?? null : null,
      renovacao: renova ? { fim: v!.fim!, fimNovo: fimMaisMeses(v!.fim!, o.renovarMeses!) } : null,
      // "Sem reajuste" num contrato que renova é o normal: só o que falta fazer vira aviso
      aviso: semRenovar ?? (semReajuste && semReajuste !== MOTIVO_SEM_REAJUSTE ? semReajuste : null) ?? (reajusta && informado ? outroIndice(v?.base?.indice, informado.indice) : null),
    });
  }
  return { linhas, fora };
}

/** Vários contratos com o mesmo índice: quem combinou outro entra, mas a linha avisa */
const outroIndice = (doContrato: string | null | undefined, escolhido: string) =>
  doContrato && doContrato !== escolhido && escolhido !== "PERCENTUAL_FIXO" ? `Índice do contrato: ${textoIndice(doContrato)}` : null;

/** O índice que a janela sugere: o dos contratos, quando é um só */
export function indiceDosContratos(vigencias: readonly VigenciaDoContrato[]): string {
  const indices = new Set(vigencias.map((v) => v.base?.indice ?? null));
  return (indices.size === 1 && [...indices][0]) || "PERCENTUAL_FIXO";
}

/** "3 contratos atualizados. 1 não mudou." */
export function textoResultadoAtualizar(feitos: number, falhas: number): string {
  const ok = feitos === 1 ? "1 contrato atualizado." : `${feitos} contratos atualizados.`;
  return falhas ? `${ok} ${falhas === 1 ? "1 não mudou." : `${falhas} não mudaram.`}` : ok;
}
