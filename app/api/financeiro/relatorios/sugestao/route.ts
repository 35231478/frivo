import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { modulosDoCatalogo, podeAbrirRelatorio } from "@/lib/financeiro/relatorios";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { iaLigada, MODULO_IA, type ContextoIA } from "@/lib/ia/ferramentas";
import { MAX_DESCRICAO, sugerirRelatorio } from "@/lib/ia/sugestao-relatorio";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { mapaDeModulos, modulosDesligados } from "@/lib/modulos/servidor";
import type { Permissoes } from "@/lib/permissoes";
import { camposDaFonte } from "@/lib/relatorios/fontes";
import { modeloPorId, URL_MONTADO } from "@/lib/relatorios/modelos";
import { receitaParaUrl } from "@/lib/relatorios/montador";

export const maxDuration = 60;

const corpo = z.object({ modelo: z.string().max(60), descricao: z.string().trim().min(5, "Descreva o relatório em uma frase.").max(MAX_DESCRICAO) });

/**
 * POST /api/financeiro/relatorios/sugestao { modelo, descricao } → { href }: a edição do relatório com os campos que a IA
 * escolheu. Nada é gravado. A permissão é a do tipo de relatório; o módulo Frivo IA precisa estar ligado na empresa.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const p = corpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const modelo = modeloPorId(p.data.modelo);
  if (!modelo?.livre) return NextResponse.json({ erro: "Relatório não encontrado. Atualize a página." }, { status: 404 });
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  if (!podeAbrirRelatorio(modelo.id, u, (m) => modulos[m] !== false)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const ctx: ContextoIA = { empresaId: u.empresaId, usuarioId: u.id, permissoes: (u.permissoes ?? {}) as Permissoes, role: u.role, desligados: await modulosDesligados(u.empresaId) };
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "IA não configurada. Fale com o administrador." }, { status: 503 });
  if ((await perguntasNaUltimaHora(ctx.usuarioId)) >= LIMITE_POR_HORA) {
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.` }, { status: 429 });
  }
  const limite = await conferirLimiteIa(ctx.empresaId);
  if (limite) return NextResponse.json({ erro: limite }, { status: 429 });

  const pergunta = `[relatório personalizado] ${modelo.nome}`, inicio = Date.now();
  try {
    const { receita, resultado } = await sugerirRelatorio({ descricao: p.data.descricao, modelo, campos: camposDaFonte(modelo.fonte, usuarioVeCustoDeCompra(u)) });
    await registrarUso({ ctx, pergunta, resultado, duracaoMs: Date.now() - inicio });
    const q = new URLSearchParams({ modelo: modelo.id });
    for (const [k, v] of Object.entries(receitaParaUrl(receita, modelo.receita))) if (v !== null) q.set(k, v);
    q.set("editar", "1");
    return NextResponse.json({ href: `${URL_MONTADO}?${q.toString()}` });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    if (!(e instanceof ErroIA)) console.error("[relatorio-ia] erro inesperado:", e);
    await registrarUso({ ctx, pergunta, erro: erro.message, gasto: erro.gasto, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
}
