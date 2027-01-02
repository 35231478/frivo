import { NextRequest, NextResponse } from "next/server";
import { numeroNoConjunto, recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { serieDaConta } from "@/lib/financeiro/serie";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { idsDe } from "@/lib/leitura-direta";
import { receberDaPlanilha } from "@/lib/financeiro/planilha-contas-server";
import { paramsDe } from "@/lib/listagem";
import { cobrancaCombinada, statusVisualReceber } from "@/lib/financeiro-status";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { conjuntoCsv, dia, dinheiro, documentoCsv } from "@/lib/exportacao/arquivos";
import { consultaNaOrdemReceber, filtroListaReceber } from "@/lib/financeiro/lista-receber-server";
import { ROTULO_ORIGEM_FILTRO, origemFiltroDaConta } from "@/lib/financeiro/lista-receber";
import { parteDaContaReceber } from "@/lib/financeiro/rateio-parte";
import { origemComLink } from "@/lib/financeiro/conta-receber-gestao";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * As colunas da planilha. As de antes ficam no mesmo lugar (quem já importa a planilha não quebra); as que a lista
 * ganhou nos PRs 1 a 6 entram no fim (PR 8).
 */
const COLUNAS_CSV_RECEBER = [
  "Número", "Cliente", "CPF/CNPJ", "Descrição", "Categoria", "Vencimento", "Valor", "Situação", "Parcela", "Recebido", "Em aberto",
  "Previsão de recebimento", "Data do recebimento", "Forma de recebimento", "Conta de recebimento", "Competência",
  "Código de referência", "Centro de custo", "Rateio", "Origem", "Documento de origem", "Data do lançamento", "NSU",
] as const;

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
    // Os ids do filtro, na ordem da tela; as colunas da planilha vêm numa leitura só (planilha-contas-server)
    (consulta.ids ? Promise.resolve(consulta.ids) : idsDe(prisma.contaReceber.findMany({ where: f.where, orderBy: consulta.orderBy, select: { id: true } })))
      .then((ids) => receberDaPlanilha(empresaId, ids)),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);

  const linhas: string[][] = [[...COLUNAS_CSV_RECEBER]];
  const reais = dinheiro;
  const pct = (v: unknown) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  for (const c of contas) {
    const sv = statusVisualReceber(c.status, c.dataVencimento, agora, cobrancaCombinada(c));
    // Parcela: a origem é a do lançamento (a parcela não tem documento próprio)
    const o = c.lancamento ?? c;
    const temRateio = c.rateios.length >= 2;
    // Com filtro de categoria ou centro, a parte filtrada da conta, como na tela (a coluna Rateio leva os valores cheios)
    const v = { status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido), ...parteDaContaReceber(c, c.rateios, f.parte) };
    const centros = temRateio
      ? [...new Set(c.rateios.flatMap((r) => r.centros.map((x) => x.centroCusto.nome)))].join(", ")
      : c.centroCusto?.nome ?? "";
    const origem = origemFiltroDaConta({
      ...c, ehRenegociacao: c.temRenegociadas || !!c.lancamento?.temRenegociadas,
    });
    const documento = origemComLink({
      medicaoId: o.medicaoId, orcamentoId: o.orcamentoId, contratoId: o.contratoId, projetoId: o.projetoId ?? c.projetoId,
      medicaoNumero: o.medicaoNumero, medicaoAvulsa: o.medicaoAvulsa ?? false, orcamentoCodigo: o.orcamentoCodigo,
      contratoNumero: o.contratoNumero, projetoNumero: o.projetoNumero ?? c.projetoNumero,
      projetoMedicaoId: o.projetoMedicaoId, projetoMedicaoNumero: o.projetoMedicaoNumero, projetoRetencao: o.projetoRetencao,
    });
    linhas.push([
      c.numero,
      c.cliente ? nomeDoCliente(c.cliente) : "",
      documentoCsv(c.clienteCnpj ?? c.cliente?.cpfCnpj ?? null),
      c.descricao,
      categoriaDaConta({ categoriaId: c.categoriaId, categoria: c.categoria }, categorias)?.nome ?? "",
      dia(c.dataVencimento),
      reais(v.valor),
      sv.label,
      // A parcela ("2/3"), a ocorrência da repetição ("5/12") ou a cobrança do contrato ("7/12"; sem fim, "7")
      conjuntoCsv(numeroNoConjunto(serieDaConta(c))),
      reais(recebidoDaConta(v)),
      reais(saldoDaConta(v)),
      // PR 8: as colunas que a lista ganhou (PRs 1 a 6)
      dia(c.previsaoRecebimento),
      dia(c.dataRecebimento),
      c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : "",
      // A conta do cadastro; a conta antiga, só com o texto do banco, mostra o texto
      c.contaBancaria?.nome ?? c.banco ?? "",
      dia(c.dataCompetencia),
      c.codigoReferencia ?? "",
      centros,
      // Rateio: cada categoria com o valor e o percentual ("Serviços: 600,00 (60%); Peças: 400,00 (40%)")
      temRateio ? c.rateios.map((r) => `${r.categoria.nome}: ${reais(Number(r.valor))} (${pct(r.percentual)})`).join("; ") : "",
      ROTULO_ORIGEM_FILTRO[origem],
      documento?.rotulo ?? "",
      dia(c.criadoEm),
      c.nsu ?? "",
    ]);
  }
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(session.user!, "Contas a receber", { linhas: contas.length, formato: "csv" });
  return new NextResponse(corpoDoTexto("﻿" + csv), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contas-a-receber.csv"',
    },
  });
}
