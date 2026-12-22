import { NextRequest, NextResponse } from "next/server";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ErroConversa, MSG_INDISPONIVEL, conferirLimites, registrarUsoOrcamento } from "@/lib/ia/orcamento/conversa-server";
import { ErroLeitura, lerItensDoOrcamento, listarItens } from "@/lib/ia/orcamento/itens-server";
import { comPreco } from "@/lib/ia/orcamento/preco-server";
import type { ItemDaTela } from "@/lib/ia/orcamento/itens";

/** Entrega C: com a permissão de ver custo de compra, as linhas levam o custo e o preço, e vem o resumo */
async function comPrecoSePode(empresaId: string, veCusto: boolean, itens: ItemDaTela[]) {
  if (!veCusto) return { itens };
  const r = await comPreco(empresaId, itens);
  return { itens: r.itens, preco: r.resumo };
}

/**
 * FRIVO IA, FASE 3 (Entrega B) — a lista de materiais e serviços lida dos documentos do orçamento.
 * GET: a lista guardada (quem vê o orçamento lê). POST: lê os documentos de novo e troca a lista ainda não levada.
 * Nada no orçamento nem no cadastro muda aqui.
 */

// Ler a lista de um projeto grande leva mais que uma pergunta
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const ROTULO = "Montar lista de materiais e serviços";

export async function GET(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "visualizar");
  if (p.erro) return p.erro;
  return NextResponse.json(await comPrecoSePode(p.empresaId, p.veCusto, await listarItens(p.empresaId, id)));
}

export async function POST(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: MSG_INDISPONIVEL }, { status: 503 });
  const limite = await conferirLimites(p.empresaId, p.usuarioId);
  if (limite) return NextResponse.json({ erro: limite.erro }, { status: limite.status });

  const inicio = Date.now();
  const base = { empresaId: p.empresaId, usuarioId: p.usuarioId, orcamentoId: id, pergunta: ROTULO, origem: "orcamento-itens" as const };
  try {
    const r = await lerItensDoOrcamento({ empresaId: p.empresaId, usuarioId: p.usuarioId, orcamento: p.orcamento });
    await registrarUsoOrcamento({ ...base, resultado: r, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ ...(await comPrecoSePode(p.empresaId, p.veCusto, r.itens)), cortada: r.cortada });
  } catch (e) {
    // Em ia_uso, o motivo técnico (e o custo, se a API cobrou); na tela, só o que a pessoa precisa saber
    await registrarUsoOrcamento({
      ...base, resultado: e instanceof ErroLeitura ? e.cobrado : undefined, duracaoMs: Date.now() - inicio,
      erro: e instanceof ErroConversa ? e.motivo : e instanceof Error ? e.message : "erro",
    });
    return respostaDeErro(e, "lista de itens");
  }
}
