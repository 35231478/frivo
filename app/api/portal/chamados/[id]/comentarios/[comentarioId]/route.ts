import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { escopoDasOs } from "@/lib/portal-server";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { corrigirComentarioDoPortal } from "@/lib/portal/voltas-server";

type Params = { params: Promise<{ id: string; comentarioId: string }> };

/** PATCH /api/portal/chamados/[id]/comentarios/[comentarioId] { texto } — o cliente corrige o próprio comentário em até 15 minutos. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const p = sessao.user.permissoes;
  if (!p?.verOS && !p?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para responder nos chamados. Fale com a empresa." }, { status: 403 });
  const { id: contatoId, empresaId, clienteId } = sessao.user;
  // A correção avisa a empresa: conta no mesmo limite das respostas (SEG-29)
  const bloqueio = await conferirBloqueio("PORTAL_COMENTARIO", { usuarioId: contatoId });
  if (bloqueio.bloqueado) return NextResponse.json({ erro: `Muitas respostas em sequência. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429 });
  const { id, comentarioId } = await params;
  const corpo = await req.json().catch(() => null);
  const r = await corrigirComentarioDoPortal({ id: contatoId, nome: sessao.user.name?.trim() || sessao.user.clienteNome || "Cliente", empresaId, clienteId, escopo: { ...escopoDasOs(sessao.user) } }, id, comentarioId, corpo?.texto);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  await registrarTentativa("PORTAL_COMENTARIO", { usuarioId: contatoId });
  return NextResponse.json({ ok: true });
}
