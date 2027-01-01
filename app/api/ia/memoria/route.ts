import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { iaLigada, MODULO_IA } from "@/lib/ia/ferramentas";
import { TIPOS_MEMORIA } from "@/lib/ia/memoria";
import { responderPergunta } from "@/lib/ia/memoria-uso";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";

/**
 * Memória da empresa: a resposta à pergunta do cartão já confirmado.
 *   POST { tipo, gatilho, valor }   valor = Sim (o que passa a valer); null = Não
 * Empresa, pessoa e permissão vêm da sessão. O que a tela manda não vira regra por si: o servidor refaz a pergunta com as
 * correções da própria pessoa e só aceita o valor que saiu delas (lib/ia/memoria-uso).
 */
const corpo = z.object({ tipo: z.enum(TIPOS_MEMORIA), gatilho: z.string().min(1).max(200), valor: z.string().min(1).max(100).nullable() }).strict();

export async function POST(req: NextRequest) {
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: "Resposta inválida. Atualize a página." }, { status: 400 });
  const r = await responderPergunta(ctx, d.data);
  return r.ok ? NextResponse.json({ id: r.id }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
