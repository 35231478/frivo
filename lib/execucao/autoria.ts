/**
 * QUEM MEXE no que foi lançado na atividade — lado do SERVIDOR (a regra pura é lib/tecnico/autoria).
 *
 *  - Líder da atividade: o líder da equipe dela (`Equipe.liderId` de `AtividadeOs.equipeId`) ou o responsável
 *    (`AtividadeOs.tecnicoId`). Os dois são TÉCNICOS; quem grava é um USUÁRIO: liga-se pelo técnico da sessão (o
 *    mesmo e-mail, lib/tecnico/escopo › tecnicoDoUsuario) e, sem ele, pelo e-mail do usuário (lib/chat/encarregado-servidor
 *    › tecnicoDoLogin) — a convenção do chat e do app.
 *  - Só o APP passa pela regra (a fila de sincronização: `canal === "app"`); o escritório (rotas da OS) segue com a
 *    permissão da OS, como sempre.
 *  - O retrato do app leva o sinal `podeMexer` em cada coisa (e, no equipamento, o colega que mexeu depois — N8).
 */
import { prisma } from "@/lib/prisma";
import { tecnicoDoLogin } from "@/lib/chat/encarregado-servidor";
import { podeMexerNoQueLancou, type ColegaNoEquipamento } from "@/lib/tecnico/autoria";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { Execucao } from "@/lib/execucao/dados";

/** Quem está com o aparelho: a empresa, o usuário e o técnico ligado a ele (o da sessão; null = procura pelo e-mail) */
export interface AtorDoApp { empresaId: string; usuarioId: string; tecnicoId: string | null }

/** É o líder da atividade (o líder da equipe dela ou o responsável)? */
export async function ehLiderDaAtividade(ator: AtorDoApp, atividadeId: string): Promise<boolean> {
  const tecnicoId = ator.tecnicoId ?? await tecnicoDoLogin(ator.empresaId, ator.usuarioId);
  if (!tecnicoId) return false;
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId: ator.empresaId },
    select: { tecnicoId: true, equipe: { select: { liderId: true } } },
  });
  return !!a && (a.tecnicoId === tecnicoId || a.equipe?.liderId === tecnicoId);
}

const atorDoContexto = (ctx: ContextoExecucao): AtorDoApp => ({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, tecnicoId: ctx.escopo.tecnicoId });

/**
 * N10 — a gravação do APP pode mexer no que estes lançaram (o dono do item e, na foto do serviço extra, também o dono
 * do serviço)? Quem lançou passa direto; senão, só o líder da atividade. O escritório não passa pela regra.
 */
export async function podeMexerNoApp(ctx: ContextoExecucao, ...criadoPorIds: (string | null | undefined)[]): Promise<boolean> {
  if (ctx.canal !== "app") return true;
  const algum = (lider: boolean) => criadoPorIds.some((id) => podeMexerNoQueLancou({ usuarioId: ctx.usuarioId, lider }, id));
  return algum(false) || algum(await ehLiderDaAtividade(atorDoContexto(ctx), ctx.atividade.id));
}

/** N8 — a foto do EQUIPAMENTO: no app, só quem tirou apaga (sem o líder). O escritório não passa pela regra. */
export const podeApagarFotoEquipamentoNoApp = (ctx: ContextoExecucao, criadoPorId: string | null | undefined): boolean =>
  ctx.canal !== "app" || podeMexerNoQueLancou({ usuarioId: ctx.usuarioId }, criadoPorId);

const maior = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);

/**
 * N8 — por equipamento: a última gravação de OUTRA pessoa no checklist dele, quando é depois da última deste usuário
 * no servidor (as respostas que ainda são dele e as fotos que ele tirou). Sem gravação dele: vale a do colega. O aparelho
 * compara ainda com o que ele gravou e não voltou num retrato (lib/tecnico/autoria › avisoColega).
 */
export async function colegasNosEquipamentos(atividadeId: string, usuarioId: string, fotosMinhas: { equipamentoId: string; criadoEm: Date }[]): Promise<Map<string, ColegaNoEquipamento>> {
  const respostas = await prisma.checklistResposta.findMany({
    where: { atividadeId, respondidoPorId: { not: null } },
    select: { equipamentoId: true, respondidoPorId: true, atualizadoEm: true, respondidoPor: { select: { nome: true } } },
  });
  const meu = new Map<string, Date | null>();
  const outro = new Map<string, { nome: string; em: Date }>();
  for (const f of fotosMinhas) meu.set(f.equipamentoId, maior(meu.get(f.equipamentoId) ?? null, f.criadoEm));
  for (const r of respostas) {
    if (r.respondidoPorId === usuarioId) { meu.set(r.equipamentoId, maior(meu.get(r.equipamentoId) ?? null, r.atualizadoEm)); continue; }
    const atual = outro.get(r.equipamentoId);
    if (!atual || r.atualizadoEm > atual.em) outro.set(r.equipamentoId, { nome: r.respondidoPor?.nome ?? "Outra pessoa", em: r.atualizadoEm });
  }
  const saida = new Map<string, ColegaNoEquipamento>();
  for (const [equipamentoId, o] of outro) {
    const m = meu.get(equipamentoId) ?? null;
    if (!m || o.em > m) saida.set(equipamentoId, { nome: o.nome, em: o.em.toISOString() });
  }
  return saida;
}

/**
 * O retrato do app (GET /api/tecnico/atividades/:id): troca o autor de cada coisa pelo sinal `podeMexer` (o id de quem
 * lançou não vai para o aparelho) e põe, em cada equipamento, o colega que mexeu depois (N8).
 */
export async function autoriaParaRetrato(exec: Execucao, ator: AtorDoApp) {
  const lider = await ehLiderDaAtividade(ator, exec.atividade.id);
  const so = { usuarioId: ator.usuarioId };
  const ouLider = { usuarioId: ator.usuarioId, lider };
  const minhas = exec.equipamentos.flatMap((q) => q.fotos.filter((f) => f.criadoPorId === ator.usuarioId).map((f) => ({ equipamentoId: q.equipamento.id, criadoEm: f.criadoEm })));
  const colegas = await colegasNosEquipamentos(exec.atividade.id, ator.usuarioId, minhas);
  return {
    equipamentos: exec.equipamentos.map((q) => ({
      ...q,
      fotos: q.fotos.map(({ criadoPorId, ...f }) => ({ ...f, podeMexer: podeMexerNoQueLancou(so, criadoPorId) })),
      colega: colegas.get(q.equipamento.id) ?? null,
    })),
    adicionais: exec.adicionais.map(({ criadoPorId, fotos, ...a }) => ({
      ...a, podeMexer: podeMexerNoQueLancou(ouLider, criadoPorId),
      // A foto do serviço extra: quem a tirou, o dono do serviço ou o líder
      fotos: fotos.map(({ criadoPorId: deQuem, ...f }) => ({ ...f, podeMexer: podeMexerNoQueLancou(ouLider, deQuem) || podeMexerNoQueLancou(so, criadoPorId) })),
    })),
    fotosServico: exec.fotosServico.map(({ criadoPorId, ...f }) => ({ ...f, podeMexer: podeMexerNoQueLancou(ouLider, criadoPorId) })),
  };
}
