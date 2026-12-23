import { prisma } from "@/lib/prisma";

/**
 * A FOTO DO USUÁRIO LOGADO (menu lateral, cabeçalho), a mesma regra de lib/colaborador/foto-server ao contrário:
 *  - a foto de perfil do login (Meu perfil, primeiro acesso do app);
 *  - sem ela, a foto da ficha do colaborador com o mesmo e-mail na empresa (quem pôs a foto pela ficha aparece com ela).
 *
 * Vai como endereço (/api/perfil/avatar?v=…), nunca o base64: antes a foto ia inteira dentro de toda página do painel,
 * três vezes (menu, menu do celular e cabeçalho). `v` muda quando o login ou a ficha mudam.
 */
export const urlFotoDoUsuario = (versao: number) => `/api/perfil/avatar?v=${versao}`;

/** A versão da foto (sem ler a foto), ou null se a pessoa não tem foto em lugar nenhum */
export async function versaoFotoDoUsuario(empresaId: string, usuarioId: string): Promise<number | null> {
  const linhas = await prisma.$queryRaw<{ versao: Date | null }[]>`
    SELECT CASE
      WHEN u.avatar IS NOT NULL AND u.avatar <> '' THEN u.atualizado_em
      ELSE (SELECT MAX(t.atualizado_em) FROM tecnicos t
             WHERE t.empresa_id = u.empresa_id AND t.email IS NOT NULL AND lower(t.email) = lower(u.email)
               AND t.avatar IS NOT NULL AND t.avatar <> '')
    END AS versao
    FROM usuarios u
    WHERE u.id = ${usuarioId} AND u.empresa_id = ${empresaId}`;
  const v = linhas[0]?.versao;
  return v ? new Date(v).getTime() : null;
}

/**
 * O endereço da foto de cada usuário pedido que tem foto (o Histórico da OS mostra quem fez). Uma leitura só, sem o base64;
 * a foto sai de /api/usuarios/:id/avatar, com a mesma regra (a do login ou a da ficha com o mesmo e-mail).
 */
export async function fotosDosUsuarios(empresaId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map();
  const linhas = await prisma.$queryRaw<{ id: string; versao: Date | null }[]>`
    SELECT u.id, CASE
      WHEN u.avatar IS NOT NULL AND u.avatar <> '' THEN u.atualizado_em
      ELSE (SELECT MAX(t.atualizado_em) FROM tecnicos t
             WHERE t.empresa_id = u.empresa_id AND t.email IS NOT NULL AND lower(t.email) = lower(u.email)
               AND t.avatar IS NOT NULL AND t.avatar <> '')
    END AS versao
    FROM usuarios u
    WHERE u.id = ANY(${unicos}) AND u.empresa_id = ${empresaId}`;
  return new Map(linhas.filter((l) => l.versao).map((l) => [l.id, `/api/usuarios/${l.id}/avatar?v=${new Date(l.versao!).getTime()}`]));
}

/** O endereço da foto do usuário, ou null (as telas mostram as iniciais) */
export async function fotoDoUsuarioPorEndereco(empresaId: string, usuarioId: string): Promise<string | null> {
  const v = await versaoFotoDoUsuario(empresaId, usuarioId);
  return v == null ? null : urlFotoDoUsuario(v);
}

/** A foto em si (data URL), para a rota que serve a imagem */
export async function fotoDoUsuario(empresaId: string, usuarioId: string): Promise<string | null> {
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { avatar: true, email: true } });
  if (!u) return null;
  if (u.avatar) return u.avatar;
  const email = u.email?.trim();
  if (!email) return null;
  const t = await prisma.tecnico.findFirst({
    where: { empresaId, email: { equals: email, mode: "insensitive" }, AND: [{ avatar: { not: null } }, { avatar: { not: "" } }] },
    select: { avatar: true }, orderBy: { atualizadoEm: "desc" },
  });
  return t?.avatar || null;
}
