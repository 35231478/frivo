import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { cabeMaisUm } from "@/lib/portal/limite-acessos";
import { limiteDoCliente } from "@/lib/portal/limite-acessos-server";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";

type Params = { params: Promise<{ id: string; contatoId: string }> };

/**
 * Bloquear e desbloquear o acesso ao portal (#607, Parte 3, item e), só pela empresa, na aba Portal da ficha do cliente.
 *  - Bloquear: o contato não entra e a sessão aberta cai na leitura seguinte (lib/sessao-portal). A senha, o papel e os
 *    locais ficam, e a vaga fica livre (decisão do Edione, 18/12: o bloqueado não conta no limite).
 *  - Desbloquear: volta como estava, sem convite novo, mas só se houver vaga; com o limite cheio, é recusado (409).
 *  - O Administrador do cliente não desbloqueia (lib/portal/pessoas-server recusa mexer em quem está bloqueado).
 * POST = bloquear, DELETE = desbloquear. Por empresa e por cliente: um id de outro cliente ou empresa responde 404.
 */
async function trocarBloqueio(bloquear: boolean, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const contato = await prisma.contatoCliente.findFirst({
    where: { id: contatoId, clienteId: id, empresaId },
    select: { id: true, nome: true, senha: true, ativo: true, acessoBloqueadoEm: true },
  });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });
  // Sem acesso não há o que bloquear: para impedir a entrada de quem não tem acesso, basta não liberar
  if (bloquear && !contato.senha) return NextResponse.json({ erro: "Este contato não tem acesso ao portal." }, { status: 409 });

  // Desbloquear volta a ocupar vaga: com o limite cheio, a empresa aumenta o limite ou revoga outro acesso antes
  if (!bloquear && contato.acessoBloqueadoEm && contato.senha && contato.ativo) {
    const s = await limiteDoCliente(empresaId, id);
    if (s && !cabeMaisUm(s)) return NextResponse.json({ erro: msgDesbloqueioSemVaga(s.limite), limite: s.limite }, { status: 409 });
  }

  const acessoBloqueadoEm = bloquear ? (contato.acessoBloqueadoEm ?? new Date()) : null;
  await prisma.contatoCliente.update({ where: { id: contato.id }, data: { acessoBloqueadoEm } });
  // Repetir o bloqueio (ou o desbloqueio) não muda nada: não deixa outra linha no histórico
  if (bloquear !== !!contato.acessoBloqueadoEm) await registrarNoAcesso({ empresaId, clienteId: id, contato }, { usuarioId: session.user!.id, nome: session.user!.name }, [{ acao: bloquear ? "BLOQUEOU" : "DESBLOQUEOU" }]);
  return NextResponse.json({ id: contato.id, acessoBloqueadoEm });
}

function msgDesbloqueioSemVaga(l: number) {
  const a = l === 1 ? "acesso" : "acessos";
  return `Não foi possível desbloquear: o limite de ${l} ${a} está cheio. Aumente o limite ou revogue outro acesso.`;
}

export const POST = (_: NextRequest, ctx: Params) => trocarBloqueio(true, ctx);
export const DELETE = (_: NextRequest, ctx: Params) => trocarBloqueio(false, ctx);
