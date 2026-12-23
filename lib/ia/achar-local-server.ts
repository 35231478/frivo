/** Frivo IA: o local do cliente de que a pessoa fala ("Filial Norte", "anexo"). Só os ativos, na empresa da sessão. */
import { prisma } from "@/lib/prisma";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { t, type ContextoIA } from "@/lib/ia/base";

export interface LocalAchado { id: string; nome: string }

/** O local dito ou o único do cliente. Sem dizer qual e com vários: `local` nulo, e quem chama decide se pergunta */
export async function acharLocal(clienteId: string | null, dito: string | undefined, ctx: ContextoIA): Promise<{ local: LocalAchado | null; locais: LocalAchado[] } | Extract<Pendencia, { erro: string } | { escolher: string }>> {
  const locais = clienteId ? await prisma.unidade.findMany({ where: { empresaId: ctx.empresaId, clienteId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [];
  if (!dito) return { local: locais.length === 1 ? locais[0] : null, locais };
  const achados = citados(dito, locais, (l) => [l.nome]);
  if (achados.length === 1) return { local: achados[0], locais };
  if (achados.length > 1) return { escolher: "local", opcoes: achados.slice(0, 5).map((l) => l.nome) };
  return { erro: `O cliente não tem local ativo com "${t(dito, 60)}". Locais: ${locais.slice(0, 10).map((l) => l.nome).join(", ") || "nenhum"}.` };
}
