/**
 * A32 — Equipamentos › Visão geral (escritório), as regras PURAS. As seções são as mesmas da ficha do app (a foto, os
 * selos, as pendências, os últimos atendimentos, as medições, as peças trocadas, a unidade externa e os dados técnicos
 * com "falta"), com os mesmos dados (lib/execucao/ficha-equipamento › fichasDeEquipamentos) e as mesmas regras de
 * apresentação (lib/tecnico/ficha-equipamento). O que o escritório tem a mais: os VALORES do equipamento.
 *
 * Valores = o que já foi cobrado por causa DESTE equipamento:
 *  - peças e materiais lançados nele e cobrados à parte na OS (o item cobrado que nasceu do material);
 *  - serviços adicionais lançados nele: "Cobrar" soma no total; "A avaliar" aparece à parte (ainda não é cobrança);
 *    "Não cobrar" não entra.
 * O valor da OS inteira não entra: a OS atende vários equipamentos e não se divide por eles.
 * Quem vê: "Financeiro › Visualizar" (a mesma permissão que mostra o financeiro da OS). Sem ela, a seção nem vem.
 */
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";
import type { FichaRetrato } from "@/lib/tecnico/ficha-equipamento";

/** Os meses que o "Últimos 12 meses" cobre */
export const MESES_VALORES_RECENTES = 12;

export interface LancamentoValor { valor: number; data: string }
export interface AdicionalValor extends LancamentoValor { status: "A_AVALIAR" | "COBRAR" | "NAO_COBRAR" }

export interface ValoresEquipamento {
  pecas: { total: number; quantidade: number };
  adicionais: { total: number; quantidade: number };
  aAvaliar: { total: number; quantidade: number };
  /** Peças cobradas + adicionais a cobrar */
  total: number;
  /** O total dos últimos MESES_VALORES_RECENTES meses */
  recentes: number;
}

const centavos = (v: number) => Math.round(v * 100) / 100;
const soma = (l: readonly LancamentoValor[]) => centavos(l.reduce((s, x) => s + (Number.isFinite(x.valor) ? x.valor : 0), 0));

/** A data de corte do "Últimos 12 meses": o mesmo dia, 12 meses antes */
export function inicioRecentes(hoje: Date = new Date()): Date {
  const d = new Date(hoje.getTime());
  d.setUTCMonth(d.getUTCMonth() - MESES_VALORES_RECENTES);
  return d;
}

/** Os valores do equipamento a partir do que foi lançado nele */
export function resumirValores(pecas: readonly LancamentoValor[], adicionais: readonly AdicionalValor[], hoje: Date = new Date()): ValoresEquipamento {
  const cobrar = adicionais.filter((a) => a.status === "COBRAR");
  const avaliar = adicionais.filter((a) => a.status === "A_AVALIAR");
  const corte = inicioRecentes(hoje).getTime();
  const recentes = [...pecas, ...cobrar].filter((x) => new Date(x.data).getTime() >= corte);
  return {
    pecas: { total: soma(pecas), quantidade: pecas.length },
    adicionais: { total: soma(cobrar), quantidade: cobrar.length },
    aAvaliar: { total: soma(avaliar), quantidade: avaliar.length },
    total: centavos(soma(pecas) + soma(cobrar)),
    recentes: soma(recentes),
  };
}

/** Nada cobrado nem a avaliar: a seção diz só "Nada cobrado neste equipamento" */
export const semValores = (v: ValoresEquipamento) => !v.pecas.quantidade && !v.adicionais.quantidade && !v.aAvaliar.quantidade;

/** O que a aba recebe do servidor (lib/equipamento/visao-geral-server) */
export interface VisaoGeralEquipamento {
  /** O equipamento como o app o vê (as mesmas regras de linhas, selos e unidade externa) */
  info: EquipamentoInfo;
  /** A condensadora a que ele está ligado e as internas ligadas a ele (o bloco Unidade externa) */
  conhecidos: EquipamentoInfo[];
  qr: string | null;
  ficha: FichaRetrato;
  /** null = sem "Financeiro › Visualizar" */
  valores: ValoresEquipamento | null;
}
