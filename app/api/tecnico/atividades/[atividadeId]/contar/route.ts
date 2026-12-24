import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { carregarExecucao } from "@/lib/execucao/dados";
import { temModulo } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso, type RespostaIA } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { ORIGEM_CONTAR, contarComIA, osDoPmoc, outrosQueResponderam, podeContar } from "@/lib/ia/contar-server";
import { contextoContar } from "@/lib/tecnico/contar";
import type { Permissoes } from "@/lib/permissoes";

export const maxDuration = 60;
const SEM_CACHE = { "Cache-Control": "private, no-store" };
const corpoSchema = z.object({
  fala: z.string().trim().min(3, "Fale ou escreva o que foi feito.").max(4000, "Relato longo demais: até 4.000 caracteres."),
  /** O equipamento aberto (o botão de dentro dele); ausente = o fim da OS */
  equipamentoId: z.string().min(1).max(64).nullable().optional(),
}).strict();

type Params = { params: Promise<{ atividadeId: string }> };

/**
 * Frivo IA, "Contar o que foi feito": a fala do técnico vira uma PROPOSTA (itens com o trecho da fala, medições,
 * peças, observação e as perguntas do que faltou). Nada é gravado aqui: o técnico confere e confirma no app, e o que
 * ele confirma vai pela fila de sempre (as mesmas gravações do toque).
 * Guardas: as da fila do app (OS › Editar ou Concluir, módulo App do técnico, empresa da sessão, só as atividades do
 * técnico no modo técnico, atividade aberta), o módulo Frivo IA ligado e o limite de pedidos à IA por hora. Os dados
 * da consulta saem só desta atividade e desta empresa. Cada pedido fica no registro de uso da IA (origem app_contar),
 * com o modelo ou só com a regra.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  if (!podeContar(guard.session.user.permissoes, guard.session.user.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(empresaId, MODULO_IA))) return NextResponse.json({ erro: "O módulo Frivo IA está desligado nesta empresa." }, { status: 403 });

  const { atividadeId } = await params;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const ctx = await carregarContexto(atorDaSessao(guard.session), atividadeId, corpo.data.equipamentoId ? { equipamentoId: corpo.data.equipamentoId } : {});
  if (!ctx.ok) return ctx.resposta;
  if ((await perguntasNaUltimaHora(ctx.usuarioId)) >= LIMITE_POR_HORA) {
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.` }, { status: 429, headers: SEM_CACHE });
  }

  const osId = ctx.atividade.ordemServico.id;
  const [execucao, pmoc, outros] = await Promise.all([
    carregarExecucao(ctx.empresaId, osId, atividadeId),
    osDoPmoc(ctx.empresaId, osId),
    outrosQueResponderam(ctx.empresaId, atividadeId, ctx.usuarioId),
  ]);
  if (!execucao) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  // todos os equipamentos da atividade (a fala pode citar outro: "a da sala 3 ficou parada"), o mesmo contexto do aparelho
  const eqs = execucao.equipamentos;
  const contexto = contextoContar(eqs, corpo.data.equipamentoId ?? null, pmoc, outros);

  const uso = { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, permissoes: {} as Permissoes };
  const inicio = Date.now();
  // No limite do mês (ou do teste), a regra segue lendo a fala; só o modelo para
  const comModelo = !!process.env.ANTHROPIC_API_KEY && !(await conferirLimiteIa(ctx.empresaId));
  const { resultado, uso: gasto, erro } = await contarComIA(corpo.data.fala, contexto, { comModelo });
  // o registro: o que o modelo gastou, ou só a regra (custo zero), com a origem do pedido
  const ferramentas = ["contar:regra", ...(gasto ? ["contar:modelo"] : [])];
  const registro: RespostaIA = gasto
    ? { ...gasto, ferramentas }
    : { resposta: "", ferramentas, uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "regra", custoUsd: 0 };
  await registrarUso({ ctx: uso, pergunta: `[app] contar o que foi feito (${corpo.data.fala.length} caracteres)`, resultado: registro, erro: erro ?? undefined, duracaoMs: Date.now() - inicio, origem: ORIGEM_CONTAR });
  return NextResponse.json({ resultado }, { headers: SEM_CACHE });
}
