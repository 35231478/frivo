import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { contaPagarUpdateSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { recalcularContaPagar } from "@/lib/financeiro-server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { ErroObraDaConta, obraParaGravar, registrarContaNaObra } from "@/lib/projetos/conta-obra-server";
import { categoriaParaGravar, centroCustoParaGravar, fornecedorParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { boletoParaGravar } from "@/lib/financeiro/boleto-conta";
import { editarOcorrenciaComEscopo, ErroRecorrencia } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { motivoNaoCancelarContaPagar, motivoNaoEditarContaPagar } from "@/lib/cadastros/regras-arquivar";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;

  const conta = await prisma.contaPagar.findFirst({
    where: { id, empresaId: guard.session.user.empresaId },
    include: { pagamentos: { orderBy: { dataPagamento: "desc" } }, pedidoCompra: { select: { numero: true } }, categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } }, centroCusto: { select: { id: true, nome: true, ativo: true } }, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } } },
  });
  if (!conta) return NextResponse.json({ erro: "Não encontrada" }, { status: 404 });
  return NextResponse.json(conta);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const existente = await prisma.contaPagar.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Não encontrada" }, { status: 404 });
  // Paga ou cancelada está encerrada (a tela já não oferece "Editar")
  const travada = motivoNaoEditarContaPagar(existente);
  if (travada) return NextResponse.json({ erro: travada }, { status: 409 });

  const parsed = contaPagarUpdateSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos" }, { status: 400 });
  const d = parsed.data;

  // DESPESA RECORRENTE: editar uma conta gerada com alcance "esta e as próximas" muda a REGRA daqui
  // para a frente e repassa às futuras em aberto. Sem escopo (ou "ESTA"), segue o caminho de sempre:
  // a conta é independente e só ela muda.
  if (d.escopo === "ESTA_E_PROXIMAS" && existente.recorrenciaId) {
    try {
      const r = await editarOcorrenciaComEscopo(empresaId, id, "ESTA_E_PROXIMAS", {
        ...(d.valorTotal !== undefined && { valorTotal: d.valorTotal }),
        ...(d.dataVencimento !== undefined && { dataVencimento: d.dataVencimento ? new Date(d.dataVencimento) : null }),
      });
      const conta = await prisma.contaPagar.findUnique({ where: { id } });
      return NextResponse.json({ ...conta, ...r });
    } catch (e) {
      if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
      throw e;
    }
  }
  // Categoria nova precisa ser ativa e da empresa; manter a atual (mesmo inativa) é aceito
  // Fornecedor: novo precisa ser ativo e da empresa; manter o atual (mesmo inativo) é aceito.
  // Sem fornecedorId no corpo nada muda (conta antiga sem cadastro segue com o texto).
  // Boleto: ausente = não mexe; "" ou null = tira; senão confere os DVs
  const boleto = boletoParaGravar(d.boleto);
  if (!boleto.ok) return NextResponse.json({ erro: boleto.erro }, { status: 400 });
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  try {
    [categoria, fornecedor, centro] = await Promise.all([
      categoriaParaGravar(d.categoriaId, empresaId, existente.categoriaId),
      fornecedorParaGravar(d.fornecedorId, empresaId, existente.fornecedorId),
      centroCustoParaGravar(d.centroCustoId, empresaId, existente.centroCustoId),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Projetos O-3: a obra da conta (o custo real da obra)
  let obra: { projetoId?: string | null } = {};
  try { obra = await obraParaGravar(d.projetoId, empresaId, existente); }
  catch (e) { if (e instanceof ErroObraDaConta) return erroNoCampo("projetoId", e.message, e.status); throw e; }

  await prisma.contaPagar.update({
    where: { id },
    data: {
      ...(fornecedor.fornecedorId && { fornecedorId: fornecedor.fornecedorId, fornecedor: fornecedor.nome, fornecedorCnpj: fornecedor.documento ?? null }),
      descricao: d.descricao,
      valorTotal: d.valorTotal,
      saldoRestante: d.valorTotal !== undefined ? Math.max(0, d.valorTotal - Number(existente.valorPago)) : undefined,
      dataVencimento: d.dataVencimento === undefined ? undefined : d.dataVencimento ? new Date(d.dataVencimento) : null,
      formaPagamento: d.formaPagamento === undefined ? undefined : d.formaPagamento || null,
      banco: d.banco === undefined ? undefined : d.banco || null,
      observacao: d.observacao === undefined ? undefined : d.observacao || null,
      categoriaId: categoria.categoriaId,
      centroCustoId: centro.centroCustoId,
      projetoId: obra.projetoId,
      ...boleto.dados,
    },
  });
  if (obra.projetoId !== undefined) await registrarContaNaObra(empresaId, { usuarioId: guard.session.user.id!, usuarioNome: guard.session.user.name || "Usuário" }, existente.projetoId, obra.projetoId, { numero: existente.numero, descricao: d.descricao ?? existente.descricao, valorTotal: d.valorTotal ?? existente.valorTotal });
  const conta = await recalcularContaPagar(id);
  return NextResponse.json(conta);
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const existente = await prisma.contaPagar.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Não encontrada" }, { status: 404 });

  // Cancelar (não excluir) para preservar histórico; paga não cancela (sumiria com a saída do caixa)
  const motivo = motivoNaoCancelarContaPagar(existente);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  await prisma.contaPagar.update({ where: { id }, data: { status: "CANCELADO" } });
  return NextResponse.json({ ok: true });
}
