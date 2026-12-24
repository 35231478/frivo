/**
 * Troca do responsável técnico no meio da vigência. Regras puras.
 *
 * O plano guarda um RT e uma ART só (os de agora). Cada troca fica no histórico do plano com quem saiu, quem entrou e a
 * partir de que dia; com ela, o registro de cada mês, o relatório de cada OS e a aprovação continuam com o RT e a ART que
 * valiam naquele mês. No mês da troca vale o RT do último dia, e o documento cita também o anterior e até quando.
 */
import { z } from "zod";
import { dataBR } from "@/lib/pmoc";
import { registroRt } from "@/lib/rt/registro";

export const ACAO_TROCA_RT = "Trocou o responsável técnico";

export interface RtDoPlano {
  tecnicoId: string | null; nome: string | null; crea: string | null; registroUf: string | null; rnp: string | null;
  artId: string | null; artNumero: string | null;
}
/** `arquivoAnterior`: o arquivo da ART que estava anexado direto no plano (a de quem saiu: não vai com a ART nova) */
export interface TrocaDeRt { desde: string; antes: RtDoPlano; depois: RtDoPlano; arquivoAnterior: string | null }

const fimDoMes = (mes: string) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const txt = (v: string | null | undefined) => (v ?? "").trim();
/** "Paula Rezende · CREA GO-12345 · ART nº 1020" */
export const rtEmLinha = (r: RtDoPlano) =>
  [txt(r.nome) || "Não informado", registroRt(r.crea), txt(r.artNumero) && (/^art\b/i.test(txt(r.artNumero)) ? txt(r.artNumero) : `ART nº ${txt(r.artNumero)}`)].filter(Boolean).join(" · ");

/* ───────── a linha do histórico ───────── */

const MARCA = /(?:^|\n)\[rt:(\{.*\})\]\s*$/;
export function detalheDaTroca(t: TrocaDeRt, motivo?: string | null): string {
  return [`A partir de ${dataBR(t.desde)}: ${rtEmLinha(t.depois)}`, `Antes: ${rtEmLinha(t.antes)}`, txt(motivo) && `Motivo: ${txt(motivo)}`, `[rt:${JSON.stringify(t)}]`].filter(Boolean).join("\n");
}
/** O texto que a pessoa lê, sem a marca */
export const semMarcaDaTroca = (detalhes: string | null) => (detalhes ? detalhes.replace(MARCA, "").trim() || null : detalhes);

/** As trocas do plano, da mais antiga para a mais nova (`linhas` na ordem em que foram gravadas) */
export function lerTrocas(linhas: { detalhes: string | null }[]): TrocaDeRt[] {
  const trocas = linhas.flatMap(({ detalhes }) => {
    try {
      const t = JSON.parse(MARCA.exec(detalhes ?? "")?.[1] ?? "null") as TrocaDeRt | null;
      return t && /^\d{4}-\d{2}-\d{2}$/.test(t.desde) && t.antes && t.depois ? [t] : [];
    } catch { return []; }
  });
  return trocas.map((t, i) => ({ t, i })).sort((a, b) => a.t.desde.localeCompare(b.t.desde) || a.i - b.i).map((x) => x.t);
}

/* ───────── quem valia em cada dia ───────── */

/** O RT do dia: a primeira troca que veio depois dele diz quem estava; sem nenhuma, o de agora */
export const rtDoDia = (trocas: TrocaDeRt[], atual: RtDoPlano, dia: string): RtDoPlano => trocas.find((t) => t.desde > dia)?.antes ?? atual;
export const rtDoMes = (trocas: TrocaDeRt[], atual: RtDoPlano, mes: string): RtDoPlano => rtDoDia(trocas, atual, fimDoMes(mes));

export interface PeriodoDeRt { de: string; ate: string; rt: RtDoPlano }
const vespera = (dia: string) => new Date(Date.parse(`${dia}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const mesmoRt = (a: RtDoPlano, b: RtDoPlano) => a.tecnicoId === b.tecnicoId && txt(a.nome) === txt(b.nome) && txt(a.crea) === txt(b.crea) && txt(a.artNumero) === txt(b.artNumero);

/** Os responsáveis entre dois dias, um período por RT e ART */
export function periodosDeRt(trocas: TrocaDeRt[], atual: RtDoPlano, inicio: string, fim: string): PeriodoDeRt[] {
  const cortes = [inicio, ...new Set(trocas.map((t) => t.desde).filter((d) => d > inicio && d <= fim))];
  const saida: PeriodoDeRt[] = [];
  cortes.forEach((de, i) => {
    const p = { de, ate: cortes[i + 1] ? vespera(cortes[i + 1]) : fim, rt: rtDoDia(trocas, atual, de) }, anterior = saida.at(-1);
    if (anterior && mesmoRt(anterior.rt, p.rt)) anterior.ate = p.ate; else saida.push(p);
  });
  return saida;
}

/** As linhas "Responsável até 14/07/2026" do documento: os que saíram entre os dois dias */
export const anterioresNoDocumento = (trocas: TrocaDeRt[], atual: RtDoPlano, inicio: string, fim: string) =>
  periodosDeRt(trocas, atual, inicio, fim).slice(0, -1).map((p) => ({ rotulo: `Responsável até ${dataBR(p.ate)}`, valor: rtEmLinha(p.rt) }));

/* ───────── quem aprova ───────── */

/**
 * O mês é aprovado pelo RT que valia nele. Se ele saiu da empresa (inativo ou só o nome digitado), o RT de agora aprova, e a
 * aprovação sai com o nome de quem aprovou.
 */
export function podeAprovarMes(tecnicoId: string | null | undefined, doMes: RtDoPlano, atual: RtDoPlano, ativos: ReadonlySet<string>): boolean {
  if (!tecnicoId) return false;
  if (doMes.tecnicoId === tecnicoId) return true;
  return atual.tecnicoId === tecnicoId && !(doMes.tecnicoId && ativos.has(doMes.tecnicoId));
}

/* ───────── a troca ───────── */

export const MSG_MESMO_RT = "Este já é o responsável técnico do plano.";
export const MSG_ART_DO_NOVO = "Falta o número da ART do novo responsável.";
/** Por que a troca não vale a partir deste dia (null = vale). O mês que o RT anterior aprovou não muda de responsável */
export function erroDoDia(desde: string, p: { inicio: string; fim: string; hoje: string; ultimaTroca?: string | null; ultimoAprovado?: { mes: string; titulo: string; por: string } | null }): string | null {
  if (desde > p.hoje) return "Use a data de hoje ou uma anterior.";
  if (desde < p.inicio || desde > p.fim) return `A vigência do plano vai de ${dataBR(p.inicio)} a ${dataBR(p.fim)}.`;
  if (p.ultimaTroca && desde < p.ultimaTroca) return `Já houve uma troca em ${dataBR(p.ultimaTroca)}. Use uma data a partir dela.`;
  if (p.ultimoAprovado && desde <= fimDoMes(p.ultimoAprovado.mes)) return `${p.ultimoAprovado.titulo} já foi aprovado por ${p.ultimoAprovado.por}. Use uma data depois desse mês.`;
  return null;
}

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da troca.");
export const trocaSchema = z.object({
  tecnicoId: z.string().min(1, "Escolha o novo responsável técnico."), desde: dia, motivo: z.string().trim().max(500).optional().default(""),
  planos: z.array(z.object({ id: z.string().min(1), artId: z.string().optional().nullable(), artNumero: z.string().trim().max(100).optional().nullable() })).min(1, "Marque ao menos um plano.").max(300),
});

export interface ArtDoNovoRt { id: string; numero: string; termino: string | null }
/** Um plano na janela da troca; `artes`: as do cliente, por RT */
export interface PlanoDaTroca { id: string; nome: string; cliente: string; local: string; rascunho: boolean; rtChave: string; rt: string; inicio: string; fim: string; artes: (ArtDoNovoRt & { tecnicoId: string | null })[] }
export interface ResultadoDaTroca { id: string; ok: boolean; erro?: string }
/** A ART que já vem escolhida: a do novo RT que alcança o fim da vigência; senão, a que termina por último */
export function artSugerida(artes: ArtDoNovoRt[], fim: string): ArtDoNovoRt | null {
  const ate = (a: ArtDoNovoRt) => a.termino ?? "9999-12-31";
  return artes.find((a) => ate(a) >= fim) ?? [...artes].sort((a, b) => ate(b).localeCompare(ate(a)))[0] ?? null;
}
