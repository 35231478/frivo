import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contatoDoCliente } from "@/lib/clientes/local-server";
import { registrarAlteracaoLocal } from "@/lib/localizacoes/alteracoes-server";
import { responsavelSchema } from "@/lib/pmoc-locais";
import { lerLocaisDoPlano } from "@/lib/pmoc-locais-server";

type Params = { params: Promise<{ id: string }> };
const naoEncontrado = () => NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });

/** Os locais que o plano cobre: o responsável, o cumprido até hoje e a próxima visita de cada um. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const dados = await lerLocaisDoPlano((await params).id, guard.session.user!.empresaId);
  return dados ? NextResponse.json(dados) : naoEncontrado();
}

/** Define o responsável por um local do plano: é o "Contato responsável" do cadastro do local, com a mesma permissão dele. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!, { id } = await params;
  const corpo = responsavelSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Escolha o local e o responsável." }, { status: 400 });
  const { local, contatoId } = corpo.data;
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId: user.empresaId, equipamentos: { some: { equipamento: { ativo: true, unidadeId: local } } } }, select: { clienteId: true } });
  const antes = p && await prisma.unidade.findFirst({ where: { id: local, empresaId: user.empresaId, clienteId: p.clienteId } });
  if (!antes) return naoEncontrado();
  if (contatoId && !(await contatoDoCliente(contatoId, antes.clienteId, user.empresaId))) return NextResponse.json({ erro: "Escolha um contato deste cliente." }, { status: 400 });
  const depois = await prisma.unidade.update({ where: { id: local }, data: { contatoResponsavelId: contatoId } });
  await registrarAlteracaoLocal(local, "ATUALIZADO", user, antes, depois);
  return NextResponse.json(await lerLocaisDoPlano(id, user.empresaId));
}
