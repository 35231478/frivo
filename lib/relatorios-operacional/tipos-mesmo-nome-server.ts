import { prisma } from "@/lib/prisma";
import { idsDoTipo, juntarMesmoNome } from "./tipos-mesmo-nome";

/** De cada id do cadastro à chave do nome dele, e o nome de cada chave */
export async function tiposPorNome(empresaId: string): Promise<{ chaveDe: (id: string) => string; nomeDe: (chave: string) => string | undefined }> {
  const juntos = juntarMesmoNome(await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } }));
  const chaves = new Map(juntos.flatMap((t) => idsDoTipo(t.id).map((id) => [id, t.id] as const)));
  const nomes = new Map(juntos.map((t) => [t.id, t.nome]));
  return { chaveDe: (id) => chaves.get(id) ?? id, nomeDe: (chave) => nomes.get(chave) };
}
