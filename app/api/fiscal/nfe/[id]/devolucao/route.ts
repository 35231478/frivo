import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { erroDaValidacao } from "@/lib/nfe/entrada-nfe";
import { emitirDevolucao, propostaDevolucao, reenviarDevolucao } from "@/lib/nfe/devolucao-nfe-server";

/**
 * NF-e de devolução de venda, só o sandbox do PlugNotas. Financeiro › Emitir NF-e; sempre a empresa da sessão.
 *   GET  /api/fiscal/nfe/{id}/devolucao                                os itens da nota e o que ainda dá para devolver
 *   POST /api/fiscal/nfe/{id}/devolucao { itens: [{ ordem, quantidade, cfop }] }   emite a devolução da nota {id}
 *   PUT  /api/fiscal/nfe/{id}/devolucao                                a devolução {id}, com falha, vai de novo
 */
const Corpo = z.object({
  itens: z.array(z.object({
    ordem: z.number().int().min(0),
    quantidade: z.number({ message: "Informe uma quantidade válida." }).finite().min(0, "Informe uma quantidade válida."),
    // O CFOP de entrada vem da tela: o sistema não escolhe por ninguém
    cfop: z.string().max(10).nullish(),
  }), { message: "Informe a quantidade devolvida." }).min(1, "Informe a quantidade devolvida.").max(990, "Itens demais para uma nota."),
});
type Ctx = { params: Promise<{ id: string }> };

async function responder(fazer: (u: { empresaId: string; id?: string | null }) => Promise<unknown>) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  try {
    return NextResponse.json(await fazer(guard.session.user!), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return responder((u) => propostaDevolucao(u.empresaId, id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  return responder(async (u) => {
    const corpo = Corpo.safeParse(await req.json().catch(() => null));
    if (!corpo.success) throw new ErroNfe(erroDaValidacao(corpo.error), 400);
    return { nota: await emitirDevolucao(u.empresaId, id, u.id ?? null, corpo.data.itens) };
  });
}

export async function PUT(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return responder(async (u) => ({ nota: await reenviarDevolucao(u.empresaId, id, u.id ?? null) }));
}
