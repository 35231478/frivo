import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { erroDoMarcador, nomeDoCadastro } from "@/lib/os/ficha/dados-novos-field";

/**
 * MARCADORES da OS (OS igual ao Field, parte 7): a lista de cada empresa (nome e cor), marcada em Dados da OS.
 *  - GET (OS › Visualizar): os ativos, por nome;
 *  - POST { nome, cor } (OS › Editar): cria um, pelo "+ Adicionar" da própria OS. Nome repetido na empresa: 409.
 */
const SELECT = { id: true, nome: true, cor: true } as const;

export async function GET() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const lista = await prisma.osMarcador.findMany({ where: { empresaId: guard.session.user.empresaId, ativo: true }, select: SELECT, orderBy: { nome: "asc" } });
  return NextResponse.json(lista);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const pedido = await req.json().catch(() => ({}));
  const erro = erroDoMarcador(pedido ?? {});
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const empresaId = guard.session.user.empresaId;
  const nome = nomeDoCadastro(pedido.nome);
  const existe = await prisma.osMarcador.findFirst({ where: { empresaId, nome: { equals: nome, mode: "insensitive" } }, select: { ...SELECT, ativo: true } });
  if (existe?.ativo) return NextResponse.json({ erro: "Já existe um marcador com esse nome." }, { status: 409 });
  // O desativado com o mesmo nome volta para a lista (o nome é único na empresa)
  const marcador = existe
    ? await prisma.osMarcador.update({ where: { id: existe.id }, data: { ativo: true, cor: pedido.cor }, select: SELECT })
    : await prisma.osMarcador.create({ data: { empresaId, nome, cor: pedido.cor }, select: SELECT });
  return NextResponse.json({ marcador }, { status: 201 });
}
