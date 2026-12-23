import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { validarRegra } from "@/lib/financeiro/conta-pagar-recorrencia";
import { ErroRecorrencia, tornarContaRecorrente } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { recorrenciaUpdateSchema } from "@/lib/validations";
import { categoriaParaGravar, centroCustoParaGravar, colaboradorParaGravar, contaBancariaParaGravar, fornecedorParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { recusaFolha, recusaVirarFolha } from "@/lib/financeiro/sigilo-folha-server";
import { hojeDiaCivil } from "@/lib/fuso";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";

/**
 * TORNAR RECORRENTE uma conta a pagar que já existe: a conta NÃO é recriada — continua com o
 * número, os pagamentos e o histórico dela e passa a ser a primeira ocorrência da regra; as
 * próximas nascem a partir dela. Exige "Financeiro › Fluxo de caixa".
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const empresaId = guard.session.user.empresaId;

  const parsed = recorrenciaUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const d = parsed.data;
  // A regra aceita colaborador e categoria: sem a permissão Folha, a conta comum não vira folha por aqui
  const viraFolha = await recusaVirarFolha(guard.session.user!, d);
  if (viraFolha) return viraFolha;

  // A conta dá a descrição, o favorecido e o valor que faltarem; a regra precisa estar completa
  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId } });
  if (!conta) return NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
  const base = conta.dataVencimento ?? hojeDiaCivil();
  const completa = {
    ...d,
    descricao: d.descricao ?? conta.descricao,
    valor: d.valor ?? Number(conta.valorTotal),
    inicioAno: d.inicioAno ?? base.getUTCFullYear(),
    inicioMes: d.inicioMes ?? base.getUTCMonth() + 1,
    diaVencimento: d.diaVencimento ?? base.getUTCDate(),
    passoMeses: d.passoMeses ?? 1,
  };
  // A regra nova é sempre com fim (P4): termina após N ocorrências
  const erro = validarRegra(completa, { comFim: true });
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  // Sem o campo, a regra repete o da conta; escolhido, precisa ser da empresa (e o nome do favorecido vem do cadastro)
  let favorecidoNome: string | undefined;
  try {
    completa.contaBancariaId = (await contaBancariaParaGravar(d.contaBancariaId, empresaId, conta.contaBancariaId)).contaBancariaId;
    completa.categoriaId = (await categoriaParaGravar(d.categoriaId, empresaId, conta.categoriaId, "DESPESA")).categoriaId;
    completa.centroCustoId = (await centroCustoParaGravar(d.centroCustoId, empresaId, conta.centroCustoId)).centroCustoId;
    const fornecedor = await fornecedorParaGravar(d.fornecedorId, empresaId, conta.fornecedorId);
    const colaborador = await colaboradorParaGravar(d.tecnicoId, empresaId, conta.tecnicoId);
    completa.fornecedorId = fornecedor.fornecedorId;
    completa.tecnicoId = colaborador.tecnicoId;
    favorecidoNome = colaborador.nome ?? fornecedor.nome;
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  try {
    const { regra } = await tornarContaRecorrente(empresaId, id, { ...completa, favorecidoNome }, guard.session.user.id);
    return NextResponse.json({ ok: true, regra }, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
