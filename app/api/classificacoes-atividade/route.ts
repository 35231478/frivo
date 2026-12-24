import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { erroDaClassificacao, nomeDoCadastro } from "@/lib/os/ficha/dados-novos-field";

/**
 * CLASSIFICAÇÃO DA ATIVIDADE (OS igual ao Field, parte 7): a lista de cada empresa, escolhida em Editar atividade.
 *  - GET (OS › Visualizar): as ativas, por nome;
 *  - POST { nome } (OS › Editar): cria uma, pelo próprio Editar atividade. Nome repetido na empresa: 409.
 */
const SELECT = { id: true, nome: true } as const;

export async function GET() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const lista = await prisma.classificacaoAtividade.findMany({ where: { empresaId: guard.session.user.empresaId, ativo: true }, select: SELECT, orderBy: { nome: "asc" } });
  return NextResponse.json(lista);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const pedido = await req.json().catch(() => ({}));
  const erro = erroDaClassificacao(pedido?.nome);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const empresaId = guard.session.user.empresaId;
  const nome = nomeDoCadastro(pedido.nome);
  const existe = await prisma.classificacaoAtividade.findFirst({ where: { empresaId, nome: { equals: nome, mode: "insensitive" } }, select: { ...SELECT, ativo: true } });
  if (existe?.ativo) return NextResponse.json({ erro: "Já existe uma classificação com esse nome. Use outro nome." }, { status: 409 });
  const classificacao = existe
    ? await prisma.classificacaoAtividade.update({ where: { id: existe.id }, data: { ativo: true }, select: SELECT })
    : await prisma.classificacaoAtividade.create({ data: { empresaId, nome }, select: SELECT });
  return NextResponse.json({ classificacao }, { status: 201 });
}
