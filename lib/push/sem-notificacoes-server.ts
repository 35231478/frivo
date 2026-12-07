/**
 * Notificações do colaborador definidas pela gestão — a DETECÇÃO (o que o sistema não consegue impedir: negar a
 * permissão no celular, nunca ativar, a inscrição expirar ou ser removida). Regras em lib/push/regras-app.
 *
 * Quem conta: colaborador ativo no MODO TÉCNICO (o app), numa empresa com algum aviso OBRIGATÓRIO, sem nenhuma
 * inscrição de push que ainda receba. "Há N dias": desde a última notificação que chegou a um aparelho dele (ou desde
 * que o usuário existe). Servidor sem as chaves de notificação: ninguém recebe nada, então não há o que apontar.
 * Avisa a gestão (Pendências e Colaboradores) e o próprio app; nunca trava o trabalho.
 */
import { prisma } from "@/lib/prisma";
import { pushLigado } from "@/lib/push/config";
import { permissoesDoUsuario } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { diasSemNotificacao, inscricaoValida, lerRegrasApp, temObrigatorio } from "@/lib/push/regras-app";

export interface SemNotificacao { usuarioId: string; tecnicoId: string; nome: string; dias: number }

/** `tecnicoId`: só aquele colaborador (a ficha dele), sem varrer a empresa inteira. */
export async function colaboradoresSemNotificacao(empresaId: string, agora: Date = new Date(), tecnicoId?: string): Promise<SemNotificacao[]> {
  if (!pushLigado()) return [];
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { appPushRegras: true } });
  if (!temObrigatorio(lerRegrasApp(cfg?.appPushRegras))) return [];
  const tecnicos = await prisma.tecnico.findMany({ where: { empresaId, ativo: true, email: { not: null }, ...(tecnicoId && { id: tecnicoId }) }, select: { id: true, nome: true, email: true } });
  if (!tecnicos.length) return [];
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true, OR: tecnicos.map((t) => ({ email: { equals: t.email!.trim(), mode: "insensitive" as const } })) },
    select: { id: true, email: true, role: true, criadoEm: true, perfilAcesso: { select: { permissoes: true, ativo: true } } },
  });
  const tecnicoDe = new Map(tecnicos.map((t) => [t.email!.trim().toLowerCase(), t]));
  const doApp = usuarios.flatMap((u) => {
    const t = tecnicoDe.get(u.email.trim().toLowerCase());
    return t && emModoTecnico({ role: u.role, permissoes: permissoesDoUsuario(u), tecnicoId: t.id }) ? [{ u, t }] : [];
  });
  if (!doApp.length) return [];
  const ids = doApp.map((x) => x.u.id);
  const [inscricoes, entregas] = await Promise.all([
    prisma.pushSubscription.findMany({ where: { userId: { in: ids } }, select: { userId: true, ultimoStatus: true, falhas: true } }),
    prisma.pushEnvio.groupBy({ by: ["usuarioId"], where: { empresaId, usuarioId: { in: ids }, aparelhos: { gt: 0 } }, _max: { criadoEm: true } }),
  ]);
  const comValida = new Set(inscricoes.filter(inscricaoValida).map((s) => s.userId));
  const ultima = new Map(entregas.map((e) => [e.usuarioId, e._max.criadoEm]));
  return doApp
    .filter((x) => !comValida.has(x.u.id))
    .map((x) => ({ usuarioId: x.u.id, tecnicoId: x.t.id, nome: x.t.nome, dias: diasSemNotificacao({ ultimaEntrega: ultima.get(x.u.id) ?? null, usuarioDesde: x.u.criadoEm, agora }) }))
    .sort((a, b) => b.dias - a.dias || a.nome.localeCompare(b.nome, "pt-BR"));
}
