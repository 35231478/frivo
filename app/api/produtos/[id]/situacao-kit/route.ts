import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { situacaoDoKit } from "@/lib/produtos/kit-server";

/** O saldo dos itens do kit e quantos kits dá para montar. Só leitura, para quem vê o Estoque. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("estoque", "visualizar");
  if (erro) return resposta;
  const s = await situacaoDoKit(session.user.empresaId, (await params).id);
  if (!s) return NextResponse.json({ erro: "Kit não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(s, { headers: { "Cache-Control": "private, no-store" } });
}
