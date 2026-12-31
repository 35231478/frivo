/** As portas da leitura da OS do que já foi feito: a permissão da Nova OS, o módulo Frivo IA e o limite de pedidos à IA */
import { NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso, type RespostaIA } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import type { ContextoIA } from "@/lib/ia/base";
import type { Permissoes } from "@/lib/permissoes";

export const SEM_CACHE = { "Cache-Control": "private, no-store" };
export const ORIGEM_JA_FEITA = "os_ja_feita";

export async function portaDaLeitura(): Promise<{ resposta: NextResponse } | { ctx: ContextoIA; comModelo: boolean; app: boolean }> {
  const guard = await exigirPermissao("ordens", "criar");
  if (guard.erro) return { resposta: guard.resposta };
  const ctx = await contextoDaSessao();
  if (!ctx) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  if (!(await temModulo(ctx.empresaId, MODULO_IA))) return { resposta: NextResponse.json({ erro: "O módulo Frivo IA está desligado nesta empresa." }, { status: 403 }) };
  // No app do técnico, as travas da Nova OS de lá (app/api/tecnico/ordens): quem fez é ele
  const app = emModoTecnico(guard.session.user);
  if (app) {
    const nao = (erro: string) => ({ resposta: NextResponse.json({ erro }, { status: 403 }) });
    const semApp = await exigirModuloNaApi(ctx.empresaId, "app-tecnico");
    if (semApp) return { resposta: semApp };
    const [tecnico, config] = await Promise.all([tecnicoDaSessao(guard.session), carregarConfigApp(ctx.empresaId)]);
    if (!tecnico) return nao(MSG_SEM_TECNICO);
    if (!config.exibirDadosCliente) return nao("Nova OS indisponível no app. Fale com o escritório.");
    ctx.tecnicoId = tecnico.id;
  }
  // No limite da hora ou do mês, a regra segue lendo a fala; só o modelo para
  const comModelo = !!process.env.ANTHROPIC_API_KEY && (await perguntasNaUltimaHora(ctx.usuarioId)) < LIMITE_POR_HORA && !(await conferirLimiteIa(ctx.empresaId));
  return { ctx, comModelo, app };
}

/** O registro de uso: o que o modelo gastou, ou só a regra (custo zero). A fala não é guardada */
export async function anotarUso(ctx: ContextoIA, oQue: string, fala: string, inicio: number, uso: RespostaIA | null, erro: string | null) {
  const ferramentas = [`${oQue}:${uso ? "modelo" : "regra"}`];
  const resultado: RespostaIA = uso ? { ...uso, ferramentas } : { resposta: "", ferramentas, uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "regra", custoUsd: 0 };
  await registrarUso({
    ctx: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, permissoes: {} as Permissoes },
    pergunta: `[OS do que já foi feito] ${oQue} (${fala.length} caracteres)`, resultado, erro: erro ?? undefined, duracaoMs: Date.now() - inicio, origem: ORIGEM_JA_FEITA,
  });
}
