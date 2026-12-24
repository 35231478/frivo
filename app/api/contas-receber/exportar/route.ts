import { NextRequest, NextResponse } from "next/server";
import { numeroNoConjunto, recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { serieDaConta } from "@/lib/financeiro/serie";
import type { Prisma } from "@prisma/client";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { lerNaOrdem } from "@/lib/exportacao/lista-inteira";
import { paramsDe } from "@/lib/listagem";
import { statusVisualReceber } from "@/lib/financeiro-status";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { formatarData, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { conjuntoCsv, dinheiro, documentoCsv } from "@/lib/exportacao/arquivos";
import { consultaNaOrdemReceber, filtroListaReceber } from "@/lib/financeiro/lista-receber-server";
import { ROTULO_ORIGEM_FILTRO, origemFiltroDaConta } from "@/lib/financeiro/lista-receber";
import { parteDaContaReceber } from "@/lib/financeiro/rateio-parte";
import { origemComLink } from "@/lib/financeiro/conta-receber-gestao";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

/**
 * As colunas da planilha. As de antes ficam no mesmo lugar (quem já importa a planilha não quebra); as que a lista
 * ganhou nos PRs 1 a 6 entram no fim (PR 8).
 */
const COLUNAS_CSV_RECEBER = [
  "Número", "Cliente", "CPF/CNPJ", "Descrição", "Categoria", "Vencimento", "Valor", "Situação", "Parcela", "Recebido", "Em aberto",
  "Previsão de recebimento", "Data do recebimento", "Forma de recebimento", "Conta de recebimento", "Competência",
  "Código de referência", "Centro de custo", "Rateio", "Origem", "Documento de origem", "Data do lançamento", "NSU",
] as const;

/** Os documentos de origem (o da conta ou, na parcela, o do lançamento): as relações; os ids vêm com a conta */
const RELACOES_ORIGEM = {
  medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } },
  // Número da parcela (18/12): a vigência dá o "7/12" da cobrança do contrato
  contrato: { select: { numero: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
  projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } }, _count: { select: { renegociadas: true } },
} as const;
const DOCUMENTOS = {
  medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, projetoMedicaoId: true, projetoRetencao: true, ...RELACOES_ORIGEM,
} as const;

/** O que cada linha da planilha lê da conta */
const INCLUDE = {
  cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
  recorrencia: { select: { ocorrencias: true } },
  contaBancaria: { select: { nome: true } },
  centroCusto: { select: { nome: true } },
  rateios: {
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true } }, centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } } },
  },
  ...RELACOES_ORIGEM,
  lancamento: { select: DOCUMENTOS },
} satisfies Prisma.ContaReceberInclude;

/**
 * UX-4 (E4): exporta o FILTRO da tela de Contas a Receber, não só a página visível. PR 8: o filtro e a ORDEM são os da
 * tela (lib/financeiro/lista-receber-server), os mesmos da Relação de contas a receber.
 * GET /api/contas-receber/exportar?mes=|de=&ate=|periodo=todos&q=&status=&card=&…&ordem=&dir=
 */
export async function GET(req: NextRequest) {
  // Caçada do financeiro FI-2: a mesma guarda da tela, com o módulo (antes, com o Financeiro desligado o CSV saía)
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const session = guard.session;
  const empresaId = session.user!.empresaId;

  const sp = paramsDe(new URL(req.url).searchParams) as Record<string, string | undefined>;
  // O mesmo filtro (período pelo vencimento, card, busca, Conta, Mais filtros) e a mesma ordem da tela
  const agora = new Date();
  const f = await filtroListaReceber(empresaId, sp, agora);
  const consulta = await consultaNaOrdemReceber(f, { skip: 0, take: Infinity }, agora);

  const [contas, categorias] = await Promise.all([
    lerNaOrdem(
      consulta.ids,
      (janela) => prisma.contaReceber.findMany({ where: f.where, orderBy: consulta.orderBy, ...janela, include: INCLUDE }),
      (ids) => prisma.contaReceber.findMany({ where: { empresaId, id: { in: ids } }, include: INCLUDE }),
    ),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);

  const linhas: string[][] = [[...COLUNAS_CSV_RECEBER]];
  const reais = dinheiro;
  const data = (d: Date | null) => (d ? formatarData(d) : "");
  const pct = (v: unknown) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  for (const c of contas) {
    const sv = statusVisualReceber(c.status, c.dataVencimento);
    // Parcela: a origem é a do lançamento (a parcela não tem documento próprio)
    const o = c.lancamento ?? c;
    const temRateio = c.rateios.length >= 2;
    // Com filtro de categoria ou centro, a parte filtrada da conta, como na tela (a coluna Rateio leva os valores cheios)
    const v = { status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido), ...parteDaContaReceber(c, c.rateios, f.parte) };
    const centros = temRateio
      ? [...new Set(c.rateios.flatMap((r) => r.centros.map((x) => x.centroCusto.nome)))].join(", ")
      : c.centroCusto?.nome ?? "";
    const origem = origemFiltroDaConta({
      ...c, medicaoAvulsa: c.medicao?.avulsa,
      ehRenegociacao: c._count.renegociadas > 0 || (c.lancamento?._count.renegociadas ?? 0) > 0,
      lancamento: c.lancamento ? { ...c.lancamento, medicaoAvulsa: c.lancamento.medicao?.avulsa } : null,
    });
    const documento = origemComLink({
      medicaoId: o.medicaoId, orcamentoId: o.orcamentoId, contratoId: o.contratoId, projetoId: o.projetoId ?? c.projetoId,
      medicaoNumero: o.medicao?.numero ?? null, medicaoAvulsa: o.medicao?.avulsa ?? false, orcamentoCodigo: o.orcamento?.codigo ?? null,
      contratoNumero: o.contrato?.numero ?? null, projetoNumero: o.projeto?.numero ?? c.projeto?.numero ?? null,
      projetoMedicaoId: o.projetoMedicaoId, projetoMedicaoNumero: o.projetoMedicao?.numero ?? null, projetoRetencao: o.projetoRetencao,
    });
    linhas.push([
      c.numero,
      c.cliente ? nomeDoCliente(c.cliente) : "",
      documentoCsv(c.clienteCnpj ?? c.cliente?.cpfCnpj ?? null),
      c.descricao,
      categoriaDaConta({ categoriaId: c.categoriaId, categoria: c.categoria }, categorias)?.nome ?? "",
      data(c.dataVencimento),
      reais(v.valor),
      sv.label,
      // A parcela ("2/3"), a ocorrência da repetição ("5/12") ou a cobrança do contrato ("7/12"; sem fim, "7")
      conjuntoCsv(numeroNoConjunto(serieDaConta(c))),
      reais(recebidoDaConta(v)),
      reais(saldoDaConta(v)),
      // PR 8: as colunas que a lista ganhou (PRs 1 a 6)
      data(c.previsaoRecebimento),
      data(c.dataRecebimento),
      c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : "",
      // A conta do cadastro; a conta antiga, só com o texto do banco, mostra o texto
      c.contaBancaria?.nome ?? c.banco ?? "",
      data(c.dataCompetencia),
      c.codigoReferencia ?? "",
      centros,
      // Rateio: cada categoria com o valor e o percentual ("Serviços: 600,00 (60%); Peças: 400,00 (40%)")
      temRateio ? c.rateios.map((r) => `${r.categoria.nome}: ${reais(Number(r.valor))} (${pct(r.percentual)})`).join("; ") : "",
      ROTULO_ORIGEM_FILTRO[origem],
      documento?.rotulo ?? "",
      formatarData(c.criadoEm),
      c.nsu ?? "",
    ]);
  }
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(session.user!, "Contas a receber", { linhas: contas.length, formato: "csv" });
  return new NextResponse("﻿" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contas-a-receber.csv"',
    },
  });
}
