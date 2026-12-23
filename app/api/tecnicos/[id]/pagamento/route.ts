import { NextRequest, NextResponse } from "next/server";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { dadosPagamentoParaFicha, salvarDadosPagamento } from "@/lib/reembolso/servidor";
import { dadosPagamentoSchema } from "@/lib/reembolso/pagamento";

type Params = { params: Promise<{ id: string }> };
const SEM_CACHE = { headers: { "Cache-Control": "private, no-store" } };

/**
 * Os DADOS DE PAGAMENTO do colaborador (PIX ou conta, titular) e a trilha. Dado sensível: só quem tem Financeiro ›
 * Fluxo de caixa ou Financeiro › Custo de pessoal vê e edita (o administrador sempre); nunca no modo técnico (o
 * colaborador vê os dele pelo app, só leitura).
 */
async function guarda() {
  // As mesmas duas portas de `podeVerDadosPagamento` (lib/reembolso/pagamento)
  const g = await exigirAlgumaPermissao([["financeiro", "fluxoCaixa"], ["financeiro", "folha"]]);
  if (g.erro) return { resposta: g.resposta };
  if (escopoDaSessao(g.session).restrito) return { resposta: NextResponse.json({ erro: "O colaborador vê os próprios dados pelo app." }, { status: 403 }) };
  return { session: g.session };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const g = await guarda();
  if (!g.session) return g.resposta;
  const { id } = await params;
  const r = await dadosPagamentoParaFicha(g.session.user.empresaId, id);
  return r ? NextResponse.json(r, SEM_CACHE) : NextResponse.json({ erro: "Colaborador não encontrado. Atualize a página." }, { status: 404 });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const g = await guarda();
  if (!g.session) return g.resposta;
  const parsed = dadosPagamentoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const campos = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "geral"), i.message]));
    return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campos }, { status: 400 });
  }
  const { id } = await params;
  const r = await salvarDadosPagamento(g.session.user.empresaId, id, g.session.user.id, parsed.data);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
