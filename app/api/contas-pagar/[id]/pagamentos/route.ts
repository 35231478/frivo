import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { prisma } from "@/lib/prisma";
import { validarDataUrl } from "@/lib/anexos-server";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { pagamentoContaPagarSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

/** O mesmo teto da tela (Informar pagamento › Comprovante) */
const TAMANHO_MAX_COMPROVANTE = 3 * 1024 * 1024;

type Params = { params: Promise<{ id: string }> };

/** Histórico de pagamentos da conta: os estornados vêm junto (com quem estornou, quando e o motivo) */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;

  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId: guard.session.user.empresaId } });
  if (!conta) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const pagamentos = await prisma.pagamentoContaPagar.findMany({
    where: { contaPagarId: id }, orderBy: { dataPagamento: "desc" },
    include: { estornadoPor: { select: { nome: true } } },
  });
  return NextResponse.json(pagamentos.map((p) => ({
    ...p, valor: Number(p.valor), jurosMulta: p.jurosMulta == null ? null : Number(p.jurosMulta), multa: Number(p.multa ?? 0), desconto: Number(p.desconto ?? 0), estornadoPor: p.estornadoPor?.nome ?? null,
  })));
}

/**
 * Registrar pagamento. Até o saldo: parcial ou quitação. Acima do saldo (D11): a diferença entra como juros ou multa,
 * soma ao total e quita a conta, desde que venha confirmada em `jurosMulta`. Financeiro › Fluxo de caixa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const empresaId = guard.session.user.empresaId;

  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId }, select: { status: true, contaBancariaId: true } });
  if (!conta) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (conta.status === "CANCELADO") return NextResponse.json({ erro: "Conta cancelada" }, { status: 400 });

  const parsed = pagamentoContaPagarSchema.safeParse(await req.json());
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { confirmarRepetida, ...d } = parsed.data;
  const comprovante = d.comprovante ? validarDataUrl(d.comprovante, "comprovante", { tipos: ["application/pdf", ...TIPOS_IMAGEM], tamanhoMax: TAMANHO_MAX_COMPROVANTE, mensagemTipo: "Envie um PDF ou uma imagem." }) : null;
  if (comprovante && !comprovante.ok) return erroNoCampo("comprovante", comprovante.erro);
  // D-14: a baixa não tem data futura (como na importação e no Conta Azul)
  if (baixaFutura(d.dataPagamento)) return erroNoCampo("dataPagamento", msgBaixaFutura("Data do pagamento"));

  // De qual conta bancária saiu: sem o campo, a conta de pagamento da conta. Obrigatória (pergunta 7): sem nenhuma, 400.
  // Escolha nova precisa ser ativa e da empresa; o nome vai para `banco` (histórico)
  let saida: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try { saida = await contaBancariaParaGravar(d.contaBancariaId === undefined ? conta.contaBancariaId : d.contaBancariaId, empresaId, conta.contaBancariaId); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const semConta = motivoSemConta("pagar", saida.contaBancariaId);
  if (semConta) return NextResponse.json({ erro: semConta }, { status: 400 });

  try {
    const r = await prisma.$transaction((tx) => registrarPagamentoPagar(tx, {
      empresaId, contaId: id,
      pagamento: { ...d, comprovante: comprovante?.arquivo.conteudo ?? null, dataPagamento: new Date(d.dataPagamento), contaBancariaId: saida.contaBancariaId ?? null, banco: saida.banco ?? d.banco ?? null, usuarioId: guard.session.user.id ?? null, conferirRepetida: !confirmarRepetida },
    }), { timeout: 20_000 });
    return NextResponse.json(r.conta, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
