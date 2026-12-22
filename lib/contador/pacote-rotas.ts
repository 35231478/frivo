/**
 * Acesso e contador, PR 5 — o que as rotas do pacote do contador têm em comum: a permissão (a mesma da tela,
 * Configurações › Gerenciar, e ver tudo o que o contador vê: quem não vê o financeiro e o fiscal não manda o
 * financeiro e o fiscal para fora) e o erro de regra que vira resposta com a mensagem.
 */
import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { PRESETS, permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { ErroPacote, type AtorPacote } from "@/lib/contador/pacote-server";
import { MSG_SEM_PERMISSAO, MSG_SEM_PERMISSAO_FECHAMENTO } from "@/lib/contador/pacote";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function guardaDoPacote(): Promise<{ ator: AtorPacote; resposta?: undefined } | { ator?: undefined; resposta: Response }> {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return { resposta: guard.resposta };
  const u = guard.session.user!;
  if (permissoesExcedentes(u.permissoes as Permissoes, PRESETS.CONTADOR, u.role).length) {
    return { resposta: NextResponse.json({ erro: MSG_SEM_PERMISSAO }, { status: 403, headers: SEM_CACHE }) };
  }
  return { ator: { id: u.id, nome: u.name ?? "", empresaId: u.empresaId, semFolha: semFolhaPara(u) } };
}

/**
 * O FECHAMENTO DO MÊS (ver o que falta e baixar o ZIP): quem vê tudo o que o contador vê, com ou sem Configurações. É
 * assim que o próprio contador (perfil somente leitura) baixa o mês dele, sem depender de alguém mandar o e-mail.
 */
export async function guardaDoFechamento(): Promise<{ ator: AtorPacote; resposta?: undefined } | { ator?: undefined; resposta: Response }> {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return { resposta: guard.resposta };
  const u = guard.session.user!;
  if (permissoesExcedentes(u.permissoes as Permissoes, PRESETS.CONTADOR, u.role).length) {
    return { resposta: NextResponse.json({ erro: MSG_SEM_PERMISSAO_FECHAMENTO }, { status: 403, headers: SEM_CACHE }) };
  }
  return { ator: { id: u.id, nome: u.name ?? "", empresaId: u.empresaId, semFolha: semFolhaPara(u) } };
}

export async function responderPacote(fazer: () => Promise<Response>): Promise<Response> {
  try { return await fazer(); }
  catch (e) {
    if (e instanceof ErroPacote) return NextResponse.json({ erro: e.message }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}
