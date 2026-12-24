import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { enviarConvitePortal, VALIDADE_CONVITE_PORTAL_HORAS } from "@/lib/portal/recuperacao";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";

type Params = { params: Promise<{ id: string; contatoId: string }> };

/**
 * CLI-07: "Enviar convite por e-mail" (e o reenvio). O contato já tem acesso liberado; o e-mail leva o link de criar
 * a senha, com a validade do convite. O portal do cliente fica ligado (o acesso é pelo convite, não por uma chave).
 */
export async function POST(req: NextRequest, { params }: Params) {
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
    select: { id: true, nome: true, email: true, senha: true, ativo: true, acessoBloqueadoEm: true },
  });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });
  if (!contato.email) return NextResponse.json({ erro: "Contato sem e-mail de acesso" }, { status: 400 });
  if (!contato.senha) return NextResponse.json({ erro: "Libere o acesso ao portal antes de enviar o convite" }, { status: 400 });
  if (!contato.ativo) return NextResponse.json({ erro: "Contato inativo" }, { status: 400 });
  // #607, item e: o link de um acesso bloqueado não vale (lib/portal/recuperacao); primeiro "Desbloquear"
  if (contato.acessoBloqueadoEm) return NextResponse.json({ erro: "Este acesso está bloqueado. Desbloqueie antes de enviar o convite." }, { status: 409 });

  await prisma.cliente.update({ where: { id }, data: { portalAtivo: true } });
  const r = await enviarConvitePortal(
    { id: contato.id, nome: contato.nome, email: contato.email, senha: contato.senha, empresaId },
    urlBasePublica(req.nextUrl.origin),
  );
  if (!r.ok) return NextResponse.json({ erro: `Convite não enviado: ${r.erro}` }, { status: 502 });
  await registrarNoAcesso({ empresaId, clienteId: id, contato }, { usuarioId: session.user!.id, nome: session.user!.name }, [{ acao: "REENVIOU_CONVITE", detalhe: contato.email }]);
  return NextResponse.json({ ok: true, email: contato.email, validadeHoras: VALIDADE_CONVITE_PORTAL_HORAS });
}
