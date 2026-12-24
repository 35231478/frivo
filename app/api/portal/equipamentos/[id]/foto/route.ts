import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { escolherFoto, respostaFotoEquipamento } from "@/lib/arquivos/foto-equipamento";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { dentroDoLocal } from "@/lib/portal/escopo-local";

type Params = { params: Promise<{ id: string }> };

/**
 * Portal do cliente: a foto de um equipamento ATIVO do cliente da sessão (permissão "Ver equipamentos"), nos dois
 * formatos (lib/arquivos/foto-equipamento). `?f=<id>` = a foto "arquivo:" com esse id; senão `?i=` = a posição.
 * Equipamento de outro cliente ou de outra empresa: 404 (o mesmo de "não existe").
 */
export async function GET(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  // Loja de Módulos: portal desligado pela empresa = 403 com o módulo
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId, "equipamentos");
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.verEquipamentos) return NextResponse.json({ erro: "Sem permissão para ver os equipamentos. Fale com a empresa." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  const { id } = await params;
  const eq = await prisma.equipamento.findFirst({
    // Acessos por local (#607): o equipamento de outro local é 404 para o Usuário de local
    where: { id, empresaId, ativo: true, unidade: { clienteId, ativo: true, ...dentroDoLocal(sessao.user) } }, select: { fotos: true },
  });
  if (!eq) return NextResponse.json({ erro: "Sem foto" }, { status: 404 });
  const q = req.nextUrl.searchParams;
  return respostaFotoEquipamento(empresaId, escolherFoto(eq.fotos, { f: q.get("f"), i: q.get("i") }));
}
