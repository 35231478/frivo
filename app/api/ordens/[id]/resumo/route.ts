import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardaDoAceite } from "@/lib/os/aceite-rotas";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { atualizarResumosDesatualizados, resumosDesatualizados, type ResumoDesatualizado } from "@/lib/os/resumo-desatualizado-server";
import type { Permissoes } from "@/lib/permissoes";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { dadosDoResumo, gerarResumoOs } from "@/lib/ia/resumo-os";
import { RESUMO_MAX, marcaDoResumo, resumoPrecisaRefazer } from "@/lib/os/ficha/dados-novos-field";

export const maxDuration = 60;
const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * RESUMO DA OS (OS igual ao Field, parte 7).
 *  - POST {} (OS › Visualizar): ao abrir a OS. Devolve o resumo gravado; se não há ou a OS mudou desde o último (e
 *    ninguém escreveu à mão), a IA faz um novo e grava. Sem a IA, devolve o que houver e o motivo.
 *  - POST { acao: "refazer" } (OS › Editar): gera de novo, mesmo o escrito à mão (a tela pergunta antes).
 *  - POST { acao: "atualizar" }: o resumo da conclusão dizia "não atendido" e o registro chegou depois
 *    (lib/os/resumo-desatualizado). Sem esse toque, abrir a OS não troca o resumo.
 *  - PUT { texto } (OS › Editar): o lápis. O texto à mão não é trocado sozinho; fica no histórico.
 * Empresa da sessão, "Ver só os próprios" e o técnico só nas OS dele, como o aceite. O limite de pedidos à IA por
 * hora é o mesmo do assistente.
 */
const SELECT_RESUMO = { resumo: true, resumoEm: true, resumoEditado: true, resumoBase: true, resumoPor: { select: { nome: true } } } as const;

type Gravado = { resumo: string | null; resumoEm: Date | null; resumoEditado: boolean; resumoPor: { nome: string } | null };
const corpo = (os: Gravado, extra: { motivo?: string | null; desatualizados?: ResumoDesatualizado[]; atividades?: { id: string; resumo: string }[] } = {}) => ({
  resumo: os.resumo, em: os.resumoEm, editado: os.resumoEditado, por: os.resumoPor?.nome ?? null, motivo: extra.motivo ?? null, desatualizados: extra.desatualizados ?? [], atividades: extra.atividades ?? [],
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const pedido = await req.json().catch(() => ({}));
  const refazer = pedido?.acao === "refazer", atualizar = pedido?.acao === "atualizar";
  const { ator, resposta } = await guardaDoAceite(id, refazer || atualizar ? "editar" : "visualizar");
  if (!ator) return resposta;
  // Antes de ler: o toque muda o resumo da OS também
  const atividades = !atualizar ? [] : await atualizarResumosDesatualizados(id, ator.empresaId, ator.usuarioId);
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId: ator.empresaId }, select: SELECT_RESUMO });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  if (!atualizar && !refazer) {
    const desatualizados = await resumosDesatualizados(id, ator.empresaId);
    if (desatualizados.length) return NextResponse.json(corpo(os, { desatualizados }), { headers: SEM_CACHE });
  }

  const dados = await dadosDoResumo(id, ator.empresaId);
  if (dados === null) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  if (!dados) return NextResponse.json(corpo(os, { atividades, motivo: "Ainda não há o que resumir." }), { headers: SEM_CACHE });
  const marca = marcaDoResumo(dados);
  if (!refazer && !resumoPrecisaRefazer(os, marca)) return NextResponse.json(corpo(os, { atividades }), { headers: SEM_CACHE });

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json(corpo(os, { atividades, motivo: "Frivo IA indisponível. Fale com o suporte do Frivo." }), { status: refazer ? 503 : 200, headers: SEM_CACHE });
  if ((await perguntasNaUltimaHora(ator.usuarioId)) >= LIMITE_POR_HORA) {
    const motivo = `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.`;
    return NextResponse.json(refazer ? { erro: motivo } : corpo(os, { atividades, motivo }), { status: refazer ? 429 : 200, headers: SEM_CACHE });
  }
  const limite = await conferirLimiteIa(ator.empresaId, { automatica: !refazer });
  if (limite) return NextResponse.json(refazer ? { erro: limite } : corpo(os, { motivo: limite }), { status: refazer ? 429 : 200, headers: SEM_CACHE });

  const ctx = { empresaId: ator.empresaId, usuarioId: ator.usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[os] resumo IA — ${refazer ? "refazer" : "ao abrir"}`;
  const inicio = Date.now();
  try {
    const r = await gerarResumoOs({ dados });
    await registrarUso({ ctx, pergunta, resultado: r, duracaoMs: Date.now() - inicio });
    const gravado = await prisma.ordemServico.update({
      where: { id },
      data: { resumo: r.resposta, resumoEm: new Date(), resumoBase: marca, resumoEditado: false, resumoPorId: refazer ? ator.usuarioId : null },
      select: SELECT_RESUMO,
    });
    if (refazer) await prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId: ator.usuarioId, acao: "Resumo da OS refeito", detalhes: "Pela IA" } });
    return NextResponse.json(corpo(gravado, { atividades }), { headers: SEM_CACHE });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    if (!(e instanceof ErroIA)) console.error("[os-resumo-ia] erro inesperado:", e);
    await registrarUso({ ctx, pergunta, erro: erro.message, gasto: erro.gasto, duracaoMs: Date.now() - inicio });
    // Ao abrir, a tela continua com o que houver (o resumo de antes ou a descrição); no Refazer, o erro aparece
    return refazer ? NextResponse.json({ erro: erro.message }, { status: erro.status }) : NextResponse.json(corpo(os, { atividades, motivo: erro.message }), { headers: SEM_CACHE });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "editar");
  if (!ator) return resposta;
  const pedido = await req.json().catch(() => null);
  const texto = typeof pedido?.texto === "string" ? pedido.texto.trim() : null;
  if (texto === null) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (texto.length > RESUMO_MAX) return NextResponse.json({ erro: `O resumo tem no máximo ${RESUMO_MAX} caracteres.` }, { status: 400 });
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId: ator.empresaId }, select: { id: true } });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  // Apagar o texto devolve o resumo à IA (refaz ao abrir); escrever trava a troca automática
  const gravado = await prisma.ordemServico.update({
    where: { id },
    data: texto ? { resumo: texto, resumoEm: new Date(), resumoEditado: true, resumoPorId: ator.usuarioId }
      : { resumo: null, resumoEm: null, resumoEditado: false, resumoBase: null, resumoPorId: null },
    select: SELECT_RESUMO,
  });
  await prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId: ator.usuarioId, acao: "Resumo da OS editado", detalhes: texto ? "Escrito à mão" : "Apagado: a IA refaz ao abrir" } });
  return NextResponse.json(corpo(gravado), { headers: SEM_CACHE });
}
