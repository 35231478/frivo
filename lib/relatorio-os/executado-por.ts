/**
 * R1 "EXECUTADO POR" (regras puras: tela, PDF e testes). O bloco no fim do relatório com quem executou o serviço:
 * assinatura + nome completo + função + registro profissional (CREA/CFT) + data e hora da conclusão. Um bloco por
 * técnico que executou (o responsável da atividade e a equipe dela, sem repetir).
 *
 * A ASSINATURA FICA CONGELADA: vale a que estava no cadastro no momento da conclusão (a linha mais recente do
 * histórico `tecnico_assinaturas` com criado_em <= conclusão). Trocar a assinatura depois não muda relatório antigo;
 * relatório concluído antes de existir assinatura sai sem ela (o nome em letra de rubrica). A carga mora em
 * ./executado-por-server.
 *
 * Não é a assinatura do CLIENTE (aceite) nem a do responsável técnico do PMOC/ART: essas seguem como estão.
 */
import { formatarData } from "@/lib/utils";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import { registroRt } from "@/lib/pmoc-rt-relatorio";
import { quemConta } from "@/lib/equipes/presentes";

export interface ExecutorRelatorio {
  tecnicoId: string;
  /** Nome completo, como no cadastro */
  nome: string;
  /** O cargo do cadastro; sem cargo, a função (Técnico de campo, Responsável técnico...) */
  funcao: string | null;
  /** "CREA SP-506", "CFT 123"... (o campo CREA / Registro profissional do cadastro) */
  registro: string | null;
  /** Quando ELE concluiu: a conclusão da atividade (no relatório da OS, a mais recente das que ele executou) */
  concluidoEm: Date | null;
  /** A assinatura congelada na conclusão (data URL PNG); null = sai o nome em letra de rubrica */
  assinatura: string | null;
  /** Anotação 07/12: tem foto de perfil (imagem) no cadastro? O arquivo sai pela rota de foto do link ou no PDF */
  foto?: boolean;
}

export type TecnicoExecutor = { id: string; nome: string; crea?: string | null; tipo?: string | null; cargo?: { nome: string } | null };
export type AtividadeExecutada = {
  status: string;
  concluidaEm?: Date | null;
  tecnico?: TecnicoExecutor | null;
  tecnicosEquipe?: { tecnico: TecnicoExecutor }[];
  /** A9: os presentes informados pelo app (sem `presentesEm`: todos os escolhidos executaram) */
  presentesEm?: Date | null;
  presentes?: { tecnicoId: string }[];
};
export type LinhaHistoricoAssinatura = { tecnicoId: string; criadoEm: Date; url: string | null; chave: string | null };

/** O cargo do cadastro; sem cargo, o rótulo da função ("Outro" não diz nada: fica sem) */
export function funcaoDoTecnico(t: Pick<TecnicoExecutor, "cargo" | "tipo">): string | null {
  const cargo = (t.cargo?.nome ?? "").trim();
  if (cargo) return cargo;
  return t.tipo && t.tipo !== "OUTRO" ? LABELS_FUNCAO[t.tipo] ?? null : null;
}

/** O registro profissional, na regra única do relatório (CREA/CFT/CRT como escrito; só o número vira "CREA ...") */
export const registroDoTecnico = (crea: string | null | undefined) => registroRt(crea);

/**
 * Quem executou: atividades CONCLUÍDAS ou EM ANDAMENTO (a cancelada não executou nada; a só agendada ainda não
 * começou). O responsável primeiro, depois a equipe, na ordem das atividades, sem repetir. O momento de cada um é a
 * conclusão mais recente das atividades dele (atividade concluída antes de existir `concluida_em`: a conclusão da OS).
 * A9: com os presentes informados pelo app, só eles (lib/equipes/presentes › quemConta).
 */
export function executoresDe(ativs: AtividadeExecutada[], conclusaoOs: Date | null = null): { tecnico: TecnicoExecutor; momento: Date | null }[] {
  const porId = new Map<string, { tecnico: TecnicoExecutor; momento: Date | null }>();
  for (const a of ativs) {
    if (a.status !== "CONCLUIDA" && a.status !== "EM_ANDAMENTO") continue;
    const momento = a.status === "CONCLUIDA" ? a.concluidaEm ?? conclusaoOs ?? null : null;
    const contam = new Set(quemConta({
      tecnicoId: a.tecnico?.id ?? null, tecnicosEquipe: (a.tecnicosEquipe ?? []).map((x) => ({ tecnicoId: x.tecnico.id })),
      presentesEm: a.presentesEm, presentes: a.presentes,
    }));
    for (const t of [a.tecnico, ...(a.tecnicosEquipe ?? []).map((x) => x.tecnico)]) {
      if (!t || !contam.has(t.id)) continue;
      const atual = porId.get(t.id);
      if (!atual) porId.set(t.id, { tecnico: t, momento });
      else if (momento && (!atual.momento || momento > atual.momento)) atual.momento = momento;
    }
  }
  return [...porId.values()];
}

/**
 * A assinatura vigente no momento: a linha mais recente do histórico DESTE técnico com criadoEm <= momento. Sem
 * momento (ainda não concluiu), sem linha até ali ou com a linha de remoção (url e chave vazias): null.
 */
export function assinaturaVigente(historico: LinhaHistoricoAssinatura[], tecnicoId: string, momento: Date | null): { url: string | null; chave: string | null } | null {
  if (!momento) return null;
  let melhor: LinhaHistoricoAssinatura | null = null;
  for (const h of historico) {
    if (h.tecnicoId !== tecnicoId || h.criadoEm.getTime() > momento.getTime()) continue;
    if (!melhor || h.criadoEm.getTime() >= melhor.criadoEm.getTime()) melhor = h;
  }
  return melhor && (melhor.url || melhor.chave) ? { url: melhor.url, chave: melhor.chave } : null;
}

/** "Concluído em 05/12/2026 às 14:30" (hora de Brasília); sem conclusão, "Em execução" */
export const textoConclusaoExecutor = (d: Date | string | null) => (d ? `Concluído em ${formatarData(d, "dd/MM/yyyy 'às' HH:mm")}` : "Em execução");

/** A linha de baixo do bloco: função e registro ("Técnico de campo · CREA SP-506") */
export const textoFuncaoRegistro = (e: Pick<ExecutorRelatorio, "funcao" | "registro">) => [e.funcao, e.registro].filter(Boolean).join(" · ");
