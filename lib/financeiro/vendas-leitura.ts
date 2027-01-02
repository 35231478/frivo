/**
 * LEITURA DIRETA das vendas (velocidade, cinco anos de dados): os relatórios de vendas leem todas as vendas do período
 * (perto de seis mil por ano numa empresa grande) e montar cada uma com fatura, orçamento, contrato, vendedor e baixas
 * pelo Prisma levava mais tempo do que a conta. O filtro continua o do Prisma; aqui vêm só as colunas dos ids achados.
 * A igualdade com a leitura do Prisma é provada em tests/unit/consultas-5-anos-pg.test.ts.
 */
import { Prisma } from "@prisma/client";
import { colunas, dosIds, naOrdem, reais } from "@/lib/leitura-direta";
import type { Db } from "@/lib/financeiro/movimentos-server";

/** O que a situação da venda usa: a conta e a soma das baixas que valem (sem baixa gravada, lista vazia) */
export interface ContaSituacao {
  id: string; valor: number; valorRecebido: number; valorPerda: number | null; status: string; dataVencimento: Date | null; renegociadaEmId: string | null; lancamentoId: string | null;
  /** A fatura da conta, ou a do lançamento que ela parcela (contaDeFatura) */
  medicaoId: string | null; projetoId: string | null; lancamento: { medicaoId: string | null; projetoId: string | null } | null;
  recebimentos: { valor: number; jurosMulta: number; desconto: number; tarifa: number }[];
}
type Pessoa = { id: string; nome: string } | null;
export interface VendaLida extends ContaSituacao {
  dataCompetencia: Date | null; criadoEm: Date; refAno: number | null; refMes: number | null; clienteId: string | null; descricao: string; projetoId: string | null;
  cliente: { nome: string; nomeFantasia: string | null } | null;
  medicao: { numero: string } | null; orcamento: { codigo: string } | null; contrato: { numero: string } | null;
  /** O da fatura, o do orçamento, o do contrato ou o do contrato da fatura, nesta ordem */
  vendedor: Pessoa;
}

const DA_SITUACAO = {
  id: "c.id", valor: reais("c.valor"), valorRecebido: reais("c.valor_recebido"), valorPerda: reais("c.valor_perda"), status: "c.status::text",
  dataVencimento: "c.data_vencimento", renegociadaEmId: "c.renegociada_em_id", lancamentoId: "c.lancamento_id",
  medicaoId: "c.medicao_id", lancamentoMedicaoId: "(SELECT l.medicao_id FROM contas_receber l WHERE l.id = c.lancamento_id)",
  projetoId: "c.projeto_id", lancamentoProjetoId: "(SELECT l.projeto_id FROM contas_receber l WHERE l.id = c.lancamento_id)",
  baixaValor: "b.valor", baixaJuros: "b.juros", baixaDesconto: "b.desconto", baixaTarifa: "b.tarifa",
};
type ColunasSituacao = Omit<ContaSituacao, "recebimentos" | "lancamento"> & { lancamentoMedicaoId: string | null; lancamentoProjetoId: string | null; baixaValor: number | null; baixaJuros: number; baixaDesconto: number; baixaTarifa: number };

const baixas = (empresaId: string, ids: readonly string[]) => Prisma.sql`
  LEFT JOIN (
    SELECT conta_receber_id, sum(valor)::float8 AS valor, sum(juros_multa)::float8 AS juros, sum(desconto)::float8 AS desconto, sum(tarifa)::float8 AS tarifa
      FROM conta_receber_recebimentos WHERE empresa_id = ${empresaId} AND estornado_em IS NULL AND ${dosIds(Prisma.sql`conta_receber_id`, ids)} GROUP BY conta_receber_id
  ) b ON b.conta_receber_id = c.id`;

const comBaixas = <T extends ColunasSituacao>({ baixaValor, baixaJuros, baixaDesconto, baixaTarifa, lancamentoMedicaoId, lancamentoProjetoId, ...c }: T) => ({
  ...c, lancamento: c.lancamentoId === null ? null : { medicaoId: lancamentoMedicaoId, projetoId: lancamentoProjetoId },
  recebimentos: baixaValor === null ? [] : [{ valor: baixaValor, jurosMulta: baixaJuros, desconto: baixaDesconto, tarifa: baixaTarifa }],
});

/** As contas com o que a situação usa, na ordem dos ids */
export async function lerSituacoes(empresaId: string, ids: readonly string[], db: Db): Promise<ContaSituacao[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<ColunasSituacao[]>`
    SELECT ${colunas(DA_SITUACAO)} FROM contas_receber c ${baixas(empresaId, ids)} WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`;
  return naOrdem(ids, linhas.map(comBaixas));
}

type ColunasVenda = ColunasSituacao & Omit<VendaLida, keyof ContaSituacao | "cliente" | "medicao" | "orcamento" | "contrato" | "vendedor"> & {
  clienteNome: string | null; clienteFantasia: string | null; medicaoNumero: string | null; orcamentoCodigo: string | null; contratoNumero: string | null;
  vendedorId: string | null; vendedorNome: string | null;
};

/** As vendas com o cliente, o documento de origem e o vendedor, na ordem dos ids */
export async function lerVendas(empresaId: string, ids: readonly string[], db: Db): Promise<VendaLida[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<ColunasVenda[]>`
    SELECT ${colunas({
      ...DA_SITUACAO, dataCompetencia: "c.data_competencia", criadoEm: "c.criado_em", refAno: "c.ref_ano", refMes: "c.ref_mes", clienteId: "c.cliente_id",
      descricao: "c.descricao", projetoId: "c.projeto_id", clienteNome: "k.nome", clienteFantasia: "k.nome_fantasia",
      medicaoNumero: "m.numero", orcamentoCodigo: "o.codigo", contratoNumero: "ct.numero", vendedorId: "v.id", vendedorNome: "v.nome",
    })}
      FROM contas_receber c ${baixas(empresaId, ids)}
      LEFT JOIN clientes k ON k.id = c.cliente_id
      LEFT JOIN medicoes m ON m.id = c.medicao_id
      LEFT JOIN orcamentos o ON o.id = c.orcamento_id
      LEFT JOIN contratos ct ON ct.id = c.contrato_id
      LEFT JOIN contratos mct ON mct.id = m.contrato_id
      LEFT JOIN usuarios v ON v.id = coalesce(m.vendedor_id, o.vendedor_id, ct.vendedor_id, mct.vendedor_id)
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`;
  return naOrdem(ids, linhas.map(({ clienteNome, clienteFantasia, medicaoNumero, orcamentoCodigo, contratoNumero, vendedorId, vendedorNome, ...c }) => ({
    ...comBaixas(c),
    cliente: clienteNome === null ? null : { nome: clienteNome, nomeFantasia: clienteFantasia },
    medicao: medicaoNumero === null ? null : { numero: medicaoNumero }, orcamento: orcamentoCodigo === null ? null : { codigo: orcamentoCodigo },
    contrato: contratoNumero === null ? null : { numero: contratoNumero },
    vendedor: vendedorId && vendedorNome !== null ? { id: vendedorId, nome: vendedorNome } : null,
  })));
}

export interface ItemDeFatura {
  id: string; medicaoId: string; orcamentoId: string | null; ordemServicoId: string | null; tipo: string; servicoId: string | null; produtoId: string | null; descricao: string; quantidade: number; valorTotal: number;
  servicoNome: string | null; produtoNome: string | null;
}
/** Os itens das faturas, na ordem de cada uma */
export const lerItensDasFaturas = (empresaId: string, medicaoIds: readonly string[], db: Db): Promise<ItemDeFatura[]> => db.$queryRaw<ItemDeFatura[]>`
  SELECT ${colunas({
    id: "i.id", medicaoId: "i.medicao_id", orcamentoId: "i.orcamento_id", ordemServicoId: "i.ordem_servico_id", tipo: "i.tipo::text", servicoId: "i.servico_id", produtoId: "i.produto_id", descricao: "i.descricao",
    quantidade: reais("i.quantidade"), valorTotal: reais("i.valor_total"), servicoNome: "s.nome", produtoNome: "p.nome",
  })}
    FROM medicao_itens i
    JOIN medicoes m ON m.id = i.medicao_id AND m.empresa_id = ${empresaId}
    LEFT JOIN servicos s ON s.id = i.servico_id
    LEFT JOIN produtos p ON p.id = i.produto_id
   WHERE ${dosIds(Prisma.sql`i.medicao_id`, medicaoIds)}
   ORDER BY i.ordem, i.id`;
