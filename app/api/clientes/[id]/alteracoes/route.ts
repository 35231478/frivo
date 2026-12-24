import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import type { AcaoCliente, AlteracaoCampo } from "@/lib/clientes/alteracoes";

/**
 * O Histórico do cadastro do cliente (como no Field): as gravações do cadastro, da mais nova para a mais antiga, com
 * quem fez e o que mudou (de e para). Só leitura. O cliente de antes da tabela mostra a criação pela data do cadastro.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, criadoEm: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  const linhas = await prisma.clienteAlteracao.findMany({
    where: { clienteId: id, empresaId: u.empresaId },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { id: true, acao: true, usuarioNome: true, alteracoes: true, criadoEm: true },
  });
  const registros = linhas.map((l) => ({
    id: l.id, acao: l.acao as AcaoCliente, quem: l.usuarioNome, em: l.criadoEm.toISOString(),
    // "ids": os registros trazidos na junção de cadastros, guardados só para conferência
    alteracoes: ((Array.isArray(l.alteracoes) ? l.alteracoes : []) as unknown as AlteracaoCampo[]).filter((a) => a?.campo !== "ids"),
  }));
  // Sem a linha da criação (cliente de antes do histórico): a criação entra pela data do cadastro, sem autor
  if (!registros.some((r) => r.acao === "CRIADO")) {
    registros.push({ id: "criacao", acao: "CRIADO", quem: null, em: cliente.criadoEm.toISOString(), alteracoes: [] });
  }
  return NextResponse.json({ registros });
}
