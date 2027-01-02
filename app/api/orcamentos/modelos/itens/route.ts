import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { descricaoDoCatalogo } from "@/lib/orcamentos/proposta";
import { exigirPermissao } from "@/lib/permissoes-server";

/** Os serviços e os produtos ativos, para acrescentar um item no modelo. Sem preço: o modelo não guarda preço */
export async function GET() {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const consulta = { where: { empresaId: guard.session.user!.empresaId, ativo: true }, select: { id: true, nome: true, descricao: true }, orderBy: { nome: "asc" } } as const;
  const [servicos, produtos] = await Promise.all([prisma.servico.findMany(consulta), prisma.produto.findMany(consulta)]);
  const de = (tipo: "SERVICO" | "PRODUTO") => (c: { id: string; nome: string; descricao: string | null }) => ({ tipo, id: c.id, nome: c.nome, descricao: descricaoDoCatalogo(c.nome, c.descricao) });
  return NextResponse.json([...servicos.map(de("SERVICO")), ...produtos.map(de("PRODUTO"))]);
}
