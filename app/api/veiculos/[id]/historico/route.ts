import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { deLocalBR } from "@/lib/fuso";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { quemEstavaComOVeiculo, usoDoPeriodo } from "@/lib/veiculos/uso-server";
import { alteracoesDoVeiculo } from "@/lib/veiculos/trilha-server";

const NAO_ACHEI = { erro: "Registro não encontrado. Atualize a página." };

/**
 * GET: o uso do veículo por dia (`?dias=60`) e as alterações do cadastro. Com `?em=AAAA-MM-DDTHH:mm` (hora de Brasília),
 * só quem estava com o veículo naquele momento. De outra empresa = 404.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirPermissao("veiculos", "visualizar");
  if (g.erro) return g.resposta;
  const bloqueio = bloqueioPainelTecnico(g.session);
  if (bloqueio) return bloqueio;
  const u = g.session.user!, { id } = await params, sp = req.nextUrl.searchParams;
  const em = sp.get("em");
  if (em !== null) {
    const quando = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(em) ? deLocalBR(em) : null;
    if (!quando || Number.isNaN(quando.getTime())) return NextResponse.json({ erro: "Informe a data e a hora." }, { status: 400 });
    const r = await quemEstavaComOVeiculo(u.empresaId, id, quando, u);
    return r ? NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } }) : NextResponse.json(NAO_ACHEI, { status: 404 });
  }
  const v = await prisma.veiculo.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, placa: true } });
  if (!v) return NextResponse.json(NAO_ACHEI, { status: 404 });
  const dias = Math.min(730, Math.max(1, Number.parseInt(sp.get("dias") ?? "", 10) || 60));
  const [uso, alteracoes] = await Promise.all([usoDoPeriodo(u.empresaId, id, dias, u), alteracoesDoVeiculo(u.empresaId, v)]);
  return NextResponse.json({ dias, uso, alteracoes }, { headers: { "Cache-Control": "private, no-store" } });
}
