import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { MODULO_IA, type ContextoIA } from "@/lib/ia/ferramentas";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { ORIGEM_CAMPO, perguntarNoCampo } from "@/lib/ia/campo-server";
import { VALE_POR_MS } from "@/lib/ia/campo";
import { MSG_FALHA } from "@/lib/ia/falhas";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";

export const maxDuration = 60;
const SEM_CACHE = { "Cache-Control": "private, no-store" };

const corpoSchema = z.object({
  pergunta: z.string().trim().min(2, "Fale ou escreva a pergunta.").max(300, "Pergunta longa demais: até 300 caracteres."),
  /** A OS aberta no app */ atividadeId: z.string().min(1).max(64).nullable().optional(),
  /** Quando foi feita (a guardada sem sinal): "amanhã" é o de quem perguntou */ em: z.string().datetime().optional(),
  historico: z.array(z.object({ papel: z.enum(["usuario", "assistente"]), texto: z.string().max(600) })).max(4).optional(),
}).strict();

const erro = (texto: string, status: number) => NextResponse.json({ erro: texto }, { status, headers: SEM_CACHE });

/**
 * Frivo IA no app do técnico: a pergunta por voz ou digitada, com resposta curta. Só consulta, e só o que o app já
 * mostra a ele (lib/ia/campo-server). Guardas: as do app (Ordens › Visualizar, módulo App do técnico, colaborador
 * ligado ao login), o módulo Frivo IA, o limite do teste, o de gasto do mês e o de perguntas por hora. Cada pergunta fica em ia_uso com a
 * origem app_pergunta. O que as listas do celular respondem nem chega aqui (lib/ia/campo).
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user, empresaId = u.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  if (!(await temModulo(empresaId, MODULO_IA))) return erro(MSG_MODULO_DESLIGADO(MODULO_IA), 403);

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return erro(corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", 400);
  const { pergunta, historico } = corpo.data, atividadeId = corpo.data.atividadeId ?? null;

  const tecnico = await tecnicoDaSessao(guard.session);
  if (!tecnico) return erro(MSG_SEM_TECNICO, 403);
  const escopo = filtroEscopo(escopoDaSessao(guard.session));
  if (atividadeId && !(await prisma.atividadeOs.findFirst({ where: { AND: [{ id: atividadeId, empresaId }, escopo] }, select: { id: true } }))) return erro(MSG_FORA_DO_ESCOPO, 403);

  if (!process.env.ANTHROPIC_API_KEY) return erro(MSG_FALHA.sem_chave, 503);
  // Os pedidos do teste grátis e o limite de gasto do mês, na mesma porta das outras perguntas
  const limite = await conferirLimiteIa(empresaId);
  if (limite) return erro(limite, 429);
  if ((await perguntasNaUltimaHora(u.id)) >= LIMITE_POR_HORA) return erro(`Limite de ${LIMITE_POR_HORA} perguntas por hora atingido. Tente mais tarde.`, 429);

  const permissoes = (u.permissoes ?? {}) as Permissoes;
  // A hora de quem perguntou vale para a guardada sem sinal; do futuro ou velha demais, vale a de agora
  const feita = corpo.data.em ? Date.parse(corpo.data.em) : NaN, ms = Date.now();
  const agora = new Date(feita <= ms && ms - feita <= VALE_POR_MS ? feita : ms);
  const ctx: ContextoIA = { empresaId, usuarioId: u.id, permissoes, role: u.role };
  const inicio = Date.now();
  try {
    const equipamentos = pode(permissoes, "equipamentos", "visualizar", u.role) && (await temModulo(empresaId, "equipamentos"));
    const { resultado, campo } = await perguntarNoCampo({ pergunta, historico, ctx, quem: { empresaId, usuarioId: u.id, tecnicoId: tecnico.id, escopo, equipamentos, agora, atividadeId } });
    await registrarUso({ ctx, pergunta: `[app] ${pergunta}`, resultado, duracaoMs: Date.now() - inicio, origem: ORIGEM_CAMPO });
    return NextResponse.json(campo, { headers: SEM_CACHE });
  } catch (e) {
    const falha = e instanceof ErroIA ? e : new ErroIA(MSG_FALHA.fora_do_ar, 502);
    if (!(e instanceof ErroIA)) console.error("[frivo-ia] app: erro inesperado:", e);
    await registrarUso({ ctx, pergunta: `[app] ${pergunta}`, erro: falha.message, gasto: falha.gasto, duracaoMs: Date.now() - inicio, origem: ORIGEM_CAMPO });
    return erro(falha.message, falha.status);
  }
}
