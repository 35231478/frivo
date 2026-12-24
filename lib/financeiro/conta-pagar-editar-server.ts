/**
 * Os dados do "Editar lançamento" da despesa (ContaDoEditar), num lugar só: a página
 * /financeiro/contas-pagar/[id]/editar e o painel empilhado do detalhe (PR E, GET /api/contas-pagar/[id]/editar)
 * abrem o MESMO formulário (EditarDespesa) com os mesmos dados e as mesmas travas.
 */
import { prisma } from "@/lib/prisma";
import { chaveDoDestino } from "@/lib/financeiro/chave-pix";
import { pode, type Permissoes } from "@/lib/permissoes";
import { chaveDiaCivil } from "@/lib/fuso";
import type { ContaDoEditar } from "@/components/financeiro/lancamento/editar-despesa";
import { MSG_VALOR_DESPESA_CAMPO, ehPagaPorInteiro, motivoNaoAbrirEditarPagar, temDespesaDeCampo } from "@/lib/cadastros/regras-arquivar";
import { lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { regraSemFim } from "@/lib/financeiro/conta-pagar-recorrencia";
import { aceitaObraNoEditar, contraparteDaConta, motivoContraparteTravada, ehReembolsoDeCampo } from "@/lib/financeiro/lancamento";
import { mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";
import { temModulo } from "@/lib/modulos/servidor";

/** A data civil (AAAA-MM-DD) ou null */
const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);

export type ResultadoEditarPagar =
  | { conta: ContaDoEditar; titulo: string; subtitulo: string | null }
  /** Não é da empresa ou não existe */
  | { erro: "nao-encontrada" }
  /** Cancelada: encerrada (a rota PUT também recusa). A paga abre com a categoria, a competência e o centro de custo */
  | { erro: "fechada"; motivo: string };

/** A despesa pronta para o Editar, ou por que não abre */
export async function dadosDoEditarPagar(empresaId: string, id: string, quem: { permissoes?: Permissoes | null; role?: string }): Promise<ResultadoEditarPagar> {
  const conta = await prisma.contaPagar.findFirst({
    where: { id, empresaId },
    include: {
      tecnico: { select: { id: true, nome: true } },
      categoriaFinanceira: { select: { nome: true } },
      centroCusto: { select: { nome: true } },
      despesaCampo: { select: { id: true, pagamento: true } },
      _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
    },
  });
  if (!conta) return { erro: "nao-encontrada" };
  const fechada = motivoNaoAbrirEditarPagar(conta);
  if (fechada) return { erro: "fechada", motivo: fechada };

  // A regra antiga sem fim pede o término no "esta e as próximas" (P4, sempre com fim)
  const [regra, rateio, comProjetos, fechados] = await Promise.all([
    conta.recorrenciaId
      ? prisma.contaPagarRecorrencia.findFirst({ where: { id: conta.recorrenciaId, empresaId }, select: { fimAno: true, fimMes: true, ocorrencias: true } })
      : null,
    lerRateioPagar(prisma, conta.id),
    temModulo(empresaId, "projetos"),
    mesFechadoDasContas(empresaId, "pagar", [conta.id]),
  ]);
  const travada = motivoContraparteTravada({
    notaCompraId: conta.notaCompraId, reembolsoTipo: conta.reembolsoTipo,
    deDespesaCampo: ehReembolsoDeCampo(conta), deComissao: conta._count.fechamentoLinhas > 0,
  });

  return {
    titulo: conta.lancamentoId && conta.parcelaNumero ? `Editar parcela ${conta.parcelaNumero}/${conta.parcelaTotal ?? "?"}` : "Editar lançamento",
    subtitulo: conta.tecnico?.nome ?? conta.fornecedor ?? null,
    conta: {
      id: conta.id, numero: conta.numero,
      contraparteId: contraparteDaConta(conta),
      // A despesa de campo paga pela empresa nasce com "Despesa de campo — colaborador" no favorecido: não é um
      // fornecedor antigo sem cadastro, então sem o aviso "Sem cadastro"
      fornecedorTexto: !conta.fornecedorId && !conta.tecnicoId && conta.fornecedor && !conta.despesaCampo ? conta.fornecedor : null,
      fornecedorCnpj: conta.fornecedorCnpj,
      colaborador: conta.tecnico ? { id: conta.tecnico.id, nome: conta.tecnico.nome } : null,
      descricao: conta.descricao,
      valorTotal: Number(conta.valorTotal), valorPago: Number(conta.valorPago),
      dataVencimento: dia(conta.dataVencimento), dataCompetencia: dia(conta.dataCompetencia), previsaoPagamento: dia(conta.previsaoPagamento),
      formaPagamento: conta.formaPagamento, contaBancariaId: conta.contaBancariaId,
      categoriaId: conta.categoriaId, categoriaNome: conta.categoriaFinanceira?.nome ?? null,
      centroCustoId: conta.centroCustoId, centroCustoNome: conta.centroCusto?.nome ?? null, codigoReferencia: conta.codigoReferencia,
      observacao: conta.observacao, linhaDigitavel: conta.linhaDigitavel, ...(!conta.reembolsoTipo && { chavePix: chaveDoDestino(conta.pagamentoDestino) }), projetoId: conta.projetoId,
      rateio,
      recorrenciaId: conta.recorrenciaId,
      recorrenciaSemFim: !!regra && regraSemFim(regra),
      contraparteTravada: travada, valorTravado: temDespesaDeCampo(conta) ? MSG_VALOR_DESPESA_CAMPO : null,
      aceitaObra: aceitaObraNoEditar(conta, comProjetos, pode(quem.permissoes ?? null, "projetos", "visualizar", quem.role)),
      paga: ehPagaPorInteiro(conta),
      mesFechado: fechados.get(conta.id) ?? null,
    },
  };
}
