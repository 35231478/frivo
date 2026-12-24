import { modulosDesligados } from "@/lib/modulos/servidor";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import type { Permissoes } from "@/lib/permissoes";
import {
  ErroIA, LIMITE_POR_HORA, MODELO_REGRA, perguntasNaUltimaHora, registrarUso, responderPergunta,
} from "@/lib/ia/assistente";
import { bloqueioDoMes } from "@/lib/ia/limite-mes";
import { ferramentasDisponiveis, iaLigada, MODULO_IA, type ContextoIA } from "@/lib/ia/ferramentas";
import { avisoIaNoTeste, conferirIaNoTeste } from "@/lib/assinatura/plano-da-empresa";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MSG_FALHA } from "@/lib/ia/falhas";

/**
 * Chat do Frivo IA. Empresa, usuário e permissões vêm SÓ da sessão do servidor; o corpo
 * traz apenas a pergunta e o histórico de texto. As ferramentas (somente leitura) são
 * filtradas pela permissão do perfil e consultam apenas a empresa do usuário.
 */

// Várias consultas encadeadas: mesmo limite das rotas de OCR (o assistente para antes, aos ~45s)
export const maxDuration = 60;

const corpoSchema = z.object({
  pergunta: z.string().trim().min(1, "Digite uma pergunta").max(2000, "Pergunta muito longa (máx. 2000 caracteres)"),
  historico: z.array(z.object({ papel: z.enum(["usuario", "assistente"]), texto: z.string().max(20000) })).max(20).optional(),
}).strict();

async function contexto(): Promise<ContextoIA | NextResponse> {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // O assistente é do painel (consulta a empresa toda): no app do técnico, como a busca do topo, não responde
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user;
  const ctx: ContextoIA = { empresaId: u.empresaId, usuarioId: u.id, permissoes: (u.permissoes ?? {}) as Permissoes, role: u.role, desligados: await modulosDesligados(u.empresaId) };
  return ctx;
}

/** Estado do assistente para a tela: disponível? quais assuntos este perfil pode perguntar? */
export async function GET() {
  const ctx = await contexto();
  if (ctx instanceof NextResponse) return ctx;
  // Módulo Frivo IA desligado: indisponível e sem assunto nenhum (a lista não vaza para quem não contratou)
  const ligada = iaLigada(ctx);
  return NextResponse.json({
    disponivel: ligada && !!process.env.ANTHROPIC_API_KEY,
    ferramentas: ligada ? ferramentasDisponiveis(ctx).map((f) => f.nome) : [],
  });
}

export async function POST(req: NextRequest) {
  const ctx = await contexto();
  if (ctx instanceof NextResponse) return ctx;
  // O módulo é conferido antes de tudo: desligado, nenhuma pergunta chega à IA nem gasta nada
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }
  const { pergunta, historico } = parsed.data;

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ erro: MSG_FALHA.sem_chave, falha: "sem_chave" }, { status: 503 });
  }
  // Teste grátis da assinatura do Frivo: o limite de uso da IA do plano (configurável no painel do dono)
  const limiteDoTeste = await conferirIaNoTeste(ctx.empresaId);
  if (limiteDoTeste) return NextResponse.json({ erro: limiteDoTeste }, { status: 429 });
  const doMes = await bloqueioDoMes(ctx.empresaId);
  if (doMes) return NextResponse.json({ erro: doMes, falha: "limite" }, { status: 429 });
  if ((await perguntasNaUltimaHora(ctx.usuarioId)) >= LIMITE_POR_HORA) {
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} perguntas por hora atingido. Tente de novo mais tarde; as telas seguem normais.`, falha: "limite" }, { status: 429 });
  }

  const inicio = Date.now();
  try {
    const resultado = await responderPergunta({ pergunta, historico, ctx });
    // sem inventar (Fase 7): o número que a resposta cita e as ferramentas não trouxeram fica no log do servidor
    if (resultado.semFonte?.length) console.warn("[frivo-ia] frase com número sem registro, retirada:", resultado.semFonte.join(", "));
    else if (resultado.corrigidos?.length) console.warn("[frivo-ia] número sem registro, corrigido:", resultado.corrigidos.join(", "));
    // A pergunta de volta da regra (período de duas leituras) não chegou à IA: não conta no limite nem no custo
    if (resultado.modelo !== MODELO_REGRA) await registrarUso({ ctx, pergunta, resultado, duracaoMs: Date.now() - inicio });
    if (resultado.acoesRecusadas?.length) console.warn("[frivo-ia] preparar sem pedido da pessoa, recusado:", resultado.acoesRecusadas.join(", "));
    // No teste grátis, a partir de 80% dos pedidos: o aviso vai junto da resposta (contado já com este pedido)
    const avisoTeste = await avisoIaNoTeste(ctx.empresaId);
    return NextResponse.json({
      resposta: resultado.resposta, ferramentas: resultado.ferramentas, listas: resultado.listas ?? [], propostas: resultado.propostas ?? [],
      avisos: resultado.avisos ?? [], ...(resultado.opcoes?.length && { opcoes: resultado.opcoes }), ...(resultado.falha && { falha: resultado.falha }), ...(avisoTeste && { avisoTeste }),
    });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA(MSG_FALHA.fora_do_ar, 502);
    if (!(e instanceof ErroIA)) console.error("[frivo-ia] erro inesperado:", e);
    await registrarUso({ ctx, pergunta, erro: erro.message, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
}
