import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { contaPagarSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { ErroObraDaConta, obraParaGravar, registrarContaNaObra } from "@/lib/projetos/conta-obra-server";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, fornecedorParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { boletoParaGravar } from "@/lib/financeiro/boleto-conta";

export async function GET() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const contas = await prisma.contaPagar.findMany({
    where: { empresaId },
    include: {
      pedidoCompra: { select: { numero: true } },
      categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } },
      centroCusto: { select: { id: true, nome: true, ativo: true } },
      fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
    },
    orderBy: [{ dataVencimento: "asc" }, { criadoEm: "desc" }],
    take: 300,
  });
  return NextResponse.json(contas);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const parsed = contaPagarSchema.safeParse(await req.json());
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;

  if (!d.fornecedorId) return NextResponse.json({ erro: "Escolha o fornecedor (cadastre-o em Financeiro › Fornecedores se ainda não existir)." }, { status: 400 });

  const boleto = boletoParaGravar(d.boleto);
  if (!boleto.ok) return NextResponse.json({ erro: boleto.erro }, { status: 400 });

  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let contaPagamento: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try {
    [categoria, fornecedor, centro, contaPagamento] = await Promise.all([
      categoriaParaGravar(d.categoriaId, empresaId, null, "DESPESA"), fornecedorParaGravar(d.fornecedorId, empresaId), centroCustoParaGravar(d.centroCustoId, empresaId),
      // Conta de pagamento: sem o campo no corpo, a conta padrão da empresa; "" ou null = nenhuma
      contaBancariaParaGravar(d.contaBancariaId === undefined ? await contaPadraoDaEmpresa(empresaId) : d.contaBancariaId, empresaId),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Projetos O-3: a obra da conta (o custo real da obra)
  let obra: { projetoId?: string | null } = {};
  try { obra = await obraParaGravar(d.projetoId, empresaId); }
  catch (e) { if (e instanceof ErroObraDaConta) return erroNoCampo("projetoId", e.message, e.status); throw e; }

  const numero = await proximoNumeroContaPagar(empresaId);
  const conta = await prisma.contaPagar.create({
    data: {
      empresaId,
      numero,
      // Vínculo pelo ID; nome/CNPJ copiados do cadastro só como histórico
      fornecedorId: fornecedor.fornecedorId,
      fornecedor: fornecedor.nome ?? "",
      fornecedorCnpj: fornecedor.documento ?? null,
      descricao: d.descricao,
      valorTotal: d.valorTotal,
      valorPago: 0,
      saldoRestante: d.valorTotal,
      status: "PENDENTE",
      dataVencimento: d.dataVencimento ? new Date(d.dataVencimento) : null,
      formaPagamento: d.formaPagamento || null,
      // `banco` é o banco do fornecedor (texto); a conta de onde sai é o vínculo
      banco: d.banco || null,
      contaBancariaId: contaPagamento.contaBancariaId ?? null,
      pedidoCompraId: d.pedidoCompraId || null,
      observacao: d.observacao || null,
      categoriaId: categoria.categoriaId ?? null,
      centroCustoId: centro.centroCustoId ?? null,
      projetoId: obra.projetoId ?? null,
      ...boleto.dados,
    },
  });
  if (conta.projetoId) await registrarContaNaObra(empresaId, { usuarioId: guard.session.user.id!, usuarioNome: guard.session.user.name || "Usuário" }, null, conta.projetoId, conta);
  return NextResponse.json(conta, { status: 201 });
}
