/** Os modelos de relatório da empresa: a lista e a gravação (Configurações › Impressão da OS) */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { modeloEmpresaSchema, SELECT_MODELO_EMPRESA, type ModeloNaLista } from "@/lib/relatorio-os/modelo-empresa";

export async function listarModelos(empresaId: string): Promise<ModeloNaLista[]> {
  const lista = await prisma.relatorioModelo.findMany({
    where: { empresaId }, orderBy: { nome: "asc" }, select: { ...SELECT_MODELO_EMPRESA, _count: { select: { clientes: true, tiposOs: true } } },
  });
  return lista.map(({ _count, ...m }) => ({ ...m, uso: _count }));
}

/** O nome de cada modelo, pelo código */
export async function nomesDosModelos(empresaId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const lista = await prisma.relatorioModelo.findMany({ where: { empresaId, id: { in: ids.filter((i): i is string => !!i) } }, select: { id: true, nome: true } });
  return new Map(lista.map((m) => [m.id, m.nome]));
}

type Recusa = { erro: string; campo?: string; status: number };
/** Cria (`id` null) ou muda um modelo da empresa. O nome não se repete, sem diferenciar maiúsculas */
export async function salvarModelo(empresaId: string, id: string | null, corpo: unknown): Promise<Recusa | { id: string; nome: string }> {
  const p = modeloEmpresaSchema.safeParse(corpo);
  if (!p.success) return { erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: String(p.error.issues[0]?.path[0] ?? ""), status: 400 };
  const repetido: Recusa = { erro: "Já existe um modelo com este nome.", campo: "nome", status: 409 };
  if (await prisma.relatorioModelo.findFirst({ where: { empresaId, nome: { equals: p.data.nome, mode: "insensitive" }, ...(id && { id: { not: id } }) }, select: { id: true } })) return repetido;
  try {
    if (!id) return await prisma.relatorioModelo.create({ data: { ...p.data, empresaId }, select: { id: true, nome: true } });
    const { count } = await prisma.relatorioModelo.updateMany({ where: { id, empresaId }, data: p.data });
    return count ? { id, nome: p.data.nome } : { erro: "Registro não encontrado. Atualize a página.", status: 404 };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return repetido;
    throw e;
  }
}
