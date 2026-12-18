import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string; contatoId: string }> };

/**
 * Bloquear e desbloquear o acesso ao portal (#607, Parte 3, item e), só pela empresa, na aba Portal da ficha do cliente.
 *  - Bloquear: o contato não entra e a sessão aberta cai na leitura seguinte (lib/sessao-portal). A senha, o papel e os
 *    locais ficam, e a vaga continua ocupada (o Administrador do cliente não troca a pessoa bloqueada por outra).
 *  - Desbloquear: volta como estava, sem convite novo.
 *  - O Administrador do cliente não desbloqueia (lib/portal/pessoas-server recusa mexer em quem está bloqueado).
 * POST = bloquear, DELETE = desbloquear. Por empresa e por cliente: um id de outro cliente ou empresa responde 404.
 */
async function trocarBloqueio(bloquear: boolean, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão" }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const contato = await prisma.contatoCliente.findFirst({
    where: { id: contatoId, clienteId: id, empresaId },
    select: { id: true, senha: true, acessoBloqueadoEm: true },
  });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado" }, { status: 404 });
  // Sem acesso não há o que bloquear: para impedir a entrada de quem não tem acesso, basta não liberar
  if (bloquear && !contato.senha) return NextResponse.json({ erro: "Este contato não tem acesso ao portal." }, { status: 409 });

  const acessoBloqueadoEm = bloquear ? (contato.acessoBloqueadoEm ?? new Date()) : null;
  await prisma.contatoCliente.update({ where: { id: contato.id }, data: { acessoBloqueadoEm } });
  return NextResponse.json({ id: contato.id, acessoBloqueadoEm });
}

export const POST = (_: NextRequest, ctx: Params) => trocarBloqueio(true, ctx);
export const DELETE = (_: NextRequest, ctx: Params) => trocarBloqueio(false, ctx);
