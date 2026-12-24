import { NextRequest, NextResponse } from "next/server";
import { REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { lancamentoManualSchema, mensagemLancamento, origemManual, valorDoLancamento } from "@/lib/estoque/regras";
import { ErroEstoque, ErroEstoqueRepetido, movimentar } from "@/lib/estoque/servidor";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";

type Params = { params: Promise<{ produtoId: string }> };

/**
 * POST /api/estoque/:produtoId/movimentacoes — lançamento manual:
 *   { operacao: "ENTRADA", quantidade, custoUnitario?, observacao? }
 *   { operacao: "SAIDA", quantidade, observacao }        (perda/uso avulso; motivo obrigatório; origem "ajuste manual")
 *   { operacao: "AJUSTE", novoSaldo, observacao }        (motivo obrigatório; também o saldo contado na prateleira)
 *   { operacao: "CUSTO_MEDIO", custoMedio, observacao }  (o custo médio passa a ser o informado; quem vê custo de compra)
 * ES-5: o Inventário manual virou o Ajuste. A contagem de vários produtos segue em Estoque › Inventários.
 * Grava o lançamento e o saldo juntos. Saldo negativo não bloqueia: volta em `aviso`.
 * Empresa e usuário vêm da sessão (o corpo não aceita outros campos).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { produtoId } = await params;
  const user = guard.session.user!;

  const recebido = await req.json().catch(() => null);
  const { confirmarRepetida, ...resto } = recebido ?? {};
  const corpo = recebido && typeof recebido === "object" ? resto : recebido;
  const parsed = lancamentoManualSchema.safeParse(corpo);
  if (!parsed.success) return NextResponse.json({ erro: mensagemLancamento(parsed.error) }, { status: 400 });
  const l = parsed.data;
  // O ajuste de custo médio mexe no custo de compra: só quem pode ver custo (o mesmo critério da coluna Custo médio)
  if (l.operacao === "CUSTO_MEDIO" && !usuarioVeCustoDeCompra(user))
    return NextResponse.json({ erro: "Ajustar o custo médio precisa da permissão de ver custo de compra." }, { status: 403 });

  try {
    const r = await movimentar({
      empresaId: user.empresaId, produtoId, usuarioId: user.id,
      operacao: l.operacao, valor: valorDoLancamento(l), origem: origemManual(l.operacao),
      custoUnitario: l.operacao === "ENTRADA" ? l.custoUnitario ?? null : l.operacao === "CUSTO_MEDIO" ? l.custoMedio : null,
      observacao: l.operacao === "CUSTO_MEDIO" ? `Ajuste de custo médio — ${l.observacao}` : l.observacao ?? null,
      conferirRepetida: confirmarRepetida !== true,
      // A saída manual respeita "Bloquear saída sem estoque" (Configurações › Preferências)
      bloquearNegativo: l.operacao === "SAIDA" && (await bloqueiaSaidaSemEstoque(user.empresaId)),
    });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    const ref = respostaRefEmpresa(e);
    if (ref) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
    if (e instanceof ErroEstoqueRepetido) return NextResponse.json({ erro: e.message, ...REPETIDA }, { status: 409 });
    if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
