import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { dadosDaConclusao, gerarResumoConclusao } from "@/lib/ia/resumo-conclusao";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import type { Permissoes } from "@/lib/permissoes";

export const maxDuration = 60;
const SEM_CACHE = { "Cache-Control": "private, no-store" };

type Params = { params: Promise<{ atividadeId: string }> };

/**
 * G1 (teste de campo de 19/12): o RESUMO DA CONCLUSÃO pela IA, pedido pelo Concluir atividade do app quando há sinal
 * e tudo o que o aparelho gravou já subiu. Nada é gravado aqui: o texto volta para o técnico revisar, editar ou ditar
 * (a conclusão continua pela fila). Mesmas guardas da fila do app (OS › Editar ou Concluir, módulo App do técnico,
 * empresa da sessão, só as atividades do técnico no modo técnico, atividade aberta) e o mesmo limite de pedidos à IA
 * por hora do assistente; o uso fica no registro da IA da empresa. Sem a IA ou com erro: { erro, fallback: true } e o
 * app fica com o texto de base que ele mesmo monta.
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { atividadeId } = await params;
  const ctx = await carregarContexto(atorDaSessao(guard.session), atividadeId);
  if (!ctx.ok) return ctx.resposta;

  // Fase 4: com o módulo Frivo IA desligado, nada vai ao modelo (o app fica com o texto de base)
  const { [MODULO_IA]: comIa } = await mapaDeModulos(ctx.empresaId, [MODULO_IA]);
  if (!comIa) return NextResponse.json({ erro: "A Frivo IA está desligada nesta empresa.", fallback: true }, { status: 403, headers: SEM_CACHE });
  const dados = await dadosDaConclusao(atividadeId, ctx.empresaId);
  if (dados === null) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  if (!dados) return NextResponse.json({ texto: null }, { headers: SEM_CACHE });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Frivo IA indisponível. Fale com o suporte do Frivo.", fallback: true }, { status: 503, headers: SEM_CACHE });
  if ((await perguntasNaUltimaHora(ctx.usuarioId)) >= LIMITE_POR_HORA) {
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.`, fallback: true }, { status: 429, headers: SEM_CACHE });
  }
  const limite = await conferirLimiteIa(ctx.empresaId, { automatica: true });
  if (limite) return NextResponse.json({ erro: limite, fallback: true }, { status: 429, headers: SEM_CACHE });

  const uso = { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, permissoes: {} as Permissoes };
  const pergunta = "[app] resumo da conclusão IA";
  const inicio = Date.now();
  try {
    const r = await gerarResumoConclusao({ dados });
    await registrarUso({ ctx: uso, pergunta, resultado: r, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ texto: r.resposta || null }, { headers: SEM_CACHE });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    if (!(e instanceof ErroIA)) console.error("[resumo-conclusao-ia] erro inesperado:", e);
    await registrarUso({ ctx: uso, pergunta, erro: erro.message, gasto: erro.gasto, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ erro: erro.message, fallback: true }, { status: erro.status, headers: SEM_CACHE });
  }
}
