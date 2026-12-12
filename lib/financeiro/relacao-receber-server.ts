/**
 * A Relação de contas a receber no servidor (PR 8): busca a lista com o MESMO filtro e a MESMA ordem da tela
 * (lib/financeiro/lista-receber-server), os nomes do filtro no cadastro da empresa e monta o modelo
 * (lib/financeiro/relacao-receber). A rota só desenha (relacao-receber-pdf) e devolve.
 */
import { prisma } from "@/lib/prisma";
import { consultaNaOrdemReceber, filtroListaReceber, naOrdemDaConsulta } from "@/lib/financeiro/lista-receber-server";
import { MAX_LINHAS_RELACAO, montarRelacao, textoDoFiltroReceber, type ContaDaRelacao, type ModeloRelacao } from "@/lib/financeiro/relacao-receber";
import { contasDoFiltro } from "@/lib/financeiro/lista-receber";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { formatarData } from "@/lib/utils";

type SP = Record<string, string | undefined>;

/** "10/12/2026 às 14:30", no relógio de Brasília */
export const geradoEmBR = (agora: Date) => formatarData(agora, "dd/MM/yyyy 'às' HH:mm");

export async function dadosDaRelacaoReceber(p: { empresaId: string; sp: SP; agora?: Date; max?: number }): Promise<ModeloRelacao> {
  const agora = p.agora ?? new Date();
  const { empresaId, sp } = p;
  const f = filtroListaReceber(empresaId, sp, agora);
  const max = p.max ?? MAX_LINHAS_RELACAO;
  const idsContas = (contasDoFiltro(sp.contas) ?? []).filter((id) => id !== CONTA_EM_BRANCO);

  const [noFiltro, consulta, empresa, categorias, cliente, centro, contasBancarias] = await Promise.all([
    prisma.contaReceber.count({ where: f.where }),
    consultaNaOrdemReceber(f, { skip: 0, take: max }, agora),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, logo: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    // Os nomes do filtro: só do cadastro da empresa (o id de outra empresa não mostra nada dela)
    sp.clienteId ? prisma.cliente.findFirst({ where: { id: sp.clienteId, empresaId }, select: { id: true, nome: true, nomeFantasia: true } }) : null,
    sp.centro ? prisma.centroCusto.findFirst({ where: { id: sp.centro, empresaId }, select: { id: true, nome: true } }) : null,
    idsContas.length ? prisma.contaBancaria.findMany({ where: { id: { in: idsContas }, empresaId }, select: { id: true, nome: true } }) : [],
  ]);
  const linhas = naOrdemDaConsulta(await prisma.contaReceber.findMany({
    where: consulta.where, orderBy: consulta.orderBy, skip: consulta.skip, take: consulta.take,
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorRecebido: true, dataVencimento: true,
      categoriaId: true, categoria: true, parcelaNumero: true, parcelaTotal: true, recorrenciaNumero: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      recorrencia: { select: { ocorrencias: true } },
      _count: { select: { rateios: true } },
    },
  }), consulta.ids);

  const contas: ContaDaRelacao[] = linhas.map((c) => ({
    numero: c.numero, descricao: c.descricao, cliente: c.cliente.nomeFantasia ?? c.cliente.nome, status: c.status,
    valor: Number(c.valor), valorRecebido: Number(c.valorRecebido), dataVencimento: c.dataVencimento,
    categoriaId: c.categoriaId, categoria: c.categoria, categoriasRateio: c._count.rateios,
    parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal, recorrenciaNumero: c.recorrenciaNumero, recorrenciaTotal: c.recorrencia?.ocorrencias ?? null,
  }));
  const filtro = textoDoFiltroReceber(sp, f.periodo.rotulo, {
    clientes: cliente ? [{ id: cliente.id, nome: cliente.nomeFantasia ?? cliente.nome }] : [],
    categorias, centros: centro ? [centro] : [], contas: contasBancarias,
  });
  const modelo = montarRelacao({
    contas, categorias, filtro, noFiltro, agora,
    empresa: empresa?.nome ?? "", geradoEm: geradoEmBR(agora),
  });
  // A logo vai no cabeçalho do PDF, como no Conta Azul
  return { ...modelo, logo: empresa?.logo ?? null };
}
