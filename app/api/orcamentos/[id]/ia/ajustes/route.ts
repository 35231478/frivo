import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ErroConversa, MSG_INDISPONIVEL, conferirLimites, registrarUsoOrcamento } from "@/lib/ia/orcamento/conversa-server";
import { estadoDosAjustes, pedirAjuste } from "@/lib/ia/orcamento/ajuste-server";
import { PEDIDO_MAX } from "@/lib/ia/orcamento/ajuste";
import { margemQueFechaDoOrcamento } from "@/lib/ia/orcamento/margem-que-fecha-server";
import { fraseDoGrupo } from "@/lib/ia/orcamento/margem-que-fecha";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";

/**
 * FRIVO IA, FASE 3 (itens 6 e 7) — a aba "Ajustes" do "Elaborar com a IA".
 * GET: os ajustes pedidos (com a prévia), as versões do orçamento e a margem que fecha (só para quem vê custo).
 * POST: um pedido de ajuste em texto livre. Volta a PRÉVIA (antes e depois); o orçamento não muda aqui.
 */

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "visualizar");
  if (p.erro) return p.erro;
  const veCusto = podeVerCusto((await auth())?.user);
  try {
    const [estado, margem] = await Promise.all([
      estadoDosAjustes(p.empresaId, id),
      veCusto ? margemQueFechaDoOrcamento(p.empresaId, id) : Promise.resolve(null),
    ]);
    const grupos = margem ? [margem.cliente, ...margem.tipos, margem.empresa].filter((g) => !!g) : [];
    return NextResponse.json({
      disponivel: !!process.env.ANTHROPIC_API_KEY,
      ...estado,
      // A margem que fecha: só a conta (quantos orçamentos, a faixa); o id de outros orçamentos não sai daqui
      margemQueFecha: veCusto ? grupos.map((g) => ({ grupo: g!.grupo, rotulo: g!.rotulo, base: g!.base, ganhos: g!.ganhos, perdidos: g!.perdidos, taxaGanho: g!.taxaGanho, fecha: g!.fecha, medianaPerdidos: g!.medianaPerdidos, frase: fraseDoGrupo(g!) })) : null,
    });
  } catch (e) {
    return respostaDeErro(e, "ajustes");
  }
}

const corpoSchema = z.object({
  pedido: z.string().trim().min(1, "Digite o ajuste").max(PEDIDO_MAX, `Pedido muito longo (até ${PEDIDO_MAX} caracteres)`),
}).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { pedido } = parsed.data;

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: MSG_INDISPONIVEL }, { status: 503 });
  const limite = await conferirLimites(p.empresaId, p.usuarioId);
  if (limite) return NextResponse.json({ erro: limite.erro }, { status: limite.status });

  const inicio = Date.now();
  const base = { empresaId: p.empresaId, usuarioId: p.usuarioId, orcamentoId: id, pergunta: pedido, origem: "orcamento-ajuste" as const };
  try {
    const r = await pedirAjuste({ empresaId: p.empresaId, usuarioId: p.usuarioId, orcamentoId: id, pedido, veCusto: podeVerCusto((await auth())?.user) });
    await registrarUsoOrcamento({ ...base, resultado: r, duracaoMs: Date.now() - inicio, ...(r.erro ? { erro: `sem prévia: ${r.erro}` } : {}) });
    if (r.erro) return NextResponse.json({ erro: r.erro }, { status: 422 });
    return NextResponse.json({ ajuste: r.ajuste });
  } catch (e) {
    await registrarUsoOrcamento({ ...base, erro: e instanceof ErroConversa ? e.motivo : e instanceof Error ? e.message : "erro", duracaoMs: Date.now() - inicio });
    return respostaDeErro(e, "pedir ajuste");
  }
}
