/**
 * Licitações › Execução › Gerar contrato, no servidor: o pré-preenchimento do contrato novo (/contratos/novo?licitacaoId=)
 * e a ligação da licitação ao contrato salvo. Só a licitação ganha, da empresa, com o cliente escolhido e ainda sem
 * contrato. Ver a licitação pede Licitações › Visualizar (com o módulo ligado); ligar o contrato pede Licitações › Editar.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { fichaDaLicitacao } from "@/lib/licitacoes/ficha-servidor";
import { contratoDaLicitacao, type ContratoDaLicitacao } from "@/lib/licitacoes/contrato";

type Quem = { empresaId: string; permissoes: unknown; role?: string | null };

const podeLicitacao = async (u: Quem, acao: "visualizar" | "editar") =>
  pode(u.permissoes as Permissoes, "licitacao", acao, u.role ?? undefined) && temModulo(u.empresaId, "licitacoes");

/** O contrato novo preenchido com a licitação; null quando ela não serve (a página abre como sem licitação) */
export async function contratoDaLicitacaoNaTela(u: Quem, licitacaoId: string | undefined): Promise<ContratoDaLicitacao | null> {
  if (!licitacaoId || !(await podeLicitacao(u, "visualizar"))) return null;
  const f = await fichaDaLicitacao(u.empresaId, licitacaoId);
  if (!f || f.licitacao.etapa !== "GANHA" || f.licitacao.contratoId) return null;
  return contratoDaLicitacao(f);
}

export const MSG_LICITACAO_CONTRATO = "A licitação não está ganha, é de outro cliente ou já tem contrato.";

/**
 * Antes de criar o contrato: a licitação de origem serve? Devolve o id para ligar depois, null quando a pessoa não
 * pode editar licitações (o contrato é criado e a ligação fica para a aba Execução) e lança quando não serve.
 */
export async function licitacaoParaLigar(u: Quem, licitacaoId: string | null | undefined, clienteId: string): Promise<string | null> {
  if (!licitacaoId) return null;
  if (!(await podeLicitacao(u, "editar"))) return null;
  const l = await prisma.licitacao.findFirst({ where: { id: licitacaoId, empresaId: u.empresaId }, select: { id: true, etapa: true, clienteId: true, contratoId: true } });
  if (!l || l.etapa !== "GANHA" || l.clienteId !== clienteId || l.contratoId) throw new Error(MSG_LICITACAO_CONTRATO);
  return l.id;
}

/** Depois de criar: a licitação passa a apontar para o contrato (só se ainda estiver sem contrato) */
export async function ligarContratoNaLicitacao(empresaId: string, licitacaoId: string, contratoId: string): Promise<void> {
  await prisma.licitacao.updateMany({ where: { id: licitacaoId, empresaId, contratoId: null }, data: { contratoId } });
}

/** De qual licitação o contrato nasceu (a visualização do contrato mostra em Origem). Sem o módulo ou a permissão, null. */
export async function licitacaoDoContrato(u: Quem, contratoId: string): Promise<{ id: string; numero: string; ataNumero: string | null } | null> {
  if (!(await podeLicitacao(u, "visualizar"))) return null;
  return prisma.licitacao.findFirst({ where: { empresaId: u.empresaId, contratoId }, select: { id: true, numero: true, ataNumero: true }, orderBy: { criadoEm: "asc" } });
}
