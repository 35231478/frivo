import { prisma } from "@/lib/prisma";

/**
 * A FOTO DO COLABORADOR, uma regra só (listas, seletores, OS, calendário):
 *  - a foto da ficha do colaborador;
 *  - sem ela, a foto de perfil do login com o mesmo e-mail na empresa (Meu perfil, ou o primeiro acesso do app).
 * A foto de perfil é gravada no login e a ficha não sabia dela: quem pôs a foto pelo perfil não aparecia com foto.
 *
 * Vai como endereço (/api/tecnicos/:id/avatar), nunca o base64: as listas e os seletores ficam leves. `?v=` muda
 * quando a ficha ou o login mudam, para o navegador não mostrar a foto antiga.
 */
export const urlFotoColaborador = (id: string, versao: Date | number) =>
  `/api/tecnicos/${id}/avatar?v=${typeof versao === "number" ? versao : versao.getTime()}`;

/** Os ids (entre os pedidos) que têm foto, cada um com a versão da foto, sem ler a foto. */
export async function idsComFoto(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const linhas = await prisma.$queryRaw<{ id: string; versao: Date }[]>`
    SELECT t.id, GREATEST(t.atualizado_em, MAX(u.atualizado_em)) AS versao
    FROM tecnicos t
    LEFT JOIN usuarios u ON u.empresa_id = t.empresa_id AND t.email IS NOT NULL AND lower(u.email) = lower(t.email)
      AND u.avatar IS NOT NULL AND u.avatar <> ''
    WHERE t.id = ANY(${ids})
    GROUP BY t.id, t.atualizado_em, t.avatar
    HAVING (t.avatar IS NOT NULL AND t.avatar <> '') OR COUNT(u.id) > 0`;
  return new Map(linhas.map((l) => [l.id, new Date(l.versao).getTime()]));
}

/** O endereço da foto de cada colaborador pedido que tem foto. */
export async function fotosDosColaboradores(ids: string[]): Promise<Map<string, string>> {
  const comFoto = await idsComFoto([...new Set(ids)]);
  return new Map([...comFoto].map(([id, versao]) => [id, urlFotoColaborador(id, versao)]));
}

/** A foto em si (data URL): a da ficha ou, sem ela, a do login com o mesmo e-mail. Para a rota que serve a imagem. */
export async function fotoDoColaborador(empresaId: string, id: string): Promise<string | null> {
  const t = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { avatar: true, email: true } });
  if (!t) return null;
  if (t.avatar) return t.avatar;
  const email = t.email?.trim();
  if (!email) return null;
  const u = await prisma.usuario.findFirst({
    where: { empresaId, email: { equals: email, mode: "insensitive" }, AND: [{ avatar: { not: null } }, { avatar: { not: "" } }] },
    select: { avatar: true }, orderBy: { atualizadoEm: "desc" },
  });
  return u?.avatar || null;
}

/** Troca o campo `avatar` de cada pessoa pelo endereço da foto (ou null). */
export async function comFotoPorEndereco<T extends { id: string; atualizadoEm: Date }>(pessoas: T[]): Promise<(Omit<T, "atualizadoEm"> & { avatar: string | null })[]> {
  const fotos = await fotosDosColaboradores(pessoas.map((p) => p.id));
  return pessoas.map(({ atualizadoEm: _versao, ...p }) => ({ ...p, avatar: fotos.get(p.id) ?? null }));
}
