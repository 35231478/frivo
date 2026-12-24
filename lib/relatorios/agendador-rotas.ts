/**
 * Agendador de relatórios — o que as rotas têm em comum: a sessão da empresa, pelo menos um relatório agendável que a
 * pessoa vê (a mesma permissão da tela de cada relatório) e o erro de regra que vira resposta com a mensagem.
 * O perfil somente leitura (o Contador) vê a lista e não grava (o middleware também recusa).
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { Permissoes } from "@/lib/permissoes";
import { DestinatariosDeFora, ErroAgendador, agendaveisDe, moduloLigadoDe, type AtorAgendador } from "@/lib/relatorios/agendador-server";

export const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function guardaDoAgendador(gravar: boolean):
  Promise<{ ator: AtorAgendador; ligado: (m: string) => boolean; resposta?: undefined } | { ator?: undefined; ligado?: undefined; resposta: Response }> {
  const session = await auth();
  const u = session?.user;
  if (!u?.empresaId) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401, headers: SEM_CACHE }) };
  const ator: AtorAgendador = { id: u.id, nome: u.name ?? "", empresaId: u.empresaId, permissoes: u.permissoes as Permissoes, role: u.role };
  const ligado = await moduloLigadoDe(u.empresaId);
  if (!agendaveisDe(ator, ligado).length) return { resposta: NextResponse.json({ erro: "Sem acesso aos relatórios." }, { status: 403, headers: SEM_CACHE }) };
  if (gravar && u.somenteLeitura) return { resposta: NextResponse.json({ erro: "Acesso somente leitura." }, { status: 403, headers: SEM_CACHE }) };
  return { ator, ligado };
}

export async function responderAgendador(fazer: () => Promise<Response>): Promise<Response> {
  try { return await fazer(); }
  catch (e) {
    if (e instanceof DestinatariosDeFora) return NextResponse.json({ erro: e.message, deFora: e.emails }, { status: 409, headers: SEM_CACHE });
    if (e instanceof ErroAgendador) return NextResponse.json({ erro: e.message, campos: e.campos }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}
