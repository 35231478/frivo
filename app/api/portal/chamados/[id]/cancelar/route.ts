import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { escopoDasOs } from "@/lib/portal-server";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { cancelarChamadoDoPortal } from "@/lib/portal/voltas-server";

type Params = { params: Promise<{ id: string }> };

/** POST /api/portal/chamados/[id]/cancelar { motivo? } — o cliente cancela o chamado que abriu, enquanto ninguém saiu para atender. */
export async function POST(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para cancelar chamados. Fale com a empresa." }, { status: 403 });
  const corpo = await req.json().catch(() => null);
  const { id: contatoId, empresaId, clienteId } = sessao.user;
  const r = await cancelarChamadoDoPortal({ id: contatoId, nome: sessao.user.name?.trim() || sessao.user.clienteNome || "Cliente", empresaId, clienteId, escopo: { ...escopoDasOs(sessao.user) } }, (await params).id, corpo?.motivo);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
