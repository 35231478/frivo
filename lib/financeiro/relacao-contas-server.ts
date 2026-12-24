/**
 * A Relação de contas a receber/pagar no servidor (regras em relacao-contas.ts): busca as parcelas do mês, só da
 * empresa, pelo "Filtrar período por" do CA:
 *  - Vencimento (caixa): as contas com vencimento no mês;
 *  - Competência: as contas com competência no mês (sem competência, vale o vencimento, como a Visão de competência);
 *  - Baixa (pago/recebido): o que foi pago ou recebido no mês, uma linha por conta e dia da baixa (as mesmas baixas do
 *    fluxo de caixa: estorno e conta cancelada ficam fora). O em aberto e a perda da conta vão na linha da última baixa
 *    dela no mês, para não contar duas vezes.
 * Ficam fora: a conta cancelada, a excluída e o lançamento parcelado do receber (as cobranças são as parcelas).
 * Cada parcela leva a origem (as regras do filtro das listas e do Extrato), as categorias e os centros de custo (o
 * principal e os do rateio): os chips filtram por eles, e a lista de cada chip são os valores do mês.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR, periodoDiaCivil } from "@/lib/fuso";
import { lerPeriodo } from "@/lib/periodo";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { valorAPagar } from "@/lib/financeiro/lista-pagar";
import { FORNECEDOR_DA_CONTA, fontesDoRealizado } from "@/lib/financeiro/movimentos-server";
import { hrefContaPagar, movimentosRealizados } from "@/lib/financeiro/movimentos";
import { recebidoDaConta, resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import {
  diasDoMes, filtrarNiveis, filtrarParcelas, ladosDaUrl, montarRelacao, opcoesDosChips, opcoesDosNiveis,
  type Lado, type OpcaoChip, type OpcoesChips, type ParamsRelacao, type ParcelaRelacao, type Relacao,
} from "@/lib/financeiro/relacao-contas";
import { temRateio } from "@/lib/financeiro/rateio";
import { posicoesNoRateio } from "@/lib/financeiro/rateio-posicao-server";
import { linhasDoRateio, SELECT_RATEIO_PARTE, type RateioDoBanco } from "@/lib/financeiro/rateio-parte";
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import {
  contasDeVeiculo, origemDaContaPagar, origemDaContaReceber, SELECT_ORIGEM_PAGAR, SELECT_ORIGEM_RECEBER,
} from "@/lib/financeiro/extrato-lancamento-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import type { NomesDasPilulas } from "@/lib/financeiro/pilulas-parcelas";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { juntarFolhaDaRelacao, ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/** A categoria e o centro de custo da conta, e os do rateio (os chips Categoria e Centro de custo) */
const CLASSIFICACAO = {
  categoriaId: true, centroCustoId: true, contaBancariaId: true, rateios: SELECT_RATEIO_PARTE,
} as const;
const SELECT_RECEBER = {
  id: true, descricao: true, status: true, valor: true, valorRecebido: true, valorPerda: true,
  dataVencimento: true, dataCompetencia: true, categoria: true, ...CLASSIFICACAO, ...SELECT_ORIGEM_RECEBER,
  // Número da parcela (18/12): o "2/3" na frente da descrição, como nas listas
  ...SELECT_SERIE_RECEBER,
  clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } },
  recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, tarifa: true } },
} as const;
const SELECT_PAGAR = {
  id: true, descricao: true, status: true, valorPago: true, saldoRestante: true,
  dataVencimento: true, dataCompetencia: true, ...FORNECEDOR_DA_CONTA, ...CLASSIFICACAO, ...SELECT_ORIGEM_PAGAR,
  parcelaNumero: true, parcelaTotal: true,
  pagamentos: { where: PAGAMENTO_VALENDO, select: { valor: true } },
} as const;

type Classificacao = {
  categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null;
  rateios: RateioDoBanco[];
};
type ContaReceberRel = {
  id: string; descricao: string; status: string; valor: unknown; valorRecebido: unknown; valorPerda: unknown;
  dataVencimento: Date | null; dataCompetencia: Date | null; clienteId: string | null; cliente: { nome: string; nomeFantasia: string | null } | null;
  recebimentos: { valor: unknown; jurosMulta: unknown; desconto: unknown; tarifa: unknown }[]; categoria: string | null;
} & ContaDaSerie & Classificacao & Parameters<typeof origemDaContaReceber>[0];
type ContaPagarRel = {
  id: string; descricao: string; status: string; valorPago: unknown; saldoRestante: unknown;
  dataVencimento: Date | null; dataCompetencia: Date | null; pagamentos: { valor: unknown }[];
  parcelaNumero: number | null; parcelaTotal: number | null;
} & Parameters<typeof fornecedorDaConta>[0] & Classificacao & Parameters<typeof origemDaContaPagar>[0];

/** O cadastro da empresa que a parcela consulta: as categorias (a conta antiga só com o nome) e as contas de veículo */
interface Contexto {
  categorias: CategoriaFinanceiraOpcao[]; deVeiculo: Set<string>;
  /** O "5/12" das despesas repetidas (o mesmo cálculo da lista do contas a pagar) */
  repeticao: Map<string, { numero: number; total: number | null }>;
}

/** As categorias e os centros da conta: o principal e os do rateio, sem repetir */
function classificacao(c: Classificacao & { categoria?: string | null }, cx: Contexto): Pick<ParcelaRelacao, "categorias" | "centros" | "rateio" | "categoriaTexto"> {
  const da = categoriaDaConta(c, cx.categorias), principal = da?.id;
  return {
    ...(da && !principal && { categoriaTexto: da.nome }),
    categorias: [...new Set([...(principal ? [principal] : []), ...c.rateios.map((r) => r.categoriaId)])],
    centros: [...new Set([...(c.centroCustoId ? [c.centroCustoId] : []), ...c.rateios.flatMap((r) => r.centros.map((x) => x.centroCustoId))])],
    ...(c.rateios.length && { rateio: linhasDoRateio(c.rateios) }),
  };
}

/** De quem é e quanto vale a parcela: o que a Relação e a Posição de contas têm em comum */
type ValorReceber = Pick<ContaReceberRel, "id" | "status" | "valor" | "valorRecebido" | "valorPerda" | "dataVencimento" | "clienteId" | "cliente" | "recebimentos">;
type ValorPagar = Pick<ContaPagarRel, "id" | "status" | "valorPago" | "saldoRestante" | "dataVencimento" | "pagamentos"> & Parameters<typeof fornecedorDaConta>[0];
function valorReceber(c: ValorReceber) {
  // O que entrou: as baixas (com juros e multa, menos desconto e tarifa); a recebida antiga, sem baixa gravada, pelo valor
  const baixado = c.recebimentos.length ? c.recebimentos.reduce((s, r) => s + cent(dinheiroDoRecebimento(r)), 0) : cent(recebidoDaConta(c));
  const tarifa = c.recebimentos.reduce((s, r) => s + cent(r.tarifa), 0);
  return {
    lado: "receber" as const, nome: nomeDoCliente(c.cliente), pessoa: c.clienteId, vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null,
    aberto: cent(saldoDaConta(c)), baixado, perda: c.status === "PERDA" ? cent(c.valorPerda) : 0,
    ...(tarifa && { tarifa }), ...(c.status === "PREVISTO" && { previsto: true }),
  };
}

/** A conta a receber como parcela do relatório (sem a data: quem chama põe) */
function daReceber(c: ContaReceberRel, cx: Contexto): Omit<ParcelaRelacao, "data"> {
  return {
    ...valorReceber(c), id: c.id, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), href: hrefContaReceber(c.id),
    origem: origemDaContaReceber(c), conta: c.contaBancariaId, ...classificacao(c, cx),
    ...(c.rateios.length && { antes: { baixado: 0, aberto: cent(c.valorRecebido), perda: Math.max(0, cent(c.valor) - cent(c.valorPerda)) } }),
  };
}
function valorPagar(c: ValorPagar) {
  // A conta antiga, paga sem pagamento gravado, pelo valor pago
  const baixado = c.pagamentos.length ? c.pagamentos.reduce((s, p) => s + cent(p.valor), 0) : cent(c.valorPago);
  const fornecedor = fornecedorDaConta(c);
  return {
    // Sem cadastro, o fornecedor é o nome escrito na conta (sem nome nenhum, "—": nenhum fornecedor)
    lado: "pagar" as const, nome: fornecedor.nome, pessoa: fornecedor.id ?? (c.fornecedor ? `texto:${fornecedor.nome.trim().toLowerCase()}` : null),
    vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null, aberto: cent(valorAPagar(c) ?? 0), baixado, perda: 0,
  };
}
function daPagar(c: ContaPagarRel, cx: Contexto): Omit<ParcelaRelacao, "data"> {
  return {
    ...valorPagar(c), id: c.id, href: hrefContaPagar(c.id),
    descricao: resumoDoLancamento({
      descricao: c.descricao, parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal,
      recorrenciaNumero: cx.repeticao.get(c.id)?.numero ?? null, recorrenciaTotal: cx.repeticao.get(c.id)?.total ?? null,
    }),
    origem: origemDaContaPagar(c, cx.deVeiculo.has(c.id)), conta: c.contaBancariaId, ...classificacao(c, cx),
    ...(c.rateios.length && { antes: { baixado: 0, aberto: cent(c.valorPago), perda: 0 } }),
  };
}

/** O contexto das contas buscadas (só da empresa) */
async function contexto(empresaId: string, pagar: { id: string; recorrenciaId: string | null }[]): Promise<Contexto> {
  const [categorias, deVeiculo, repeticao] = await Promise.all([
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    contasDeVeiculo(empresaId, pagar.map((c) => c.id)),
    numerosDaRepeticao(empresaId, pagar),
  ]);
  return { categorias, deVeiculo, repeticao };
}

const BASE_RECEBER = (empresaId: string) => ({ empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] as ("CANCELADO" | "PARCELADO")[] } });
const BASE_PAGAR = (empresaId: string) => ({ empresaId, status: { not: "CANCELADO" as const } });

/**
 * As parcelas pelo vencimento ou pela competência num intervalo de dias (`dias` null = todo o período, com as contas
 * sem vencimento), já com a data do relatório (sem data: ""). A Relação usa o mês; a Posição de contas por
 * cliente/fornecedor, o período da tela: as mesmas contas e os mesmos valores nas duas.
 */
export async function parcelasPorData(
  empresaId: string, o: { dias: { de: string | null; ate: string | null } | null; filtro: "vencimento" | "competencia"; lados: Lado[]; semFolha?: boolean },
): Promise<ParcelaRelacao[]> {
  const lados = new Set<Lado>(o.lados);
  const faixa = o.dias ? periodoDiaCivil(o.dias.de, o.dias.ate) : null;
  // Competência: a data dela; sem ela, o vencimento (lib/listas/filtros, "Data do lançamento")
  const condicao = !faixa ? {} : o.filtro === "competencia"
    ? { OR: [{ dataCompetencia: faixa }, { dataCompetencia: null, dataVencimento: faixa }] }
    : { dataVencimento: faixa };
  const [receber, pagar] = await Promise.all([
    lados.has("receber") ? prisma.contaReceber.findMany({ where: { ...BASE_RECEBER(empresaId), ...condicao }, select: SELECT_RECEBER }) : [],
    lados.has("pagar") ? prisma.contaPagar.findMany({ where: { ...BASE_PAGAR(empresaId), ...condicao }, select: SELECT_PAGAR }) : [],
  ]);
  const dataDe = (c: { dataVencimento: Date | null; dataCompetencia: Date | null }) => {
    const d = o.filtro === "competencia" ? c.dataCompetencia ?? c.dataVencimento : c.dataVencimento;
    return d ? chaveDiaCivil(d) : "";
  };
  const cx = await contexto(empresaId, pagar);
  return juntarFolhaDaRelacao([
    ...(receber as ContaReceberRel[]).map((c) => ({ ...daReceber(c, cx), data: dataDe(c) })),
    ...(pagar as ContaPagarRel[]).map((c) => ({ ...daPagar(c, cx), data: dataDe(c) })),
  ], await folhaOculta(empresaId, o.semFolha));
}

export type ParcelaPosicao = Pick<ParcelaRelacao, "id" | "lado" | "nome" | "pessoa" | "vencimento" | "aberto" | "baixado" | "perda" | "tarifa" | "previsto">;

/**
 * As parcelas de um lado pelo vencimento, só com a pessoa e os valores: as mesmas contas de `parcelasPorData`, sem ler
 * rateio, origem e série. É o que a Posição de contas soma, em todo o período. `semFolha`: a folha numa pessoa só.
 * As baixas de cada conta já vêm somadas do banco: com 5 anos, eram 50 mil linhas trazidas uma a uma.
 */
export async function parcelasDaPosicao(empresaId: string, dias: { de: string | null; ate: string | null } | null, lado: Lado, semFolha = false): Promise<ParcelaPosicao[]> {
  const faixa = dias ? periodoDiaCivil(dias.de, dias.ate) : null;
  const doPeriodo = Prisma.sql`${faixa?.gte ? Prisma.sql`AND c.data_vencimento >= ${faixa.gte}` : Prisma.empty} ${faixa?.lt ? Prisma.sql`AND c.data_vencimento < ${faixa.lt}` : Prisma.empty}`;
  if (lado === "receber") {
    // As mesmas contas de BASE_RECEBER
    const contas = await prisma.$queryRaw<ContaDaPosicao[]>`
      SELECT c.id, c.status::text AS status, c.valor::float8 AS valor, c.valor_recebido::float8 AS "valorRecebido", c.valor_perda::float8 AS "valorPerda",
             c.data_vencimento AS "dataVencimento", c.cliente_id AS "clienteId", k.nome, k.nome_fantasia AS "nomeFantasia",
             b.valor AS "baixaValor", b.juros AS "baixaJuros", b.desconto AS "baixaDesconto", b.tarifa AS "baixaTarifa"
        FROM contas_receber c
        LEFT JOIN clientes k ON k.id = c.cliente_id
        LEFT JOIN (
          SELECT conta_receber_id, sum(valor)::float8 AS valor, sum(juros_multa)::float8 AS juros, sum(desconto)::float8 AS desconto, sum(tarifa)::float8 AS tarifa
            FROM conta_receber_recebimentos WHERE empresa_id = ${empresaId} AND estornado_em IS NULL GROUP BY conta_receber_id
        ) b ON b.conta_receber_id = c.id
       WHERE c.empresa_id = ${empresaId} AND c.excluida_em IS NULL AND c.status NOT IN ('CANCELADO', 'PARCELADO') ${doPeriodo}`;
    return contas.map(({ nome, nomeFantasia, baixaValor, baixaJuros, baixaDesconto, baixaTarifa, ...c }) => ({ id: c.id, ...valorReceber({
      ...c, cliente: nome === null ? null : { nome, nomeFantasia },
      recebimentos: baixaValor === null ? [] : [{ valor: baixaValor, jurosMulta: baixaJuros, desconto: baixaDesconto, tarifa: baixaTarifa }],
    }) }));
  }
  const [folha, contas] = await Promise.all([folhaOculta(empresaId, semFolha), prisma.$queryRaw<ContaPagarDaPosicao[]>`
    SELECT c.id, c.status::text AS status, c.valor_pago::float8 AS "valorPago", c.saldo_restante::float8 AS "saldoRestante", c.data_vencimento AS "dataVencimento",
           c.fornecedor_id AS "fornecedorId", c.fornecedor, c.fornecedor_cnpj AS "fornecedorCnpj",
           f.nome AS "cadastroNome", f.documento AS "cadastroDocumento", f.ativo AS "cadastroAtivo", b.valor AS "baixaValor"
      FROM contas_pagar c
      LEFT JOIN fornecedores f ON f.id = c.fornecedor_id
      LEFT JOIN (
        SELECT p.conta_pagar_id, sum(p.valor)::float8 AS valor
          FROM pagamentos_conta_pagar p JOIN contas_pagar x ON x.id = p.conta_pagar_id
         WHERE x.empresa_id = ${empresaId} AND p.estornado_em IS NULL GROUP BY p.conta_pagar_id
      ) b ON b.conta_pagar_id = c.id
     WHERE c.empresa_id = ${empresaId} AND c.status <> 'CANCELADO' ${doPeriodo}`]);
  return contas.map(({ cadastroNome, cadastroDocumento, cadastroAtivo, baixaValor, ...c }) => {
    const p = { id: c.id, ...valorPagar({
      ...c, pagamentos: baixaValor === null ? [] : [{ valor: baixaValor }],
      fornecedorCadastro: c.fornecedorId && cadastroNome !== null ? { id: c.fornecedorId, nome: cadastroNome, documento: cadastroDocumento, ativo: !!cadastroAtivo } : null,
    }) };
    return folha.has(c.id) ? { ...p, nome: ROTULO_FOLHA, pessoa: "folha" } : p;
  });
}
interface ContaDaPosicao {
  id: string; status: string; valor: number; valorRecebido: number; valorPerda: number | null; dataVencimento: Date | null; clienteId: string | null;
  nome: string | null; nomeFantasia: string | null; baixaValor: number | null; baixaJuros: number | null; baixaDesconto: number | null; baixaTarifa: number | null;
}
interface ContaPagarDaPosicao {
  id: string; status: string; valorPago: number; saldoRestante: number; dataVencimento: Date | null; fornecedorId: string | null; fornecedor: string | null; fornecedorCnpj: string | null;
  cadastroNome: string | null; cadastroDocumento: string | null; cadastroAtivo: boolean | null; baixaValor: number | null;
}

/** As parcelas do mês, já com a data do relatório */
export async function parcelasDaRelacao(empresaId: string, p: ParamsRelacao, agora = new Date(), semFolha = false): Promise<ParcelaRelacao[]> {
  const { de, ate } = p.dias ?? diasDoMes(p.mes);
  const lados = new Set<Lado>(p.lados);

  if (p.filtro !== "baixa") return parcelasPorData(empresaId, { dias: { de, ate }, filtro: p.filtro, lados: p.lados, semFolha });

  // Baixa: as baixas do mês, as mesmas do fluxo de caixa
  const periodo = lerPeriodo({ de, ate }, agora);
  const fontes = await fontesDoRealizado(empresaId, periodo);
  const movimentos = movimentosRealizados(fontes, periodo.dias)
    .filter((m) => (m.origem === "PAGAMENTO" ? lados.has("pagar") : m.origem === "RECEBIMENTO" || m.origem === "RECEBIDA_ANTIGA" ? lados.has("receber") : false));
  // A tarifa das baixas do dia (a da conta soma também as baixas de fora do período)
  const tarifas = new Map<string, number>();
  for (const r of fontes.recebimentos) { const k = `${r.conta.id}|${chaveDiaCivil(r.data)}`; tarifas.set(k, (tarifas.get(k) ?? 0) + cent(r.tarifa)); }
  // Conta e dia → o que entrou ou saiu
  const porContaDia = new Map<string, { contaId: string; lado: Lado; dia: string; valor: number; conta: string | null }>();
  for (const m of movimentos) {
    const lado: Lado = m.origem === "PAGAMENTO" ? "pagar" : "receber";
    const k = `${lado}|${m.contaId}|${m.dia}`;
    const atual = porContaDia.get(k);
    if (atual) atual.valor += cent(m.valor);
    else porContaDia.set(k, { contaId: m.contaId, lado, dia: m.dia, valor: cent(m.valor), conta: m.contaBancariaId });
  }
  const ids = (lado: Lado) => [...new Set([...porContaDia.values()].filter((b) => b.lado === lado).map((b) => b.contaId))];
  const [receber, pagar] = await Promise.all([
    ids("receber").length ? prisma.contaReceber.findMany({ where: { empresaId, id: { in: ids("receber") } }, select: SELECT_RECEBER }) : [],
    ids("pagar").length ? prisma.contaPagar.findMany({ where: { empresaId, id: { in: ids("pagar") } }, select: SELECT_PAGAR }) : [],
  ]);
  const cx = await contexto(empresaId, pagar);
  const contas = new Map<string, Omit<ParcelaRelacao, "data">>([
    ...(receber as ContaReceberRel[]).map((c) => [`receber|${c.id}`, daReceber(c, cx)] as const),
    ...(pagar as ContaPagarRel[]).map((c) => [`pagar|${c.id}`, daPagar(c, cx)] as const),
  ]);
  // A última baixa de cada conta no mês leva o em aberto e a perda dela
  const ultima = new Map<string, string>();
  for (const b of porContaDia.values()) {
    const k = `${b.lado}|${b.contaId}`;
    if (!ultima.has(k) || b.dia > ultima.get(k)!) ultima.set(k, b.dia);
  }
  const posicoes = await posicoesNoRateio(empresaId, [...contas].flatMap(([k, c]) => (temRateio(c.rateio) ? [{ lista: k.split("|")[0] as Lado, id: c.id }] : [])), prisma);
  const out: ParcelaRelacao[] = [];
  for (const b of porContaDia.values()) {
    const conta = contas.get(`${b.lado}|${b.contaId}`);
    if (!conta) continue;
    const ehUltima = ultima.get(`${b.lado}|${b.contaId}`) === b.dia;
    out.push({
      ...conta, id: `${conta.id}|${b.dia}`, data: b.dia, baixado: b.valor, conta: b.conta, tarifa: b.lado === "receber" ? tarifas.get(`${b.contaId}|${b.dia}`) ?? 0 : 0,
      aberto: ehUltima ? conta.aberto : 0, perda: ehUltima ? conta.perda : 0,
      ...(conta.antes && { antes: { ...conta.antes, baixado: cent(posicoes.doDia({ lista: b.lado, id: b.contaId }, b.dia)) } }),
    });
  }
  return juntarFolhaDaRelacao(out, await folhaOculta(empresaId, semFolha));
}

/**
 * De onde veio cada conta (a origem, as categorias, os centros, o rateio e a pessoa), pelo id: a Análise de recebimentos
 * e pagamentos mostra e filtra as baixas por isto, com a mesma leitura da Relação.
 */
export async function classificacaoDasContas(empresaId: string, lado: Lado, ids: readonly string[]): Promise<Map<string, Omit<ParcelaRelacao, "data">>> {
  if (!ids.length) return new Map();
  if (lado === "receber") {
    const [contas, cx] = await Promise.all([prisma.contaReceber.findMany({ where: { empresaId, id: { in: [...ids] } }, select: SELECT_RECEBER }), contexto(empresaId, [])]);
    return new Map((contas as ContaReceberRel[]).map((c) => [c.id, daReceber(c, cx)]));
  }
  const contas = await prisma.contaPagar.findMany({ where: { empresaId, id: { in: [...ids] } }, select: SELECT_PAGAR });
  const cx = await contexto(empresaId, contas);
  return new Map((contas as ContaPagarRel[]).map((c) => [c.id, daPagar(c, cx)]));
}

/** Os nomes do cadastro que as pílulas mostram */
export async function nomesDasPilulas(empresaId: string): Promise<NomesDasPilulas> {
  const por = { where: { empresaId }, select: { id: true, nome: true } } as const;
  const [categorias, centros, contas] = await Promise.all([prisma.categoriaFinanceira.findMany(por), prisma.centroCusto.findMany(por), prisma.contaBancaria.findMany(por)]);
  const mapa = (l: { id: string; nome: string }[]) => new Map(l.map((x) => [x.id, x.nome]));
  return { categorias: mapa(categorias), centros: mapa(centros), contas: mapa(contas) };
}

/** Os lados que a pessoa vê: o receber com a permissão do Contas a receber, o pagar com a do Contas a pagar */
export function ladosPermitidos(u: { permissoes: Permissoes | null | undefined; role?: string }): Lado[] {
  return [
    ...(pode(u.permissoes, "financeiro", "visualizar", u.role) ? (["pagar"] as const) : []),
    ...(pode(u.permissoes, "financeiro", "contasReceber", u.role) ? (["receber"] as const) : []),
  ];
}

/** Os lados pedidos na URL que a pessoa pode ver; nenhum deles, todos os que ela vê */
export function ladosDoPedido(pedido: string | undefined, permitidos: Lado[]): Lado[] {
  const lados = ladosDaUrl(pedido).filter((l) => permitidos.includes(l));
  return lados.length ? lados : permitidos;
}

/**
 * A relação do mês com os chips e a engrenagem de cada nível aplicados (os valores tirados e a ordem). Em `opcoes`, a
 * lista de cada chip: os valores das parcelas do mês (antes dos chips), com os nomes do cadastro da empresa; em
 * `niveis`, a lista da engrenagem de cada nível: os valores depois dos chips, antes da engrenagem.
 */
export async function relacaoContasDaEmpresa(
  empresaId: string, p: ParamsRelacao, agora = new Date(), semFolha = false,
): Promise<Relacao & { opcoes: OpcoesChips; niveis: OpcaoChip[][] }> {
  const [parcelas, categorias, centros] = await Promise.all([
    parcelasDaRelacao(empresaId, p, agora, semFolha),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const opcoes = opcoesDosChips(parcelas, {
    categorias: new Map(categorias.map((c) => [c.id, c.nome])), centros: new Map(centros.map((c) => [c.id, c.nome])),
  });
  const nosChips = filtrarParcelas(parcelas, p);
  return { ...montarRelacao(filtrarNiveis(nosChips, p.ocultos), chaveHojeBR(0, agora), p.ordem), opcoes, niveis: opcoesDosNiveis(nosChips) };
}
