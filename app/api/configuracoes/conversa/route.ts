import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { identidadeSchema } from "@/lib/chat/identidade";
import { configuracaoDaConversa, salvarIdentidade } from "@/lib/chat/identidade-servidor";

/**
 * CHAT-1.3 — o nome e a imagem da conversa do técnico com o escritório (Equipes › App do colaborador › Conversas).
 * Só quem gerencia Configurações. GET: o que a tela mostra. PUT: { nome, imagem? } (imagem null = volta à logo).
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configuracaoDaConversa(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const v = identidadeSchema.safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ erro: v.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const erro = await salvarIdentidade(guard.session.user!.empresaId, v.data);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  return NextResponse.json(await configuracaoDaConversa(guard.session.user!.empresaId));
}
