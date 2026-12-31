import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { listarModelos, salvarModelo } from "@/lib/relatorio-os/modelos-empresa-server";

/**
 * Os modelos de relatório da empresa (Configurações › Impressão da OS). GET: quem vê Configurações ou Clientes (o campo
 * "Modelo de relatório" da ficha). POST: Configurações › gerenciar.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["configuracoes", "visualizar"], ["clientes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ modelos: await listarModelos(guard.session.user!.empresaId) });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const r = await salvarModelo(guard.session.user!.empresaId, null, await req.json().catch(() => null));
  return "erro" in r ? NextResponse.json({ erro: r.erro, campo: r.campo }, { status: r.status }) : NextResponse.json(r, { status: 201 });
}
