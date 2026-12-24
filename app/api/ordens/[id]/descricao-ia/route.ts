import { NextRequest, NextResponse } from "next/server";
import { guardaDoAceite } from "@/lib/os/aceite-rotas";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import type { Permissoes } from "@/lib/permissoes";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { reescreverDescricao } from "@/lib/ia/resumo-os";

export const maxDuration = 60;
const DESCRICAO_MAX = 10_000;

/**
 * "REESCREVER TEXTO" da Descrição (OS igual ao Field, parte 7), em Editar a OS. Só devolve o TEXTO: quem decide usar
 * é a tela. Pede OS › Editar; empresa e escopo como o resto da OS; o mesmo limite por hora do assistente.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "editar");
  if (!ator) return resposta;
  const pedido = await req.json().catch(() => null);
  const texto = typeof pedido?.texto === "string" ? pedido.texto.trim() : "";
  if (!texto) return NextResponse.json({ erro: "Escreva a descrição antes de pedir para reescrever." }, { status: 400 });
  if (texto.length > DESCRICAO_MAX) return NextResponse.json({ erro: "A descrição é longa demais para reescrever." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "IA não configurada. Fale com o administrador." }, { status: 503 });
  if ((await perguntasNaUltimaHora(ator.usuarioId)) >= LIMITE_POR_HORA)
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.` }, { status: 429 });
  const limite = await conferirLimiteIa(ator.empresaId);
  if (limite) return NextResponse.json({ erro: limite }, { status: 429 });

  const ctx = { empresaId: ator.empresaId, usuarioId: ator.usuarioId, permissoes: {} as Permissoes };
  const pergunta = "[os] reescrever a descrição";
  const inicio = Date.now();
  try {
    const r = await reescreverDescricao({ texto });
    await registrarUso({ ctx, pergunta, resultado: r, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ texto: r.resposta.slice(0, DESCRICAO_MAX) });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    if (!(e instanceof ErroIA)) console.error("[os-descricao-ia] erro inesperado:", e);
    await registrarUso({ ctx, pergunta, erro: erro.message, gasto: erro.gasto, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
}
