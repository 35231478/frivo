/**
 * O ISS do orçamento (lib/orcamentos/iss-orcamento.ts) — a parte que lê o banco, sempre da empresa de quem chama.
 */
import { prisma } from "@/lib/prisma";
import { listarRegrasIss, municipioDoPrestador } from "@/lib/fiscal/iss-municipio-server";
import { issDoOrcamento, type IssDoOrcamento, type RegraIssOrcamento } from "@/lib/orcamentos/iss-orcamento";

/** A regra da empresa (alíquota de Configurações, município do prestador e a tabela de cidades) */
export async function regraIssOrcamento(empresaId: string): Promise<RegraIssOrcamento> {
  const [cfg, cidades] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true } }),
    listarRegrasIss(empresaId),
  ]);
  const aliquotaEmpresa = Number(cfg?.issAliquota ?? 0);
  // Sem nenhuma cidade na tabela a regra é a de sempre (a alíquota da empresa): não precisa do prestador
  if (!cidades.length) return { aliquotaEmpresa, prestador: null, cidades };
  const p = await municipioDoPrestador(empresaId);
  return { aliquotaEmpresa, prestador: p ? { cidade: p.cidade, uf: p.uf, chave: p.chave } : null, cidades };
}

/** A alíquota para o orçamento deste cliente e desta unidade (unidade e cliente sempre da empresa) */
export async function issDoOrcamentoNoBanco(
  empresaId: string, alvo: { clienteId: string; unidadeId?: string | null }, regra?: RegraIssOrcamento,
): Promise<IssDoOrcamento> {
  const r = regra ?? await regraIssOrcamento(empresaId);
  if (!r.cidades.length) return issDoOrcamento(r, []);
  const [unidade, cliente] = await Promise.all([
    alvo.unidadeId ? prisma.unidade.findFirst({ where: { id: alvo.unidadeId, empresaId }, select: { cidade: true, estado: true } }) : null,
    prisma.cliente.findFirst({ where: { id: alvo.clienteId, empresaId }, select: { cidade: true, estado: true } }),
  ]);
  return issDoOrcamento(r, [unidade, cliente]);
}
