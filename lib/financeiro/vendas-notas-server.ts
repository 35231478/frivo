/**
 * O que a venda tem além do valor (Relatórios › Vendas; Conta Azul, linhas 168 a 170): a nota fiscal e a situação dela,
 * a cidade do cliente, o tipo de negociação e o desconto do documento.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dosIds } from "@/lib/leitura-direta";
import type { Db } from "@/lib/financeiro/movimentos-server";
import type { Venda } from "@/lib/financeiro/vendas-relatorios";
import { LABEL_STATUS_NFE, type StatusNfe } from "@/lib/nfe/nota-nfe";

export interface DetalheVenda { nota: string | null; notaSituacao: string | null; cidade: string | null; negociacao: string; desconto: number }

/** A nota que vale: a emitida; sem ela, a última tentativa. A de teste (homologação) não conta */
function notaDaVenda(todas: readonly NotaLida[], antiga: string | null): Pick<DetalheVenda, "nota" | "notaSituacao"> {
  const notas = todas.filter((n) => n.ambiente === "PRODUCAO")
    .sort((a, b) => Number(b.status === "CONCLUIDO") - Number(a.status === "CONCLUIDO") || b.criadoEm.getTime() - a.criadoEm.getTime());
  const emitidas = notas.filter((n) => n.status === "CONCLUIDO" && n.numero !== null);
  if (emitidas.length) return { nota: emitidas.map((n) => n.numero).join(", "), notaSituacao: LABEL_STATUS_NFE.CONCLUIDO };
  const n = notas[0];
  // A nota emitida fora do Frivo, com o número anotado na fatura
  if (antiga && (!n || n.status !== "CANCELADO")) return { nota: antiga, notaSituacao: "Informada" };
  if (!n) return { nota: null, notaSituacao: null };
  return { nota: n.numero, notaSituacao: LABEL_STATUS_NFE[n.status as StatusNfe] ?? "Falha na emissão" };
}

interface NotaLida { numero: string | null; status: string; ambiente: string; criadoEm: Date }
interface ContaDaVenda {
  id: string; projetoId: string | null; contratoId: string | null; cidade: string | null; estado: string | null;
  medicaoId: string | null; medicaoTotal: number | null; medicaoLiquido: number | null; medicaoContratoId: string | null; nfNumero: string | null; temOrcamento: boolean; temOs: boolean;
  orcamentoId: string | null; orcamentoDesconto: number | null; orcamentoTotal: number | null;
}

/** As notas de cada venda: as da própria conta e as do documento dela (a fatura ou o orçamento), sem repetir a nota */
async function notasDasContas(empresaId: string, ids: readonly string[], tipo: "servico" | "produto", db: Db): Promise<Map<string, NotaLida[]>> {
  const [tabela, documento] = tipo === "servico" ? [Prisma.sql`notas_fiscais`, Prisma.sql`medicao_id`] : [Prisma.sql`notas_fiscais_produto`, Prisma.sql`orcamento_id`];
  const linhas = await db.$queryRaw<(NotaLida & { conta: string })[]>`
    WITH c AS (SELECT id, ${documento} AS doc FROM contas_receber WHERE empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`id`, ids)})
    SELECT x.conta, n.numero::text AS numero, n.status::text AS status, n.ambiente::text AS ambiente, n.criado_em AS "criadoEm"
      FROM (SELECT c.id AS conta, n.id AS nota FROM c JOIN ${tabela} n ON n.conta_receber_id = c.id
            UNION SELECT c.id, n.id FROM c JOIN ${tabela} n ON n.${documento} = c.doc) x
      JOIN ${tabela} n ON n.id = x.nota
     ORDER BY n.criado_em, n.id`;
  const out = new Map<string, NotaLida[]>();
  for (const { conta, ...n } of linhas) { const da = out.get(conta); if (da) da.push(n); else out.set(conta, [n]); }
  return out;
}

/**
 * O que a venda tem além do valor: a nota, a cidade do cliente, o tipo de negociação e o desconto. Lido direto do banco
 * (lib/leitura-direta): com 5 anos de vendas são dezenas de milhares de contas.
 */
export async function detalhesDasVendas(empresaId: string, vendas: readonly Venda[], db: Db = prisma): Promise<Map<string, DetalheVenda>> {
  if (!vendas.length) return new Map();
  const ids = [...new Set(vendas.map((v) => v.contaId))];
  const [contas, servico, produto] = await Promise.all([
    db.$queryRaw<ContaDaVenda[]>`
      SELECT c.id, c.projeto_id AS "projetoId", c.contrato_id AS "contratoId", k.cidade, k.estado,
             m.id AS "medicaoId", m.valor_total::float8 AS "medicaoTotal", m.valor_liquido::float8 AS "medicaoLiquido", m.contrato_id AS "medicaoContratoId", m.nf_numero AS "nfNumero",
             EXISTS (SELECT 1 FROM medicao_itens i WHERE i.medicao_id = m.id AND i.orcamento_id IS NOT NULL) AS "temOrcamento",
             EXISTS (SELECT 1 FROM medicao_itens i WHERE i.medicao_id = m.id AND i.ordem_servico_id IS NOT NULL) AS "temOs",
             o.id AS "orcamentoId", o.desconto::float8 AS "orcamentoDesconto", o.total_geral::float8 AS "orcamentoTotal"
        FROM contas_receber c
        LEFT JOIN clientes k ON k.id = c.cliente_id
        LEFT JOIN medicoes m ON m.id = c.medicao_id
        LEFT JOIN orcamentos o ON o.id = c.orcamento_id
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    notasDasContas(empresaId, ids, "servico", db),
    notasDasContas(empresaId, ids, "produto", db),
  ]);
  const valor = new Map(vendas.map((v) => [v.contaId, v.valor]));
  return new Map(contas.map((c) => {
    // O desconto do documento, na parte que esta conta cobra dele
    const [total, desconto] = c.medicaoId ? [c.medicaoLiquido ?? 0, (c.medicaoTotal ?? 0) - (c.medicaoLiquido ?? 0)] : c.orcamentoId ? [c.orcamentoTotal ?? 0, c.orcamentoDesconto ?? 0] : [0, 0];
    const parte = total > 0 ? Math.min(1, (valor.get(c.id) ?? 0) / total) : 0;
    const negociacao = c.medicaoContratoId || c.contratoId ? "Contrato"
      : c.orcamentoId || c.temOrcamento ? "Orçamento"
        : c.temOs ? "Ordem de serviço" : c.projetoId ? "Obra" : "Avulsa";
    return [c.id, {
      ...notaDaVenda([...(servico.get(c.id) ?? []), ...(produto.get(c.id) ?? [])], c.nfNumero),
      cidade: c.cidade ? `${c.cidade}${c.estado ? `/${c.estado}` : ""}` : null,
      negociacao, desconto: desconto > 0 ? Math.round(desconto * (parte >= 0.995 ? 1 : parte) * 100) / 100 : 0,
    }];
  }));
}
