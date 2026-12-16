/**
 * PRJ-09: a seção "Gerar obra" do orçamento. Aparece no orçamento comum aprovado (ou que já gerou obra) com o módulo
 * Projetos ligado. O botão pede Projetos › Criar, a mesma exigência do POST /api/projetos.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";

type Quem = { permissoes?: Permissoes | null; role?: string };

export interface ObraDoOrcamentoNaTela {
  mostrar: boolean;
  obra: { id: string; numero: string } | null;
  podeCriar: boolean;
  /** As pessoas para o campo Responsável da gaveta (só quando o botão aparece) */
  usuarios: { id: string; nome: string }[];
}

const NADA: ObraDoOrcamentoNaTela = { mostrar: false, obra: null, podeCriar: false, usuarios: [] };

export async function obraDoOrcamentoNaTela(
  empresaId: string,
  orcamento: { id: string; tipo: string; status: string },
  u: Quem,
): Promise<ObraDoOrcamentoNaTela> {
  if (orcamento.tipo !== "COMUM" || !(await temModulo(empresaId, "projetos"))) return NADA;
  const obra = await prisma.projeto.findFirst({
    where: { empresaId, orcamentoId: orcamento.id, ativo: true }, orderBy: { criadoEm: "asc" }, select: { id: true, numero: true },
  });
  if (!obra && orcamento.status !== "APROVADO") return NADA;
  const podeCriar = !obra && pode(u.permissoes, "projetos", "criar", u.role);
  const usuarios = podeCriar
    ? await prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } })
    : [];
  return { mostrar: !!obra || podeCriar, obra, podeCriar, usuarios };
}
