/**
 * ENVIO DO RELATÓRIO AO CLIENTE (R2) — o que as rotas têm em comum: a permissão por perfil (Ordens de serviço ›
 * Visualizar para ler, › Enviar relatório ao cliente para enviar, reenviar, cancelar e renovar o link), o "Ver só os
 * próprios" (OS fora do escopo = a mesma 404) e a resposta dos erros de regra.
 */
import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroEnvio } from "@/lib/relatorio-envio/server";

export async function guardaDoEnvio(osId: string, acao: "visualizar" | "enviarRelatorio"): Promise<{ ator: { empresaId: string; usuarioId: string }; resposta?: undefined } | { ator?: undefined; resposta: NextResponse }> {
  const guard = await exigirPermissao("ordens", acao);
  if (guard.erro) return { resposta: guard.resposta };
  const foraDoEscopo = await escopoBarra("ordem", osId); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return { resposta: foraDoEscopo };
  return { ator: { empresaId: guard.session.user!.empresaId, usuarioId: guard.session.user!.id! } };
}

/** Erro de regra vira a resposta com a mensagem; o resto sobe */
export async function responderEnvio<T>(fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  try { return NextResponse.json(await fazer(), { status, headers: { "Cache-Control": "private, no-store" } }); }
  catch (e) {
    if (e instanceof ErroEnvio) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
