/**
 * PROJETOS / OBRAS (D-54) — repetir a etapa por andar: as regras PURAS (sem banco, sem React). O nome segue o número do
 * andar e as datas andam de N em N dias de trabalho da obra (sem fim de semana, conforme a obra, e sem feriado).
 * O servidor está em repetir-etapa-server.ts e a janela em components/projetos/repetir-etapa.tsx.
 */
import { z } from "zod";
import { dataValida } from "@/lib/pmoc-renovacao";
import { nomeNoAndar } from "@/lib/projetos/andar";
import { MSG_FIM_ANTES, somarDias } from "@/lib/projetos/regras";

export { andarDoNome, nomeNoAndar } from "@/lib/projetos/andar";

export const MAX_REPETICOES = 60;
export interface CopiaDaEtapa { nome: string; dataInicio: string | null; dataFim: string | null }
/** O dia ("AAAA-MM-DD") é de trabalho na obra */
export type DiaDeTrabalho = (dia: string) => boolean;

/** O dia de trabalho `n` dias de trabalho depois (n = 0: o próprio dia ou o primeiro de trabalho a seguir) */
export function andarDias(dia: string, n: number, trabalha: DiaDeTrabalho): string {
  let d = dia, voltas = 0;
  while (!trabalha(d) && voltas++ < 400) d = somarDias(d, 1);
  for (let i = 0; i < n; i++) { voltas = 0; do d = somarDias(d, 1); while (!trabalha(d) && voltas++ < 400); }
  return d;
}
/** Quantos dias de trabalho a etapa ocupa (pelo menos 1) */
export function diasDeTrabalho(de: string, ate: string, trabalha: DiaDeTrabalho): number {
  let n = 0;
  for (let d = de, i = 0; d <= ate && i < 1500; d = somarDias(d, 1), i++) if (trabalha(d)) n++;
  return Math.max(1, n);
}

/**
 * As cópias propostas: um andar por linha, a partir do informado, e as datas `intervalo` dias de trabalho depois da
 * anterior, com a mesma duração. Intervalo 0 = todos os andares no mesmo período. Etapa sem data repete sem data.
 */
export function proporCopias(e: CopiaDaEtapa, op: { deAndar: number; ateAndar: number; intervalo: number }, trabalha: DiaDeTrabalho): CopiaDaEtapa[] {
  const n = Math.min(MAX_REPETICOES, op.ateAndar - op.deAndar + 1);
  if (!(n > 0)) return [];
  const base = e.dataInicio ?? e.dataFim;
  const dura = e.dataInicio && e.dataFim ? diasDeTrabalho(e.dataInicio, e.dataFim, trabalha) : 1;
  return Array.from({ length: n }, (_, k) => {
    const nome = nomeNoAndar(e.nome, op.deAndar + k);
    if (!base) return { nome, dataInicio: null, dataFim: null };
    if (op.intervalo <= 0) return { nome, dataInicio: e.dataInicio, dataFim: e.dataFim };
    const dia = andarDias(base, (k + 1) * op.intervalo, trabalha);
    return { nome, dataInicio: e.dataInicio ? dia : null, dataFim: e.dataFim ? andarDias(dia, dura - 1, trabalha) : null };
  });
}

const igual = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
/** Os nomes que a obra já tem ou que se repetem na própria lista (repetir de novo não cria o andar duas vezes) */
export function nomesRepetidos(nomes: readonly string[], daObra: readonly string[]): boolean[] {
  const vistos = new Set(daObra.map(igual));
  return nomes.map((n) => { const k = igual(n), ja = vistos.has(k); vistos.add(k); return ja; });
}
export const MSG_ETAPA_JA_EXISTE = (nome: string) => `A obra já tem a etapa ${nome}.`;

const dia = z.string().trim().nullish().transform((v) => v || null).refine((v) => v === null || dataValida(v), "Data inválida. Confira o dia, o mês e o ano.");
export const repetirEtapaSchema = z.object({
  copias: z.array(z.object({
    nome: z.string().trim().min(1, "Informe o nome da etapa.").max(120, "Até 120 caracteres."), dataInicio: dia, dataFim: dia,
  }).refine((c) => !c.dataInicio || !c.dataFim || c.dataFim >= c.dataInicio, { path: ["dataFim"], message: MSG_FIM_ANTES }))
    .min(1, "Escolha pelo menos uma etapa.").max(MAX_REPETICOES, `Até ${MAX_REPETICOES} etapas por vez.`),
});
