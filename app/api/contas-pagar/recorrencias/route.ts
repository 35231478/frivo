import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, fornecedorParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { validarRegra } from "@/lib/financeiro/conta-pagar-recorrencia";
import { criarRecorrencia, ErroRecorrencia } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { recorrenciaSchema } from "@/lib/validations";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { temRateio } from "@/lib/financeiro/rateio";
import { ErroRateio, rateioSchema, type RateioConferido } from "@/lib/financeiro/rateio-receber-server";
import { conferirRateioDespesa } from "@/lib/financeiro/rateio-pagar-server";
import { ehRepeticaoDeFolha, recusaVirarFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";

/** A regra com o rateio que cada ocorrência repete (P4) */
const schema = recorrenciaSchema.extend({ rateio: rateioSchema.optional().nullable() });

/**
 * DESPESAS RECORRENTES (contas a pagar) — a lista das regras e a criação.
 * Mexer em despesa recorrente é mexer em dinheiro: exige "Financeiro › Fluxo de caixa", a mesma
 * permissão de criar e editar conta a pagar.
 */

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const situacao = req.nextUrl.searchParams.get("situacao");

  const regras = await prisma.contaPagarRecorrencia.findMany({
    where: { empresaId: guard.session.user.empresaId, ...(situacao ? { situacao } : {}) },
    include: {
      categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } },
      centroCusto: { select: { id: true, nome: true, ativo: true } },
      fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
      tecnico: { select: { id: true, nome: true, ativo: true } },
      _count: { select: { contas: true } },
    },
    orderBy: [{ situacao: "asc" }, { descricao: "asc" }],
    take: 300,
  });
  if (!semFolhaPara(guard.session.user)) return NextResponse.json(regras);
  const deFolha = await ehRepeticaoDeFolha(guard.session.user.empresaId);
  return NextResponse.json(regras.filter((r) => !deFolha(r)));
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const d = parsed.data;
  const folha = await recusaVirarFolha(guard.session.user, d);
  if (folha) return folha;

  // Sempre com fim (P4): a regra nova termina após N ocorrências. O fornecedor é opcional, como na Nova despesa
  const erro = validarRegra(d, { comFim: true });
  if (erro) return NextResponse.json({ erro }, { status: 400 });

  // Com rateio, a categoria e o centro da regra são os da maior linha; cada ocorrência repete as linhas
  let rateio: RateioConferido | null = null;
  try {
    if (temRateio(d.rateio)) rateio = await conferirRateioDespesa(empresaId, d.valor, d.rateio!);
  } catch (e) {
    if (e instanceof ErroRateio) return erroNoCampo("rateio", e.message);
    throw e;
  }

  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>> | null = null;
  let contaPagamento: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try {
    [categoria, centro, contaPagamento] = await Promise.all([
      categoriaParaGravar(rateio ? rateio.categoriaId : d.categoriaId, empresaId, null, "DESPESA"),
      centroCustoParaGravar(rateio ? rateio.centroCustoId : d.centroCustoId, empresaId),
      // Conta de pagamento das ocorrências: sem o campo, a conta padrão; "" ou null = nenhuma
      contaBancariaParaGravar(d.contaBancariaId === undefined ? await contaPadraoDaEmpresa(empresaId) : d.contaBancariaId, empresaId),
    ]);
    if (d.fornecedorId) fornecedor = await fornecedorParaGravar(d.fornecedorId, empresaId);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  let favorecidoNome = fornecedor?.nome ?? "";
  if (d.tecnicoId) {
    const colaborador = await prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId }, select: { nome: true } });
    if (!colaborador) return NextResponse.json({ erro: "Colaborador não encontrado nesta empresa. Atualize a página." }, { status: 400 });
    favorecidoNome = colaborador.nome;
  }

  try {
    const { regra, contas } = await criarRecorrencia(empresaId, {
      ...d,
      favorecidoNome,
      fornecedorId: fornecedor?.fornecedorId ?? null,
      categoriaId: categoria.categoriaId ?? null,
      centroCustoId: centro.centroCustoId ?? null,
      contaBancariaId: contaPagamento.contaBancariaId ?? null,
      rateio: rateio?.linhas ?? null,
    }, guard.session.user.id);
    return NextResponse.json({ ...regra, contasGeradas: contas }, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
