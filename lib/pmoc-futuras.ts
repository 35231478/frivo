/**
 * PMOC B-1 (B2) — as OS FUTURAS do plano que ainda não começaram: as que o cancelamento em lote pode tirar da agenda
 * (ao inativar o plano, voltar para rascunho ou encurtar a vigência) e de onde o equipamento inativado ou que mudou de
 * cliente sai sozinho. Regra pura; o servidor está em lib/pmoc-futuras-server.
 *
 * "Não iniciada" é a mesma regra do reagendamento (lib/pmoc-cronograma › execucaoPendente): OS aberta, atividade
 * AGENDADA, de hoje em diante, sem equipamento atendido e fora do planejamento de visitas. Uma OS só entra se TODAS as
 * execuções dela estão assim: a iniciada, a concluída e a com algum equipamento feito nunca são canceladas.
 */
import { chaveDiaBR } from "@/lib/fuso";
import { execucaoPendente, type ExecucaoExistente } from "@/lib/pmoc-cronograma";
import { z } from "zod";

export interface OsFutura { id: string; numero: string; data: string; equipamentos: number }

/** As OS do plano que podem sair da agenda; `aposDia` ("AAAA-MM-DD"): só as DEPOIS desse dia (encurtar a vigência) */
export function osFuturasNaoIniciadas(execucoes: ExecucaoExistente[], hoje: string, aposDia?: string | null): OsFutura[] {
  const porOs = new Map<string, ExecucaoExistente[]>();
  for (const x of execucoes) if (x.os) porOs.set(x.os.id, [...(porOs.get(x.os.id) ?? []), x]);
  const r: OsFutura[] = [];
  for (const [, xs] of porOs) {
    const os = xs[0].os!;
    if (!xs.every((x) => execucaoPendente(x, hoje)) || os.feitos.length) continue;
    const dia = chaveDiaBR(os.dataAgendada!);
    if (aposDia && dia <= aposDia) continue;
    r.push({ id: os.id, numero: os.numero, data: dia, equipamentos: os.equipamentoIds.length });
  }
  return r.sort((a, b) => a.data.localeCompare(b.data) || a.numero.localeCompare(b.numero));
}

export const MOTIVO_MIN = 3;
export const cancelarFuturasSchema = z.object({
  motivo: z.string({ required_error: "Informe o motivo do cancelamento." }).trim().min(MOTIVO_MIN, "Informe o motivo do cancelamento (mín. 3 caracteres).").max(300, "O motivo vai até 300 caracteres."),
  /** Só as OS depois deste dia (encurtar a vigência); ausente = todas as futuras não iniciadas */
  apos: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").optional().nullable(),
});

/** O texto pronto do motivo, pelo que aconteceu com o plano (a pessoa pode trocar) */
export function motivoSugerido(contexto: "inativado" | "rascunho" | "encurtado", nomePlano: string): string {
  if (contexto === "inativado") return `Plano ${nomePlano} inativado.`;
  if (contexto === "rascunho") return `Plano ${nomePlano} voltou para rascunho.`;
  return `Vigência do plano ${nomePlano} encurtada.`;
}
