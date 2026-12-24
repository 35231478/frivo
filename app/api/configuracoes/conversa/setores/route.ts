import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { setoresSchema } from "@/lib/chat/setores";
import { configuracaoDosSetores, salvarSetores } from "@/lib/chat/setores-servidor";

/**
 * CHAT-2 (PR B) — os SETORES da conversa (Equipes › App do colaborador › Conversas): nome, imagem, ativo, ordem e quem
 * atende. Só quem gerencia Configurações. GET: o que a tela mostra (com as pessoas que podem atender). PUT: { setores }.
 * Setor nunca se apaga: inativo, a conversa fica só para leitura.
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configuracaoDosSetores(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const v = setoresSchema.safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ erro: v.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const erro = await salvarSetores(guard.session.user!.empresaId, v.data);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  return NextResponse.json(await configuracaoDosSetores(guard.session.user!.empresaId));
}
