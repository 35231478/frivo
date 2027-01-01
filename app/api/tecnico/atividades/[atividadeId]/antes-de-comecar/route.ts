import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { cartaoDaAtividade } from "@/lib/tecnico/dia";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { naoConcluidaParaRetrato } from "@/lib/pausas/servidor";
import { continuidadeParaRetrato } from "@/lib/os/continuidade-server";
import { antesDeComecarParaRetrato } from "@/lib/tecnico/antes-de-comecar-server";
import { aplicarCurtos, linhasLongas, marcaDasLinhas } from "@/lib/tecnico/antes-de-comecar";
import { ORIGEM_IA_APP, encurtarTextos } from "@/lib/ia/antes-de-comecar";
import { ErroIA, LIMITE_POR_HORA, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { soAsOsDaAgenda, type QuemVe } from "@/lib/escopo/proprios";
import { comMarcaDoCampo, type Permissoes } from "@/lib/permissoes";

export const maxDuration = 60;
const SEM_CACHE = { "Cache-Control": "private, no-store" };

type Params = { params: Promise<{ atividadeId: string }> };

/**
 * Frivo IA no app, PR2 do "Antes de começar": o app pede (com sinal, ao abrir o bloco) o texto curto das linhas cujo
 * texto livre não coube. Nada vem do aparelho: as linhas são montadas DE NOVO aqui, com as mesmas guardas do retrato
 * (OS › Visualizar, App do técnico, empresa da sessão, escopo do técnico) e com o módulo Frivo IA. Só o texto livre
 * longo vai ao modelo; o resto fica como as regras escreveram. Volta `{ base, linhas }`: `base` é a marca das linhas
 * de regra (o aparelho só troca o texto quando a marca é a do retrato dele). Sem linha longa: nada vai ao modelo e
 * nada é cobrado. Sem a IA, no limite por hora ou com erro: `{ erro, fallback: true }` e o app fica com o texto da regra.
 * O uso fica no registro da IA da empresa (ia_uso, origem "app").
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { atividadeId } = await params;
  const escopo = escopoDaSessao(guard.session);
  const cartao = await cartaoDaAtividade(empresaId, atividadeId, filtroEscopo(escopo));
  if (!cartao) {
    const existe = escopo.restrito && await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { id: true } });
    return existe
      ? NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 403 })
      : NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  }
  const { role } = guard.session.user, permissoes = comMarcaDoCampo(guard.session.user.permissoes as Permissoes);
  if (soAsOsDaAgenda(guard.session.user as QuemVe)) return NextResponse.json({ base: null, linhas: [] }, { headers: SEM_CACHE });
  const config = await carregarConfigApp(empresaId);
  const [continuidade, naoConcluida] = await Promise.all([
    continuidadeParaRetrato(empresaId, cartao.osId, atividadeId, { usuarioId: guard.session.user.id, tecnicoId: escopo.tecnicoId }, { outrasOs: config.anteriorOutrasOs }),
    naoConcluidaParaRetrato(atividadeId),
  ]);
  // Módulo Frivo IA desligado ou nada a dizer: sem linhas (antesDeComecarParaRetrato confere o módulo)
  const antes = await antesDeComecarParaRetrato(empresaId, cartao.osId, atividadeId, {
    anterior: continuidade.anterior, naoConcluidaAgora: !!naoConcluida, quem: { permissoes, role },
  });
  if (!antes) return NextResponse.json({ base: null, linhas: [] }, { headers: SEM_CACHE });
  const base = marcaDasLinhas(antes.linhas);
  const longas = linhasLongas(antes.linhas);
  if (!longas.length) return NextResponse.json({ base, linhas: antes.linhas }, { headers: SEM_CACHE });

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Frivo IA indisponível. Fale com o suporte do Frivo.", fallback: true }, { status: 503, headers: SEM_CACHE });
  const usuarioId = guard.session.user.id;
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) {
    return NextResponse.json({ erro: `Limite de ${LIMITE_POR_HORA} pedidos à IA por hora atingido. Tente mais tarde.`, fallback: true }, { status: 429, headers: SEM_CACHE });
  }
  const limite = await conferirLimiteIa(empresaId, { automatica: true });
  if (limite) return NextResponse.json({ erro: limite, fallback: true }, { status: 429, headers: SEM_CACHE });
  const uso = { empresaId, usuarioId, permissoes: permissoes as Permissoes, role };
  const pergunta = "[app] antes de começar IA";
  const inicio = Date.now();
  try {
    const { curtos, resultado } = await encurtarTextos({ itens: longas.map((l) => l.longo!.texto) });
    await registrarUso({ ctx: uso, pergunta, resultado, duracaoMs: Date.now() - inicio, origem: ORIGEM_IA_APP });
    return NextResponse.json({ base, linhas: aplicarCurtos(antes.linhas, curtos) }, { headers: SEM_CACHE });
  } catch (e) {
    const erro = e instanceof ErroIA ? e : new ErroIA("A IA está indisponível no momento. Tente de novo em alguns minutos.", 502);
    if (!(e instanceof ErroIA)) console.error("[antes-de-comecar-ia] erro inesperado:", e);
    await registrarUso({ ctx: uso, pergunta, erro: erro.message, gasto: erro.gasto, duracaoMs: Date.now() - inicio, origem: ORIGEM_IA_APP });
    return NextResponse.json({ erro: erro.message, fallback: true }, { status: erro.status, headers: SEM_CACHE });
  }
}
