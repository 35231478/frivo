import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { GRUPOS_OPCIONAIS } from "@/lib/mensagens/parar";
import { definirAviso } from "@/lib/mensagens/parar-server";

const corpo = z.object({ grupo: z.enum(GRUPOS_OPCIONAIS), receber: z.boolean() }).strict();
const MSG_SESSAO = "Sessão encerrada. Entre de novo.";

/** Minha conta: o PRÓPRIO contato liga e desliga os avisos opcionais. O e-mail vem do cadastro dele, nunca do corpo */
export async function PATCH(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user?.id) return NextResponse.json({ erro: MSG_SESSAO }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página." }, { status: 400 });

  const { id, empresaId, clienteId } = sessao.user;
  const contato = await prisma.contatoCliente.findFirst({ where: { id, empresaId, clienteId, ativo: true }, select: { email: true } });
  if (!contato?.email) return NextResponse.json({ erro: MSG_SESSAO }, { status: 401 });
  if (!(await definirAviso({ empresaId, email: contato.email, ...lido.data })))
    return NextResponse.json({ erro: "Não foi possível salvar. Tente de novo mais tarde." }, { status: 503 });
  return NextResponse.json({ ok: true, ...lido.data });
}
