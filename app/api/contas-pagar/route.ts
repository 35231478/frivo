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
import { ehParcelado, motivoNaoParcelarDespesa, parcelasDaDespesa } from "@/lib/financeiro/nova-despesa";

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

  // Fornecedor opcional, como no Conta Azul (pergunta 4): tarifa de banco, imposto
  const parcelado = ehParcelado(d.parcelas);
  if (parcelado) {
    const motivo = motivoNaoParcelarDespesa(d.valorTotal, d.parcelas!, d.boleto);
    if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  }

  const boleto = boletoParaGravar(d.boleto);
  if (!boleto.ok) return NextResponse.json({ erro: boleto.erro }, { status: 400 });

  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let contaPagamento: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  // Conta de pagamento: sem o campo no corpo, a conta padrão da empresa; "" ou null = nenhuma.
  // Lida antes do Promise.all: um await no meio dele deixaria a recusa do fornecedor sem quem a trate.
  const contaPedida = d.contaBancariaId === undefined ? await contaPadraoDaEmpresa(empresaId) : d.contaBancariaId;
  try {
    [categoria, fornecedor, centro, contaPagamento] = await Promise.all([
      categoriaParaGravar(d.categoriaId, empresaId, null, "DESPESA"), fornecedorParaGravar(d.fornecedorId, empresaId), centroCustoParaGravar(d.centroCustoId, empresaId),
      contaBancariaParaGravar(contaPedida, empresaId),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Projetos O-3: a obra da conta (o custo real da obra)
  let obra: { projetoId?: string | null } = {};
  try { obra = await obraParaGravar(d.projetoId, empresaId); }
  catch (e) { if (e instanceof ErroObraDaConta) return erroNoCampo("projetoId", e.message, e.status); throw e; }

  const numero = await proximoNumeroContaPagar(empresaId);
  const dados = {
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
      status: "PENDENTE" as const,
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
      dataCompetencia: d.dataCompetencia ? new Date(d.dataCompetencia.slice(0, 10)) : null,
      codigoReferencia: d.codigoReferencia || null,
  };
  const quem = { usuarioId: guard.session.user.id!, usuarioNome: guard.session.user.name || "Usuário" };
  if (!parcelado) {
    const conta = await prisma.contaPagar.create({ data: { ...dados, ...boleto.dados } });
    if (conta.projetoId) await registrarContaNaObra(empresaId, quem, null, conta.projetoId, conta);
    return NextResponse.json(conta, { status: 201 });
  }
  // Parcelado: cada parcela é uma conta a pagar inteira, todas na MESMA transação (ou todas, ou nenhuma), apontando
  // para a 1ª (lib/financeiro/nova-despesa.ts)
  const contas = await prisma.$transaction(async (tx) => {
    const criadas: Awaited<ReturnType<typeof tx.contaPagar.create>>[] = [];
    for (const p of parcelasDaDespesa(numero, d.parcelas!)) {
      const lancamentoId: string | undefined = criadas[0]?.id;
      const c = await tx.contaPagar.create({
        data: { ...dados, ...p, valorPago: 0, saldoRestante: p.valorTotal, ...(lancamentoId && { lancamentoId }) },
      });
      // A 1ª parcela é o lançamento: aponta para ela mesma
      criadas.push(lancamentoId ? c : await tx.contaPagar.update({ where: { id: c.id }, data: { lancamentoId: c.id } }));
    }
    return criadas;
  }, { timeout: 20_000 });
  for (const c of contas) if (c.projetoId) await registrarContaNaObra(empresaId, quem, null, c.projetoId, c);
  return NextResponse.json({ ...contas[0], parcelas: contas.map((c) => ({ id: c.id, numero: c.numero })) }, { status: 201 });
}
