/** OS CONTRATOS DE CADA EQUIPE (30/12): regras puras e textos. O servidor está em contratos-da-equipe-server. */
import { z } from "zod";
import { plural } from "@/lib/texto/plural";

/** O endereço da linha "Sem equipe" da lista de Equipes: os contratos ativos sem equipe nem colaborador */
export const SEM_EQUIPE = "sem-equipe";
/** Quantos contratos vão em cada pedido: a tela manda os marcados em lotes, e o que já foi fica gravado */
export const LOTE_CONTRATOS = 10;

/** O destino "t:<id>" é um colaborador; sem o prefixo, uma equipe. Só ao inativar um colaborador os contratos vão para outro */
export const donoDoContrato = (v: string): { tecnicoId: string | null; equipeId: string | null } =>
  (v.startsWith("t:") ? { tecnicoId: v.slice(2), equipeId: null } : { tecnicoId: null, equipeId: v });

/** Contrato sem equipe: a que mais atendeu o cliente nos últimos 12 meses, pelas visitas concluídas */
export interface SugestaoDeEquipe { equipeId: string; nome: string; visitas: number }
export const DICA_SUGESTAO = "A equipe que mais atendeu este cliente nos últimos 12 meses, pelas visitas concluídas.";
export const textoSugestao = (s: SugestaoDeEquipe) => `Sugestão: ${s.nome}, ${plural(s.visitas, "visita", "visitas")} em 12 meses`;

export interface ContratoDaEquipe {
  id: string; numero: string; nome: string | null; cliente: string;
  /** Os nomes dos locais cobertos e os equipamentos ativos deles */
  locais: string[]; equipamentos: number;
  /** "Equipe Norte", o colaborador ou null */
  equipe: string | null;
  /** AAAA-MM-DD. null = nada agendado; as duas ausentes quando a pessoa não vê as OS */
  proximaVisita?: string | null; visitasNoMes?: number;
  /** Só nos sem equipe. null = nenhuma equipe atendeu o cliente */
  sugestao?: SugestaoDeEquipe | null;
}
export interface TotalDaEquipe { contratos: number; locais: number; equipamentos: number; visitasNoMes?: number }

export const somaDosContratos = (l: ContratoDaEquipe[]): TotalDaEquipe => ({
  contratos: l.length,
  locais: l.reduce((a, c) => a + c.locais.length, 0),
  equipamentos: l.reduce((a, c) => a + c.equipamentos, 0),
  ...(l.some((c) => c.visitasNoMes !== undefined) ? { visitasNoMes: l.reduce((a, c) => a + (c.visitasNoMes ?? 0), 0) } : {}),
});

export const moverContratosSchema = z.object({
  contratoIds: z.array(z.string().min(1)).min(1, "Marque pelo menos um contrato.").max(500, "Marque até 500 contratos por vez."),
  /** O id da equipe, "t:<id>" de um colaborador, ou null para deixar sem equipe */
  para: z.string().min(1).nullable(),
  levarFuturas: z.boolean().optional(),
  /** Só conta as OS futuras: nada é gravado */
  simular: z.boolean().optional(),
}).strict().refine((d) => d.simular || d.contratoIds.length <= LOTE_CONTRATOS, { message: `Envie até ${LOTE_CONTRATOS} contratos por vez.`, path: ["contratoIds"] });

/** Como fica a ocupação: quem atende hoje e quem recebe, a equipe ou "t:<id>" do colaborador */
export const ocupacaoSchema = z.object({
  contratoIds: z.array(z.string().min(1)).min(1).max(5000), de: z.string().min(1).nullable(), para: z.string().min(1).nullable(),
}).strict();

export interface ResultadoMover { contratos: number; os: number; ficaram: { numero: string; motivo: string }[] }

export const textoLevarFuturas = (n: number) => (n === 1 ? "Levar também a 1 OS futura" : `Levar também as ${n} OS futuras`);
export const DETALHE_FUTURAS = "Todas as visitas não iniciadas até o fim do contrato. A equipe escolhida na OS fica.";

/** "3 contratos na Equipe Sul. 12 OS futuras com a nova equipe." */
export function textoMovidos(r: ResultadoMover, destino: string | null): string {
  const base = r.contratos === 0 ? "Nenhum contrato mudou de equipe." : `${plural(r.contratos, "contrato", "contratos")} ${destino ? `${destino.startsWith("Equipe ") ? "na" : "com"} ${destino}` : "sem equipe"}.`;
  const os = r.os ? ` ${plural(r.os, "OS futura", "OS futuras")} com a nova equipe.` : "";
  const ficaram = r.ficaram.length ? ` ${plural(r.ficaram.length, "OS ficou", "OS ficaram")} com a anterior: ${r.ficaram[0].motivo}.` : "";
  return base + os + ficaram;
}

export const msgEquipeComContratos = (n: number) => `Esta equipe tem ${plural(n, "contrato", "contratos")}. Escolha para qual equipe ${n === 1 ? "ele vai" : "eles vão"} antes de inativar.`;
export const msgColaboradorComContratos = (n: number) => `Este colaborador atende as preventivas de ${plural(n, "contrato", "contratos")}. Escolha quem assume antes de inativar.`;
