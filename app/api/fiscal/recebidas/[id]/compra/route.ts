import { NextResponse } from "next/server";
import { z } from "zod";
import { marcarSemCampo } from "@/lib/clientes/escolha-server";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { categoriaSugerida, gerarCompra } from "@/lib/notas-recebidas/compra-server";

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({
  categoriaId: z.preprocess((v) => (v === "" ? null : v), z.string().min(1).nullable()).optional(),
  gerarFinanceiro: z.boolean().optional(),
}).strict();

/** GET /api/fiscal/recebidas/[id]/compra — a categoria que a compra traria sozinha (preenche a janela Gerar compra) */
export async function GET(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  try {
    return NextResponse.json(await categoriaSugerida(guard.session.user!.empresaId, (await params).id));
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

/**
 * POST /api/fiscal/recebidas/[id]/compra { categoriaId?, gerarFinanceiro? } — o "Gerar compra" da NF-e recebida: vira nota
 * de compra pelo mesmo importador do XML manual (Estoque › Notas fiscais de compra), onde a pessoa confere os itens e lança. Já
 * importada à mão = só liga. Estoque › gerenciar (o mesmo do Importar NF de compra; exigirPermissao já pede o módulo
 * Estoque); a categoria e o Gerar financeiro pedem Financeiro › fluxo de caixa. Empresa da sessão (outra empresa = 404).
 */
export async function POST(req: Request, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  // O corpo é opcional: sem ele, a compra nasce com o padrão do fornecedor
  const lido = corpoSchema.safeParse(await req.json().catch(() => ({})));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (Object.keys(lido.data).length && !pode(u.permissoes, "financeiro", "fluxoCaixa", u.role))
    return NextResponse.json({ erro: "Escolher a categoria da compra requer a permissão Financeiro › fluxo de caixa." }, { status: 403 });
  try {
    return NextResponse.json(await gerarCompra(u.empresaId, id, u.id ?? null, marcarSemCampo(u), lido.data), { status: 201 });
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    if (e instanceof ErroRefEmpresa) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
