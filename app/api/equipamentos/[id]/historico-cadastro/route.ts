import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { rotuloCampo } from "@/lib/equipamento/alteracoes-campo";
import type { AcaoEquipamento, AlteracaoCampo } from "@/lib/equipamento/historico-cadastro";

/**
 * O Histórico do cadastro do equipamento (como no Field): as gravações do escritório (equipamento_alteracoes) e as
 * correções feitas em campo que valeram (equipamento_alteracoes_campo), da mais nova para a mais antiga, com quem fez e
 * o que mudou (de e para). Só leitura. O equipamento de antes do histórico mostra o cadastro pela data.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const equipamento = await prisma.equipamento.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, criadoEm: true } });
  if (!equipamento) return NextResponse.json({ erro: "Equipamento não encontrado" }, { status: 404 });

  const [escritorio, campo] = await Promise.all([
    prisma.equipamentoAlteracao.findMany({
      where: { equipamentoId: id, empresaId: u.empresaId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 500,
      select: { id: true, acao: true, usuarioNome: true, alteracoes: true, criadoEm: true },
    }).catch(() => []), // sem a tabela (SQL ainda não rodado): só o que veio de campo
    prisma.equipamentoAlteracaoCampo.findMany({
      // Só o que valeu no cadastro: aplicada na hora (e não voltou) ou aplicada pelo escritório depois
      where: { equipamentoId: id, empresaId: u.empresaId, OR: [{ aplicada: true, situacao: { not: "VOLTOU" } }, { situacao: "APLICADA" }] },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 500,
      select: { id: true, campo: true, valorAntes: true, valorDepois: true, criadoEm: true, por: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true } } },
    }),
  ]);

  const registros: { id: string; acao: AcaoEquipamento; quem: string | null; em: string; alteracoes: AlteracaoCampo[]; os?: { id: string; numero: string } | null }[] = [
    ...escritorio.map((l) => ({
      id: l.id, acao: l.acao as AcaoEquipamento, quem: l.usuarioNome, em: l.criadoEm.toISOString(),
      alteracoes: (Array.isArray(l.alteracoes) ? l.alteracoes : []) as unknown as AlteracaoCampo[],
    })),
    ...campo.map((c) => ({
      id: `campo-${c.id}`, acao: "CAMPO" as const, quem: c.por?.nome ?? null, em: c.criadoEm.toISOString(),
      alteracoes: [{ campo: c.campo, rotulo: rotuloCampo(c.campo), de: c.valorAntes, para: c.valorDepois }],
      os: c.ordemServico ? { id: c.ordemServico.id, numero: String(c.ordemServico.numero) } : null,
    })),
  ].sort((a, b) => b.em.localeCompare(a.em));

  // Sem a linha do cadastro (equipamento de antes do histórico): o cadastro entra pela data, sem autor
  if (!registros.some((r) => r.acao === "CRIADO")) {
    registros.push({ id: "criacao", acao: "CRIADO", quem: null, em: equipamento.criadoEm.toISOString(), alteracoes: [] });
  }
  return NextResponse.json({ registros });
}
