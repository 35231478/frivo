import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { detalheNota } from "@/lib/nfse/central-server";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { excluirNotaComFalha } from "@/lib/nfse/excluir-nota-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/fiscal/notas/{id} — o detalhe da nota para a gaveta da tela "Notas fiscais"
 * (dados fiscais, itens, discriminação e histórico). Financeiro › Fiscal; empresa da sessão
 * (id de outra empresa = 404). Abrir tira o resultado da nota do sino.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  // Somente leitura (o Contador) abre a nota sem tirar o aviso do sino de quem cuida do fiscal
  const nota = await detalheNota(user.empresaId, id, new Date(), { marcarVistos: !emSomenteLeitura(user) });
  if (!nota) return NextResponse.json({ erro: "Nota não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(nota);
}

/**
 * DELETE /api/fiscal/notas/{id} — "Excluir nota com falha" (lib/nfse/excluir-nota-server): só a rejeitada ou
 * interrompida (409 nas outras). Financeiro › Fiscal, a mesma permissão de emitir; empresa da sessão (outra = 404).
 * O perfil somente leitura (Contador) nem chega aqui: o middleware recusa o DELETE.
 */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  const r = await excluirNotaComFalha(user.empresaId, id, user.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
