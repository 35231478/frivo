/**
 * A MESA DO RT — os meses já encerrados de todos os planos, com o que falta aprovar, o que o RT devolveu e o que mudou
 * depois da aprovação. Regras puras; a leitura fica em lib/pmoc-mesa-rt-server.
 *
 *  - PARA_APROVAR: mês encerrado sem aprovação (o que o escritório reenviou volta para cá);
 *  - DEVOLVIDO: o RT devolveu com o motivo e o escritório ainda não reenviou;
 *  - ALTERADO: aprovado, e o registro mudou depois (D-29);
 *  - APROVADO.
 *
 * A devolução e o reenvio moram no histórico do plano (`PmocHistorico`): a ação diz o que foi, e o detalhe começa pelo
 * mês ("Outubro de 2026: motivo"). Vale a última ação de cada mês; aprovar encerra a devolução.
 */
import { z } from "zod";
import { plural } from "@/lib/texto/plural";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import type { AlteracaoDoMes, ConteudoDoMes } from "@/lib/pmoc-aprovacao-conteudo";

export const URL_MESA_RT = "/pmoc/aprovar";
export const ACAO_DEVOLVEU = "Devolveu o mês", ACAO_REENVIOU = "Reenviou o mês ao RT";
/** As ações que decidem se o mês está devolvido (as duas de aprovação são da rota de aprovar) */
export const ACOES_DO_MES = [ACAO_DEVOLVEU, ACAO_REENVIOU, "Aprovou o mês", "Aprovou de novo o mês"];

export const MSG_NAO_DEVOLVIDO = "Este mês não está devolvido. Atualize a página.";

export const devolucaoSchema = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o mês."),
  motivo: z.string({ required_error: "Informe o motivo." }).trim().min(3, "Informe o motivo.").max(1000, "O motivo tem até 1000 caracteres."),
});
export const reenvioSchema = z.object({
  mes: devolucaoSchema.shape.mes,
  resposta: z.string().trim().max(1000, "A resposta tem até 1000 caracteres.").optional().default(""),
});

/** O detalhe que vai para o histórico: "Outubro de 2026: motivo" (sem texto, só o mês) */
export const detalheDoMes = (mes: string, texto: string) => (texto ? `${tituloCompetencia(mes)}: ${texto}` : tituloCompetencia(mes));

const MES_DO_TITULO = new Map(Array.from({ length: 12 }, (_, i) => {
  const mm = String(i + 1).padStart(2, "0");
  return [tituloCompetencia(`2000-${mm}`).split(" ")[0], mm] as const;
}));
/** "Outubro de 2026: motivo" → { mes: "2026-10", texto: "motivo" }; null = o detalhe não começa por um mês */
export function lerDetalheDoMes(detalhes: string | null): { mes: string; texto: string } | null {
  const m = /^(\p{L}+) de (\d{4})(?::\s*([\s\S]*))?$/u.exec(detalhes ?? "");
  const mm = m && MES_DO_TITULO.get(m[1]);
  return mm ? { mes: `${m![2]}-${mm}`, texto: (m![3] ?? "").trim() } : null;
}

export interface RecadoDoMes { texto: string; por: string | null; em: string }
/** Devolvido (com o motivo) ou reenviado (com a resposta e o motivo que a pediu) */
export interface DevolucaoDoMes { devolvido: boolean; motivo: RecadoDoMes; resposta: RecadoDoMes | null }

/** A devolução que vale em cada mês do plano. `linhas`: da mais antiga para a mais nova */
export function devolucoesDoPlano(linhas: { acao: string; detalhes: string | null; criadoEm: Date; usuario: { nome: string } | null }[]): Map<string, DevolucaoDoMes> {
  const por = new Map<string, DevolucaoDoMes>();
  for (const l of linhas) {
    const d = lerDetalheDoMes(l.detalhes);
    if (!d) continue;
    const recado: RecadoDoMes = { texto: d.texto, por: l.usuario?.nome ?? null, em: l.criadoEm.toISOString() };
    if (l.acao === ACAO_DEVOLVEU) por.set(d.mes, { devolvido: true, motivo: recado, resposta: null });
    else if (l.acao === ACAO_REENVIOU) { const a = por.get(d.mes); if (a) por.set(d.mes, { ...a, devolvido: false, resposta: recado }); }
    else por.delete(d.mes); // aprovado: a devolução acabou
  }
  return por;
}

export type SituacaoDoMes = "PARA_APROVAR" | "DEVOLVIDO" | "ALTERADO" | "APROVADO";
export const ROTULO_SITUACAO_MES: Record<SituacaoDoMes, string> = { PARA_APROVAR: "Para aprovar", DEVOLVIDO: "Devolvido", ALTERADO: "Alterado", APROVADO: "Aprovado" };

export function situacaoDoMes(aprovado: boolean, alterado: boolean, devolucao: DevolucaoDoMes | undefined): SituacaoDoMes {
  if (aprovado) return alterado ? "ALTERADO" : "APROVADO";
  return devolucao?.devolvido ? "DEVOLVIDO" : "PARA_APROVAR";
}

export interface ResumoDoMes {
  /** As manutenções do mês (equipamento × serviço) e quantas foram realizadas */
  total: number; realizadas: number;
  /** O que não foi realizado, por OS e motivo: "OS-120, 2 equipamentos: Não realizada: sala trancada" */
  faltas: string[];
  /** O mesmo, somado por motivo, para a linha da lista: "1 não realizada: sala trancada" */
  motivos: string[];
  ocorrencias: number;
}
/** "33 atrasadas", "2 não realizadas: Sala trancada": a situação concorda com a quantidade */
const comQuantidade = (n: number, porque: string) => {
  const [situacao, ...motivo] = porque.split(": "), nome = situacao.charAt(0).toLowerCase() + situacao.slice(1);
  return [plural(n, nome, `${nome}s`), ...motivo].join(": ").replace(/\.$/, "");
};
export function resumoDoMes(c: ConteudoDoMes | undefined): ResumoDoMes {
  const linhas = c?.linhas ?? [], grupos = new Map<string, { os: string; porque: string; eqs: string[] }>(), motivos = new Map<string, number>();
  for (const l of linhas) {
    if (l.situacao === "Realizada") continue;
    // O que o técnico escreveu diz mais que "equipamento não atendido"
    const nota = (l.observacao ?? "").trim(), porque = nota ? `${l.situacao.split(":")[0]}: ${nota}` : l.situacao;
    const os = l.os ?? "Sem OS", k = `${os}|${porque}`;
    if (!grupos.has(k)) grupos.set(k, { os, porque, eqs: [] });
    grupos.get(k)!.eqs.push(l.eq);
    motivos.set(porque, (motivos.get(porque) ?? 0) + 1);
  }
  return {
    total: linhas.length, realizadas: linhas.filter((l) => l.situacao === "Realizada").length, ocorrencias: c?.ocorrencias.length ?? 0,
    faltas: [...grupos.values()].map((g) => `${g.os}, ${g.eqs.length === 1 ? g.eqs[0] : `${g.eqs.length} equipamentos`}: ${g.porque}`),
    motivos: [...motivos].map(([p, n]) => comQuantidade(n, p)),
  };
}

export interface LinhaDaMesa extends ResumoDoMes {
  /** "<pmocId>|<mês>" */
  id: string; pmocId: string; mes: string; plano: string; cliente: string; local: string;
  situacao: SituacaoDoMes; rtId: string | null; rt: string | null;
  /** Quem abriu a tela é o RT deste plano: aprova e devolve */
  souRt: boolean;
  /** "Aprovado no sistema por …" */
  aprovacao: string | null; alterado: AlteracaoDoMes | null; devolucao: DevolucaoDoMes | null;
}

/** Os meses da mesa: os do plano já encerrados, nos últimos 12 meses */
export function mesesDaMesa(mesesDoPlano: string[], hoje: string): string[] {
  const [a, m] = hoje.split("-").map(Number), de = `${a - 1}-${String(m).padStart(2, "0")}`;
  return mesesDoPlano.filter((x) => x >= de && x < hoje.slice(0, 7));
}

/** O que espera alguém: o RT (aprovar) ou o escritório (o devolvido) */
export const pendente = (l: Pick<LinhaDaMesa, "situacao">) => l.situacao !== "APROVADO";
/** Entra no "aprovar vários": o devolvido não, porque espera o escritório */
export const entraNoLote = (l: Pick<LinhaDaMesa, "situacao" | "souRt">) => aprovavel(l) && l.situacao !== "DEVOLVIDO";
/** O RT pode aprovar esta linha (o devolvido também, abrindo o mês: ele pode mudar de ideia) */
export const aprovavel = (l: Pick<LinhaDaMesa, "situacao" | "souRt">) => l.souRt && l.situacao !== "APROVADO";

export type FiltroDaMesa = SituacaoDoMes | "PENDENTES" | "TODAS";
export const FILTROS_DA_MESA: { value: FiltroDaMesa; label: string }[] = [
  { value: "PENDENTES", label: "Pendentes" }, ...(Object.entries(ROTULO_SITUACAO_MES) as [SituacaoDoMes, string][]).map(([value, label]) => ({ value, label })), { value: "TODAS", label: "Todas" },
];
export const passaNoFiltro = (l: Pick<LinhaDaMesa, "situacao">, f: FiltroDaMesa) => f === "TODAS" || (f === "PENDENTES" ? pendente(l) : l.situacao === f);

/** O mês que a mesa abre: o último encerrado que tem linha */
export const mesInicial = (linhas: Pick<LinhaDaMesa, "mes">[]) => linhas.reduce((m, l) => (l.mes > m ? l.mes : m), "");
