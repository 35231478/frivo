import { prisma } from "@/lib/prisma";

/**
 * A foto do colaborador vai como endereço (/api/tecnicos/:id/avatar), nunca o base64: as listas e os seletores
 * ficam leves. `?v=` muda quando o cadastro muda, para o navegador não mostrar a foto antiga.
 */
export const urlFotoColaborador = (id: string, atualizadoEm: Date) => `/api/tecnicos/${id}/avatar?v=${atualizadoEm.getTime()}`;

/** Os ids (entre os pedidos) que têm foto, sem ler a foto. */
export async function idsComFoto(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const linhas = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM tecnicos WHERE id = ANY(${ids}) AND avatar IS NOT NULL AND avatar <> ''`;
  return new Set(linhas.map((l) => l.id));
}

/** Troca o campo `avatar` de cada pessoa pelo endereço da foto (ou null). */
export async function comFotoPorEndereco<T extends { id: string; atualizadoEm: Date }>(pessoas: T[]): Promise<(Omit<T, "atualizadoEm"> & { avatar: string | null })[]> {
  const comFoto = await idsComFoto(pessoas.map((p) => p.id));
  return pessoas.map(({ atualizadoEm, ...p }) => ({ ...p, avatar: comFoto.has(p.id) ? urlFotoColaborador(p.id, atualizadoEm) : null }));
}
