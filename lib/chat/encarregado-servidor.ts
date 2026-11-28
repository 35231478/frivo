/**
 * CHAT-2 (PR A) — "Meu encarregado", no SERVIDOR: quem é o encarregado de cada técnico e quem um líder atende.
 *
 *  - O encarregado de um técnico é o PAPEL: o líder (equipes.lider_id) de cada equipe ATIVA de que ele é membro, menos
 *    ele mesmo. Sem equipe, ou equipe sem líder: sem "Meu encarregado" (nada de conversa órfã).
 *  - O líder vê e responde as conversas dos membros das equipes ativas que ele lidera. Trocou o líder (ou o técnico
 *    trocou de equipe): o líder novo vê dali em diante E o histórico (é assunto de trabalho); o antigo deixa de ver.
 *  - Técnico e usuário se ligam pelo e-mail (a mesma convenção do chat e do app). Técnico inativo ou sem login no app
 *    fica de fora (não há com quem conversar).
 */
import { prisma } from "@/lib/prisma";

export interface PessoaDaEquipe { tecnicoId: string; usuarioId: string; nome: string }

/** Os usuários (login do app) destes técnicos, pelo e-mail: tecnicoId → usuário */
async function loginsDosTecnicos(empresaId: string, tecnicos: { id: string; nome: string; email: string | null }[]): Promise<PessoaDaEquipe[]> {
  const comEmail = tecnicos.filter((t) => (t.email ?? "").trim());
  if (!comEmail.length) return [];
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true, OR: comEmail.map((t) => ({ email: { equals: t.email!.trim(), mode: "insensitive" as const } })) },
    select: { id: true, email: true },
  });
  const porEmail = new Map(usuarios.map((u) => [u.email.trim().toLowerCase(), u]));
  const vistos = new Set<string>();
  return comEmail.flatMap((t) => {
    const u = porEmail.get(t.email!.trim().toLowerCase());
    if (!u || vistos.has(u.id)) return [];
    vistos.add(u.id);
    return [{ tecnicoId: t.id, usuarioId: u.id, nome: t.nome }];
  });
}

const SELECT_TECNICO = { id: true, nome: true, email: true } as const;

/** Os encarregados deste técnico (os líderes das equipes ativas dele, menos ele), com login no app */
export async function encarregadosDoTecnico(empresaId: string, tecnicoId: string | null | undefined): Promise<PessoaDaEquipe[]> {
  if (!tecnicoId) return [];
  const equipes = await prisma.equipe.findMany({
    where: { empresaId, status: "ATIVA", liderId: { not: null }, membros: { some: { id: tecnicoId } } },
    select: { lider: { select: { ...SELECT_TECNICO, ativo: true } } },
  });
  const lideres = new Map(equipes.flatMap((e) => (e.lider && e.lider.ativo && e.lider.id !== tecnicoId ? [[e.lider.id, e.lider]] as const : [])));
  return loginsDosTecnicos(empresaId, [...lideres.values()]);
}

/** Quem este líder atende: os membros (ativos, com login) das equipes ativas que ele lidera, menos ele */
export async function equipeDoLider(empresaId: string, tecnicoId: string | null | undefined): Promise<PessoaDaEquipe[]> {
  if (!tecnicoId) return [];
  const membros = await prisma.tecnico.findMany({
    where: { empresaId, ativo: true, id: { not: tecnicoId }, equipesMembro: { some: { empresaId, status: "ATIVA", liderId: tecnicoId } } },
    select: SELECT_TECNICO, orderBy: { nome: "asc" },
  });
  return loginsDosTecnicos(empresaId, membros);
}

/**
 * As conversas do encarregado que esta pessoa do app vê (pelos usuários donos): a dela (se tem encarregado) e as dos
 * membros que ela lidera. Uma lista vazia = nenhuma.
 */
export async function donosVisiveis(empresaId: string, usuarioId: string, tecnicoId: string | null | undefined): Promise<{ donos: string[]; encarregados: PessoaDaEquipe[]; equipe: PessoaDaEquipe[] }> {
  const [encarregados, equipe] = await Promise.all([encarregadosDoTecnico(empresaId, tecnicoId), equipeDoLider(empresaId, tecnicoId)]);
  return { donos: [...(encarregados.length ? [usuarioId] : []), ...equipe.map((m) => m.usuarioId)], encarregados, equipe };
}

/** O técnico (pelo usuário do app) — para saber os líderes de quem escreveu */
export async function tecnicoDoLogin(empresaId: string, usuarioId: string): Promise<string | null> {
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { email: true } });
  const e = (u?.email ?? "").trim();
  if (!e) return null;
  const t = await prisma.tecnico.findFirst({ where: { empresaId, ativo: true, email: { equals: e, mode: "insensitive" } }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  return t?.id ?? null;
}
