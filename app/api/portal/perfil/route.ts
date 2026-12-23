import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { regravarSessaoPortal } from "@/lib/portal/sessao-cookie-portal";
import { perfilSchema } from "@/lib/portal/perfil";

/**
 * PC2-15, Minha conta: o PRÓPRIO contato corrige nome, cargo, telefone e WhatsApp. O contato vem da sessão (nada de
 * id no corpo; o schema é estrito: e-mail, papel, locais e permissões não passam). O nome novo já vale nesta sessão
 * (o cookie é regravado), sem sair e entrar de novo.
 */
export async function PATCH(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user?.id) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;

  const parsed = perfilSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Revise os campos e tente de novo.");

  const feito = await prisma.contatoCliente.updateMany({
    where: { id: sessao.user.id, empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, ativo: true },
    data: parsed.data,
  });
  if (!feito.count) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });

  const res = NextResponse.json({ ok: true, nome: parsed.data.nome });
  await regravarSessaoPortal(req, res, (t) => ({ ...t, name: parsed.data.nome }));
  return res;
}
