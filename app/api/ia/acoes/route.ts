import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { lerProposta, type ConteudoProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import { FERRAMENTA_DA_ACAO } from "@/lib/ia/ferramentas-acoes";
import { ferramentaPorNome, iaLigada, MODULO_IA, podeUsar, type ContextoIA } from "@/lib/ia/ferramentas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import type { FeitoIA } from "@/lib/ia/proposta";
import { POST as criarOs } from "@/app/api/ordens/route";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";
import { POST as criarContaReceber } from "@/app/api/contas-receber/route";

/**
 * Frivo IA, Fase 5: o CONFIRMAR do cartão do chat (nível 2). É o único ponto em que o chat grava, e só depois do
 * clique da pessoa:
 * 1. Empresa, pessoa e permissões vêm da sessão; o corpo traz só o selo da proposta (lib/ia/acoes-token).
 * 2. O selo tem de ser desta empresa e desta pessoa, dentro do prazo. O módulo Frivo IA e a permissão da ferramenta
 *    que preparou são conferidos de novo (módulo desligado ou permissão tirada depois da proposta: nada grava).
 * 3. Cada proposta grava uma vez só: a reserva em ia_uso, pela referência do selo, segura o clique duplo.
 * 4. A gravação passa pela MESMA rota da tela (Nova OS, agenda da atividade, Nova conta a receber), com as regras
 *    e o histórico dela; o que der errado lá volta como erro no cartão, que continua com o Confirmar.
 * 5. O registro do que foi feito fica em ia_uso (origem "chat_acao") e, na OS, uma linha no histórico.
 */

export const maxDuration = 30;

const corpoSchema = z.object({ token: z.string().min(10).max(8000) }).strict();

const ROTULO: Record<TipoAcao, string> = { criar_os: "Nova OS", agendar_visita: "Agendar visita", criar_cobranca: "Nova cobrança" };
const NOTA_HISTORICO = "Pelo chat do Frivo IA, com confirmação na tela.";

const pedido = (base: string, caminho: string, metodo: string, dados: unknown) =>
  new NextRequest(new URL(caminho, base), { method: metodo, body: JSON.stringify(dados), headers: { "content-type": "application/json" } });

/** A frase do erro da rota da tela (a geral ou a do primeiro campo) */
async function erroDa(r: Response) {
  const j = await r.json().catch(() => null) as { erro?: unknown; campos?: Record<string, unknown> } | null;
  const campo = j?.campos ? Object.values(j.campos).find((x) => typeof x === "string") : undefined;
  const geral = typeof j?.erro === "string" ? j.erro : undefined;
  return (geral && !geral.startsWith("Dados inválidos") ? geral : (campo as string | undefined) ?? geral) ?? "Não foi possível salvar. Tente de novo.";
}

type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };

async function executar(c: ConteudoProposta, ctx: ContextoIA, base: string): Promise<Execucao> {
  const d = c.dados as Record<string, any>;
  if (c.tipo === "criar_os") {
    const r = await criarOs(pedido(base, "/api/ordens", "POST", d));
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const os = await r.json() as { id: string; numero: string };
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `OS aberta. ${NOTA_HISTORICO}` } });
    return { ok: true, feito: { texto: `${os.numero} aberta.`, href: `/ordens/${os.id}` }, registro: os.id };
  }
  if (c.tipo === "agendar_visita") {
    const os = await prisma.ordemServico.findFirst({ where: { id: String(d.ordemServicoId), empresaId: ctx.empresaId }, select: { id: true, numero: true } });
    if (!os) return { ok: false, erro: "OS não encontrada.", status: 404 };
    const corpo = { dataAgendada: d.dataAgendada, ...(d.tecnicoId && { tecnicoId: d.tecnicoId }) };
    const r = await salvarAtividade(pedido(base, `/api/ordens/${os.id}/atividades/${d.atividadeId}`, "PUT", corpo), {
      params: Promise.resolve({ id: os.id, atividadeId: String(d.atividadeId) }),
    });
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const quando = new Date(String(d.dataAgendada));
    const [, m, x] = chaveDiaBR(quando).split("-");
    const texto = `Visita da ${os.numero} agendada para ${x}/${m} às ${horaBR(quando)}.`;
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `${texto} ${NOTA_HISTORICO}` } });
    return { ok: true, feito: { texto, href: `/ordens/${os.id}` }, registro: String(d.atividadeId) };
  }
  const r = await criarContaReceber(pedido(base, "/api/contas-receber", "POST", { ...d, observacao: `Lançada ${NOTA_HISTORICO.charAt(0).toLowerCase()}${NOTA_HISTORICO.slice(1)}` }));
  if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
  const conta = await r.json() as { id: string; numero?: string | null };
  const venc = String(d.dataVencimento).split("-").reverse().join("/");
  return {
    ok: true,
    feito: {
      texto: `Cobrança${conta.numero ? ` ${conta.numero}` : ""} de ${formatarMoeda(Number(d.valor))} lançada, vencimento ${venc}.`,
      href: conta.numero ? `/financeiro/contas-receber?q=${encodeURIComponent(conta.numero)}&periodo=todos` : "/financeiro/contas-receber",
    },
    registro: conta.id,
  };
}

export async function POST(req: NextRequest) {
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Proposta inválida." }, { status: 400 });
  const lida = lerProposta(corpo.data.token);
  if (!lida.ok) return NextResponse.json({ erro: lida.erro, ...(lida.vencida && { vencida: true }) }, { status: lida.vencida ? 410 : 400 });
  const c = lida.conteudo;
  // De outra empresa ou de outra pessoa: o mesmo "não vale" de um selo torto (não diz de quem é)
  if (c.empresaId !== ctx.empresaId || c.usuarioId !== ctx.usuarioId) return NextResponse.json({ erro: "Esta proposta não vale mais. Peça de novo no chat." }, { status: 400 });
  const ferramenta = ferramentaPorNome(FERRAMENTA_DA_ACAO[c.tipo]);
  if (!ferramenta || !podeUsar(ferramenta, ctx)) return NextResponse.json({ erro: "O seu perfil não permite esta ação." }, { status: 403 });

  // Grava uma vez só: a reserva com a referência do selo; entre duas ao mesmo tempo, vale a primeira
  const ref = `ref:${c.ref}`;
  const acao = `acao:${c.tipo}`;
  let reservaId: string;
  try {
    const reserva = await prisma.iaUso.create({
      data: {
        empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, modelo: "confirmacao", pergunta: `Confirmar: ${ROTULO[c.tipo]}`,
        ferramentas: [acao, ref], sucesso: false, erro: "em andamento", origem: "chat_acao",
      },
      select: { id: true },
    });
    reservaId = reserva.id;
    const primeira = await prisma.iaUso.findFirst({
      where: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ferramentas: { has: ref } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true },
    });
    if (primeira?.id !== reservaId) {
      await prisma.iaUso.update({ where: { id: reservaId }, data: { ferramentas: [acao, "repetida"], erro: "Confirmação repetida" } });
      return NextResponse.json({ erro: "Esta proposta já foi confirmada." }, { status: 409 });
    }
  } catch (e) {
    console.error("[frivo-ia] reserva da ação falhou:", e);
    return NextResponse.json({ erro: "Não foi possível registrar a confirmação agora. Tente de novo." }, { status: 503 });
  }

  const inicio = Date.now();
  let r: Execucao;
  try {
    r = await executar(c, ctx, req.url);
  } catch (e) {
    console.error(`[frivo-ia] ação ${c.tipo} falhou:`, e);
    r = { ok: false, erro: "Não foi possível gravar agora. Tente de novo.", status: 500 };
  }
  // O registro do que foi feito. Se falhou, a referência sai da reserva e o Confirmar pode tentar de novo.
  await prisma.iaUso.update({
    where: { id: reservaId },
    data: r.ok
      ? { pergunta: `Feito pelo chat: ${r.feito.texto}`.slice(0, 300), ferramentas: [acao, ref, `registro:${r.registro}`], sucesso: true, erro: null, duracaoMs: Date.now() - inicio }
      : { ferramentas: [acao], erro: r.erro.slice(0, 300), duracaoMs: Date.now() - inicio },
  }).catch((e) => console.error("[frivo-ia] registro da ação falhou:", e));
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status >= 400 && r.status < 600 ? r.status : 400 });
  return NextResponse.json({ feito: r.feito });
}
