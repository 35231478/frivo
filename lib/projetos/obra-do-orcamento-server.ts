/**
 * PRJ-09: a seção "Gerar obra" do orçamento. Aparece no orçamento comum aprovado (ou que já gerou obra) com o módulo
 * Projetos ligado. O botão pede Projetos › Criar, a mesma exigência do POST /api/projetos.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import type { CobrancaDoOrcamento } from "@/lib/projetos/troca-da-cobranca";
import { cobrancaDoOrcamento, podeTrocarCobranca } from "@/lib/projetos/troca-da-cobranca-server";

type Quem = { permissoes?: Permissoes | null; role?: string };

export interface ObraDoOrcamentoNaTela {
  mostrar: boolean;
  obra: { id: string; numero: string } | null;
  podeCriar: boolean;
  /** As pessoas para o campo Responsável da gaveta (só quando o botão aparece) */
  usuarios: { id: string; nome: string }[];
  /** A cobrança que o orçamento já tem (a aprovação fatura sozinha), para quem pode trocá-la pelo plano da obra */
  cobranca: CobrancaDoOrcamento | null;
}

const NADA: ObraDoOrcamentoNaTela = { mostrar: false, obra: null, podeCriar: false, usuarios: [], cobranca: null };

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
  const [usuarios, cobranca] = podeCriar ? await Promise.all([
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    podeTrocarCobranca(u) ? cobrancaDoOrcamento(empresaId, orcamento.id) : null,
  ]) : [[], null];
  return { mostrar: !!obra || podeCriar, obra, podeCriar, usuarios, cobranca };
}
