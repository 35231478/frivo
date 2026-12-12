/**
 * A Relação de contas a pagar no servidor (P8): busca a lista com o MESMO filtro e a MESMA ordem da tela
 * (lib/financeiro/lista-pagar-server), os nomes do filtro no cadastro da empresa e monta o modelo
 * (lib/financeiro/relacao-pagar). A rota só desenha (relacao-receber-pdf, o mesmo desenho) e devolve.
 */
import { prisma } from "@/lib/prisma";
import { consultaNaOrdemPagar, filtroListaPagar, naOrdemDaConsulta } from "@/lib/financeiro/lista-pagar-server";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { montarRelacaoPagar, textoDoFiltroPagar, type ContaPagarDaRelacao } from "@/lib/financeiro/relacao-pagar";
import { MAX_LINHAS_RELACAO, type ModeloRelacao } from "@/lib/financeiro/relacao-receber";
import { geradoEmBR } from "@/lib/financeiro/relacao-receber-server";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { contasDoFiltro } from "@/lib/financeiro/lista-receber";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";

type SP = Record<string, string | undefined>;

export async function dadosDaRelacaoPagar(p: { empresaId: string; sp: SP; agora?: Date; max?: number }): Promise<ModeloRelacao> {
  const agora = p.agora ?? new Date();
  const { empresaId, sp } = p;
  const f = await filtroListaPagar(empresaId, sp, agora);
  const max = p.max ?? MAX_LINHAS_RELACAO;
  const idsContas = (contasDoFiltro(sp.contas) ?? []).filter((id) => id !== CONTA_EM_BRANCO);

  const [noFiltro, consulta, empresa, categorias, fornecedor, centro, contasBancarias] = await Promise.all([
    prisma.contaPagar.count({ where: f.where }),
    consultaNaOrdemPagar(f, { skip: 0, take: max }, agora),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, logo: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    // Os nomes do filtro: só do cadastro da empresa (o id de outra empresa não mostra nada dela)
    sp.fornecedorId ? prisma.fornecedor.findFirst({ where: { id: sp.fornecedorId, empresaId }, select: { id: true, nome: true } }) : null,
    sp.centro ? prisma.centroCusto.findFirst({ where: { id: sp.centro, empresaId }, select: { id: true, nome: true } }) : null,
    idsContas.length ? prisma.contaBancaria.findMany({ where: { id: { in: idsContas }, empresaId }, select: { id: true, nome: true } }) : [],
  ]);
  const linhas = naOrdemDaConsulta(await prisma.contaPagar.findMany({
    where: consulta.where, orderBy: consulta.orderBy, skip: consulta.skip, take: consulta.take,
    select: {
      id: true, numero: true, descricao: true, status: true, valorTotal: true, valorPago: true, saldoRestante: true,
      dataVencimento: true, agendadoEm: true, categoriaId: true, parcelaNumero: true, parcelaTotal: true, recorrenciaId: true,
      fornecedorId: true, fornecedor: true, fornecedorCnpj: true, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
      _count: { select: { rateios: true } },
    },
  }), consulta.ids);
  // O "5/12" da repetição, como a lista
  const repeticao = await numerosDaRepeticao(empresaId, linhas);

  const contas: ContaPagarDaRelacao[] = linhas.map((c) => ({
    numero: c.numero, descricao: c.descricao, fornecedor: fornecedorDaConta(c).nome, status: c.status,
    valorTotal: Number(c.valorTotal), valorPago: Number(c.valorPago), saldoRestante: Number(c.saldoRestante),
    dataVencimento: c.dataVencimento, agendadoEm: c.agendadoEm, categoriaId: c.categoriaId, categoriasRateio: c._count.rateios,
    parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal,
    recorrenciaNumero: repeticao.get(c.id)?.numero ?? null, recorrenciaTotal: repeticao.get(c.id)?.total ?? null,
  }));
  const filtro = textoDoFiltroPagar(sp, f.periodo.rotulo, {
    fornecedores: fornecedor ? [fornecedor] : [], categorias, centros: centro ? [centro] : [], contas: contasBancarias,
  });
  const modelo = montarRelacaoPagar({
    contas, categorias, filtro, noFiltro, agora,
    empresa: empresa?.nome ?? "", geradoEm: geradoEmBR(agora),
  });
  // A logo vai no cabeçalho do PDF, como no Conta Azul
  return { ...modelo, logo: empresa?.logo ?? null };
}
