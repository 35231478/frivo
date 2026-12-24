import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { abrirOs, anexarNaOs, desvincular, opcoesOs, painelOs, registrarReclamacao, vincularOs } from "@/lib/whatsapp/os-server";
import { DESCRICAO_MIN, MAX_MIDIAS_NA_OS } from "@/lib/whatsapp/os";

/**
 * As OS e os orçamentos da conversa (o painel direito): o que está ligado e o que dá para fazer.
 * `?opcoes=1`: o que os formulários precisam (endereços, equipamentos, OS do cliente, a mídia da conversa, a
 * descrição sugerida).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const opcoes = new URL(req.url).searchParams.get("opcoes") === "1";
  const r = opcoes ? await opcoesOs(g, id) : await painelOs(g, id);
  return r ? NextResponse.json(r) : NextResponse.json({ erro: "Conversa não encontrada. Atualize a página." }, { status: 404 });
}

const id = z.string().min(1).max(40);
const midias = z.array(id).max(MAX_MIDIAS_NA_OS, `No máximo ${MAX_MIDIAS_NA_OS} arquivos por vez.`).default([]);
const schema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("abrir"),
    descricao: z.string().trim().min(DESCRICAO_MIN, `Descreva o pedido (mín. ${DESCRICAO_MIN} caracteres).`).max(2000, "Descrição muito longa."),
    unidadeId: id.nullable().optional(),
    equipamentoId: id.nullable().optional(),
    prioridade: z.enum(["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"]).default("NORMAL"),
    midias,
  }),
  z.object({ acao: z.literal("vincular"), ordemServicoId: id, midias }),
  z.object({ acao: z.literal("anexar"), vinculoId: id, midias }),
  z.object({ acao: z.literal("desvincular"), vinculoId: id }),
  // A34: a conversa vira uma reclamação em Ocorrências
  z.object({
    acao: z.literal("reclamacao"),
    descricao: z.string().trim().min(DESCRICAO_MIN, `Conte a reclamação (mín. ${DESCRICAO_MIN} caracteres).`).max(2000, "Descrição muito longa."),
    unidadeId: id.nullable().optional(),
    equipamentoId: id.nullable().optional(),
  }),
]);

/** Abrir a Solicitação, vincular a uma OS, anexar a mídia numa OS vinculada, desvincular, registrar como reclamação */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const corpo = schema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { id: conversaId } = await params;
  const d = corpo.data;
  const r =
    d.acao === "abrir" ? await abrirOs(g, conversaId, d)
    : d.acao === "vincular" ? await vincularOs(g, conversaId, d)
    : d.acao === "anexar" ? await anexarNaOs(g, conversaId, d)
    : d.acao === "reclamacao" ? await registrarReclamacao(g, conversaId, d)
    : await desvincular(g, conversaId, d.vinculoId);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ painel: r.painel, os: r.os ?? null }, { status: d.acao === "abrir" || d.acao === "reclamacao" ? 201 : 200 });
}
