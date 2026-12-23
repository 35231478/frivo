import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroNfe, notaNfe } from "@/lib/nfe/emissao-nfe-server";
import { cancelarNfeProduto, opcoesDoCancelamento } from "@/lib/nfe/eventos-nfe-server";
import type { PodeCancelar } from "@/lib/nfe/venda-da-nota-server";

/**
 * NF-e de produto (PR4), só o sandbox do PlugNotas: cancela a NF-e emitida, dentro de 24 h da autorização, com a justificativa (15 a 255 caracteres).
 *   GET  /api/fiscal/nfe/{id}/cancelar     o que sai junto se a pessoa cancelar a nota e a venda, e o que impede
 *   POST /api/fiscal/nfe/{id}/cancelar { justificativa, venda? }     venda: true = a nota e a venda, com o financeiro
 * Financeiro › Emitir NF-e; sempre a empresa da sessão. Devolve a nota como a tela mostra. A venda pede também a
 * permissão de cada parte (contas a receber, faturas, excluir orçamento), a mesma das telas delas.
 */
type Ctx = { params: Promise<{ id: string }> };

/** O que o perfil cancela além da nota. O orçamento respeita também o "ver só os próprios" */
async function oQuePode(u: { permissoes?: unknown; role?: string }, empresaId: string, notaId: string): Promise<PodeCancelar> {
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes as Parameters<typeof pode>[0], m, a, u.role as Parameters<typeof pode>[3]);
  const { orcamentoId } = await notaNfe(empresaId, notaId);
  return {
    conta: p("financeiro", "contasReceber"), fatura: p("financeiro", "medicoes"),
    orcamento: p("orcamentos", "excluir") && (!orcamentoId || !(await escopoBarra("orcamento", orcamentoId))),
  };
}

const falha = (e: unknown) => {
  if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
};

export async function GET(_req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  try {
    return NextResponse.json(await opcoesDoCancelamento(user.empresaId, id, await oQuePode(user, user.empresaId, id)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return falha(e); }
}

export async function POST(req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = (await req.json().catch(() => null)) as { justificativa?: unknown; venda?: unknown } | null;
  if (typeof corpo?.justificativa !== "string") return NextResponse.json({ erro: "Escreva a justificativa do cancelamento." }, { status: 400 });
  const { id } = await params;
  const user = guard.session.user!;
  try {
    const venda = corpo.venda === true ? await oQuePode(user, user.empresaId, id) : undefined;
    await cancelarNfeProduto(user.empresaId, id, user.id ?? null, corpo.justificativa, venda);
    return NextResponse.json({ nota: await notaNfe(user.empresaId, id) });
  } catch (e) { return falha(e); }
}
