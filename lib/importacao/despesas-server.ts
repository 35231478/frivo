/**
 * Importar despesas por planilha (Contas a pagar) — o servidor: o contexto da empresa (fornecedores, categorias de
 * despesa, centros, contas, as despesas que já existem), a gravação de UMA linha pelo caminho da Nova despesa e, no
 * desfazer do lote, o cancelamento da despesa importada que não teve movimento. Tudo da empresa da sessão. O molde é
 * lib/importacao/receitas-server.
 */
import type { Acao } from "@/lib/permissoes";
import type { MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { marcarFornecedorAoLancar } from "@/lib/clientes/perfis-server";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { PREFIXO_CADASTRO_CLIENTE } from "@/lib/clientes/escolha";
import type { FormaPagamento, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveNome, tipoChave, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { ErroLinha } from "@/lib/importacao/erro-linha";
import { CHAVE_DESPESA, MOTIVO_DESFAZER_DESPESA, OBS_PAGAMENTO_IMPORTADO } from "@/lib/importacao/despesas";
import {
  chavesDaLinha, contasParaComparar, detalheDoSaldo, indicePorChave, PAGA_EM_PARTE, parcelaDoDetalhe, type ContaLida, type ContasNoFrivo,
} from "@/lib/importacao/ja-lancada";
import { lancadasDepois } from "@/lib/importacao/contas-iguais";
import { lerUmaVez, porNome } from "@/lib/importacao/receitas-server";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, fornecedorParaGravar } from "@/lib/ref-empresa";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { estornarPagamentoPagar, registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { motivoNaoCancelarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;

/** O contexto da planilha de despesas: tudo DA EMPRESA da sessão */
export async function carregarContextoDespesas(
  empresaId: string, existentes: Map<string, string>, refs: Record<string, OpcaoRef[]>, mapas: Record<string, Map<string, string>>,
  permitido?: (m: string, a: Acao) => boolean,
): Promise<ContasNoFrivo> {
  const [fornecedores, categorias, centros, contas, cps] = await Promise.all([
    prisma.fornecedor.findMany({ where: { empresaId }, select: { id: true, nome: true, documento: true, ativo: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, tipo: true, grupo: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true, padrao: true, saldoInicialEm: true } }),
    lerDespesas(prisma, empresaId),
  ]);
  // Fornecedor: o ATIVO, pelo CNPJ/CPF (só os dígitos) ou pelo nome (o seletor da Nova despesa só mostra os ativos)
  const ativos = fornecedores.filter((f) => f.ativo);
  const porDoc = new Map<string, string[]>();
  for (const f of ativos) {
    const d = (f.documento ?? "").replace(/\D/g, "");
    if (d) porDoc.set(d, [...(porDoc.get(d) ?? []), f.id]);
  }
  mapas.fornecedoresDoc = new Map([...porDoc].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
  mapas.fornecedoresDocAmbiguos = new Map([...porDoc].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
  const porNomeF = new Map<string, string[]>();
  for (const f of ativos) porNomeF.set(chaveNome(f.nome), [...(porNomeF.get(chaveNome(f.nome)) ?? []), f.id]);
  mapas.fornecedoresNome = new Map([...porNomeF].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
  mapas.fornecedoresNomeAmbiguos = new Map([...porNomeF].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
  // O que ainda não tem documento: a planilha única reconhece pelo nome mesmo quando ela traz o CNPJ
  mapas.fornecedoresSemDoc = new Map(ativos.filter((f) => !f.documento && porNomeF.get(chaveNome(f.nome))!.length === 1).map((f) => [chaveNome(f.nome), f.id]));
  mapas.fornecedoresInativos = new Map(fornecedores.filter((f) => !f.ativo).flatMap((f) => {
    const d = (f.documento ?? "").replace(/\D/g, "");
    return [[chaveNome(f.nome), f.nome] as [string, string], ...(d ? [[d, f.nome] as [string, string]] : [])];
  }));
  mapas.nomesFornecedores = new Map(fornecedores.map((f) => [f.id, f.nome]));
  // Cadastro único, fase 2: o CPF/CNPJ de quem é só Cliente também casa; a linha avisa e, ao gravar, o cadastro ganha
  // a etiqueta Fornecedor. Só para quem pode marcar Fornecedor (conferido de novo ao gravar)
  if (permitido && podePerfilFornecedor(permitido)) {
    const soCliente = await prisma.cliente.findMany({
      where: { empresaId, ativo: true, cpfCnpj: { not: null }, OR: [{ fornecedor: null }, { fornecedor: { perfilFornecedor: false } }] },
      select: { id: true, nome: true, cpfCnpj: true },
    });
    for (const c of soCliente) {
      const doc = (c.cpfCnpj ?? "").replace(/\D/g, "");
      if (!doc || mapas.fornecedoresDoc.has(doc) || mapas.fornecedoresDocAmbiguos.has(doc) || mapas.fornecedoresInativos.has(doc)) continue;
      mapas.fornecedoresDoc.set(doc, `${PREFIXO_CADASTRO_CLIENTE}${c.id}`);
      mapas.nomesFornecedores.set(`${PREFIXO_CADASTRO_CLIENTE}${c.id}`, c.nome);
    }
  }

  // Categoria: de despesa (ou "A classificar"), ativa, e não grupo — a regra do seletor da Nova despesa
  const cat = porNome(categorias, (c) => c.ativo && !c.grupo && c.tipo !== "RECEITA",
    (c) => (c.grupo ? "é um grupo: escolha uma categoria dentro dele." : c.tipo === "RECEITA" ? "é uma categoria de receita." : "está inativa."),
    (xs) => (xs.some((x) => x.codigo) ? `Use o código: ${xs.map((x) => x.codigo).filter(Boolean).join(" ou ")}.` : "Renomeie uma delas em Financeiro › Categorias."));
  refs.categoria = cat.opcoes;
  mapas.categoriasAmbiguas = cat.ambiguas;
  mapas.categoriasRecusadas = cat.recusadas;

  const cen = porNome(centros, (c) => c.ativo, () => "está inativo.", () => "Renomeie um deles em Financeiro › Centros de custo.");
  refs.centro_de_custo = cen.opcoes;
  mapas.centrosAmbiguas = cen.ambiguas;
  mapas.centrosRecusadas = cen.recusadas;

  const cb = porNome(contas, (c) => c.ativo, () => "está inativa.", () => "Renomeie uma delas em Contas bancárias.");
  refs.conta_de_pagamento = cb.opcoes;
  mapas.contasAmbiguas = cb.ambiguas;
  mapas.contasRecusadas = cb.recusadas;
  const padrao = contas.find((c) => c.ativo && c.padrao);
  mapas.padroes = new Map(padrao ? [["conta", padrao.id]] : []);

  for (const [k, c] of indicePorChave(cps.vivas, CHAVE_DESPESA)) existentes.set(k, c.id);
  return {
    ...contasParaComparar(cps.vivas, chaveNome, CHAVE_DESPESA), tiradas: new Map([...indicePorChave(cps.tiradas, CHAVE_DESPESA)].map(([k, c]) => [k, c.numero])),
    semSaldoInicial: new Map(contas.filter((c) => !c.saldoInicialEm).map((c) => [c.id, c.nome])),
  };
}

/**
 * As despesas que já existem, de qualquer origem. `tiradas`: as que a pessoa cancelou (a que saiu pelo desfazer da
 * importação não conta: desfeita, dá para importar de novo sem aviso)
 */
async function lerDespesas(db: Tx | typeof prisma, empresaId: string): Promise<{ vivas: ContaLida[]; tiradas: ContaLida[] }> {
  const [contas, saldos] = await Promise.all([
    db.contaPagar.findMany({
      where: { empresaId, dataVencimento: { not: null } },
      select: {
        id: true, numero: true, fornecedorId: true, codigoReferencia: true, descricao: true, valorTotal: true, saldoRestante: true, status: true, motivoCancelamento: true,
        dataVencimento: true, vencimentoOriginal: true,
      },
    }),
    db.contaPagarEvento.findMany({ where: { empresaId, tipo: "IMPORTADA", detalhe: { contains: PAGA_EM_PARTE } }, select: { contaPagarId: true, detalhe: true } }),
  ]);
  const parcela = new Map(saldos.map((e) => [e.contaPagarId, parcelaDoDetalhe(e.detalhe)]));
  const lida = (c: (typeof contas)[number]): ContaLida => {
    const cancelada = c.status === "CANCELADO", aberto = cancelada || c.status === "PAGO_TOTAL" ? 0 : Number(c.saldoRestante);
    return {
      id: c.id, numero: c.numero, pessoa: c.fornecedorId, descricao: c.descricao, codigoReferencia: c.codigoReferencia, valor: Number(c.valorTotal), aberto, parcela: parcela.get(c.id),
      vencimento: c.dataVencimento!.toISOString().slice(0, 10), vencimentoOriginal: c.vencimentoOriginal?.toISOString().slice(0, 10) ?? null,
      situacao: cancelada ? "cancelada" : aberto > 0 ? "aberta" : "baixada",
    };
  };
  return {
    vivas: contas.filter((c) => c.status !== "CANCELADO").map(lida),
    tiradas: contas.filter((c) => c.status === "CANCELADO" && c.motivoCancelamento !== MOTIVO_DESFAZER_DESPESA).map(lida),
  };
}

/** O que vale para a planilha inteira: lido uma vez, e não a cada linha */
export interface PreparoDespesas {
  empresaId: string; autor: string | null; numeros: string[];
  /** Chave → número das despesas lançadas depois da conferência da planilha */
  chaves: Map<string, string>;
  /** Quem importa pode marcar a etiqueta que falta no cadastro único */
  marcar?: MarcarSemCampo | null;
  ref: ReturnType<typeof lerUmaVez>;
}
export async function prepararDespesas(tx: Tx, p: { empresaId: string; usuarioId: string | null; numeros: string[]; marcar?: MarcarSemCampo | null; vistas?: ReadonlySet<string> }): Promise<PreparoDespesas> {
  // Relidas com a trava da importação: a despesa lançada depois da conferência barra a linha. As que ela viu (`vistas`) já foram
  // ligadas às linhas delas: a linha igual que sobrou entra
  const { vivas } = await lerDespesas(tx, p.empresaId);
  return {
    empresaId: p.empresaId, numeros: [...p.numeros], marcar: p.marcar, ref: lerUmaVez(),
    autor: p.usuarioId && (await tx.usuario.count({ where: { id: p.usuarioId, empresaId: p.empresaId } })) ? p.usuarioId : null,
    chaves: new Map([...indicePorChave(lancadasDepois(vivas, p.vistas), CHAVE_DESPESA)].map(([k, c]) => [k, c.numero])),
  };
}

interface DadosLinhaDespesa {
  fornecedorId?: string; descricao: string; valor: number; vencimento: string; competencia?: string; categoriaId?: string;
  centroCustoId?: string; contaBancariaId?: string; formaPagamento?: FormaPagamento; codigoReferencia?: string;
  observacao?: string; dataPagamento?: string;
  /** Paga em parte no sistema anterior: o valor inteiro da parcela (`valor` é o saldo) */
  parcela?: number;
}

/**
 * Grava UMA linha, na transação da planilha: confere de novo as referências na empresa (as mesmas funções da rota da
 * Nova despesa) e que a despesa não existe, e cria pelo caminho da Nova despesa (criarDespesa). Com data do pagamento,
 * registra o pagamento TOTAL pela função do "Informar pagamento" da linha.
 */
export function gravarDespesa(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, p: PreparoDespesas) {
  // Competência em mês fechado entra (a conferência avisa); o pagamento com data nele recusa, e a planilha inteira volta
  return recusaComo((m) => new ErroLinha(m), () => gravarDespesaSemTrava(tx, l, dados, p));
}

async function gravarDespesaSemTrava(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, p: PreparoDespesas) {
  const d = dados as unknown as DadosLinhaDespesa;
  const { empresaId, autor, marcar } = p;
  // Cadastro único, fase 2: quem é só Cliente ganha a etiqueta Fornecedor (com a linha no Histórico) antes da despesa
  if (d.fornecedorId?.startsWith(PREFIXO_CADASTRO_CLIENTE)) {
    if (!marcar?.podeFornecedor) throw new ErroLinha("fornecedor: o cadastro é só Cliente e falta permissão para marcar a etiqueta Fornecedor (Financeiro › Fluxo de caixa).");
    const clienteId = d.fornecedorId.slice(PREFIXO_CADASTRO_CLIENTE.length);
    const r = await marcarFornecedorAoLancar(tx, { empresaId, usuarioId: marcar.usuarioId, usuarioNome: marcar.usuarioNome }, clienteId, true);
    if (!r.ok) throw new ErroLinha(`fornecedor: ${r.motivo}`);
    d.fornecedorId = r.fornecedorId;
  }
  const fornecedor = await p.ref(`for:${d.fornecedorId}`, () => fornecedorParaGravar(d.fornecedorId ?? null, empresaId, null, tx)
    .catch(() => { throw new ErroLinha("fornecedor: o fornecedor não foi encontrado (ou ficou inativo) nesta empresa. Gere a prévia de novo."); }));
  const categoria = await p.ref(`cat:${d.categoriaId}`, () => categoriaParaGravar(d.categoriaId ?? null, empresaId, null, "DESPESA", tx));
  const centro = await p.ref(`cen:${d.centroCustoId}`, () => centroCustoParaGravar(d.centroCustoId ?? null, empresaId, null, tx));
  const conta = await p.ref(`con:${d.contaBancariaId}`, () => contaBancariaParaGravar(d.contaBancariaId ?? null, empresaId, null, tx));
  if (d.dataPagamento && motivoSemConta("pagar", conta.contaBancariaId))
    throw new ErroLinha("conta_de_pagamento: a despesa já paga precisa da conta de pagamento.");
  const fornecedorId = fornecedor.fornecedorId ?? null;
  const chave = chavesDaLinha({ ...d, pessoa: fornecedorId, codigoReferencia: d.codigoReferencia ?? null }, CHAVE_DESPESA).find((k) => p.chaves.has(k));
  if (chave) throw new ErroLinha(`Já lançada: ${p.chaves.get(chave)} (mesmo ${tipoChave(chave)}). A planilha só lança despesas novas. Gere a prévia de novo.`);
  const c = await criarDespesa(tx, {
    empresaId, numero: p.numeros.shift(), mesesAceitos: "TODOS",
    entrada: {
      fornecedorId, favorecido: fornecedor.nome ?? "", fornecedorCnpj: fornecedor.documento ?? null,
      descricao: d.descricao, valor: d.valor, dataVencimento: d.vencimento, dataCompetencia: d.competencia ?? d.vencimento,
      formaPagamento: d.formaPagamento ?? null, contaBancariaId: conta.contaBancariaId ?? null,
      categoriaId: categoria.categoriaId ?? null, centroCustoId: centro.centroCustoId ?? null,
      codigoReferencia: d.codigoReferencia ?? null, observacao: d.observacao ?? null, criadoPorId: autor,
    },
  });
  if (d.parcela)
    await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "IMPORTADA", detalhe: `Linha ${l.linha} da planilha: ${detalheDoSaldo(d.valor, d.parcela)}`, usuarioId: autor }, tx);
  if (d.dataPagamento)
    await registrarPagamentoPagar(tx, {
      empresaId, contaId: c.id,
      pagamento: {
        valor: d.valor, dataPagamento: new Date(d.dataPagamento), formaPagamento: d.formaPagamento ?? null,
        contaBancariaId: conta.contaBancariaId ?? null, banco: conta.banco ?? null, observacao: OBS_PAGAMENTO_IMPORTADO, usuarioId: autor,
      },
    });
  return { id: c.id, paga: !!d.dataPagamento };
}

/* ───────────────────────── Desfazer o lote ───────────────────────── */

/** O pagamento lançado pela própria importação (o lote é registrado depois de gravar tudo) */
export const pagamentoDaImportacao = (loteEm: Date): Prisma.PagamentoContaPagarWhereInput =>
  ({ observacao: OBS_PAGAMENTO_IMPORTADO, criadoEm: { lte: loteEm } });

/**
 * Desfaz UMA despesa importada (o desfazer já conferiu que ela não teve movimento): estorna o pagamento da própria
 * importação, como o "Estornar pagamento" da linha, e cancela a conta como o Excluir da linha (some da lista e dos
 * totais; o registro e o histórico ficam). Conta lançada não se apaga. Algo fora do lugar → erro, e o desfazer
 * inteiro volta atrás.
 */
export function excluirDespesaImportada(tx: Tx, p: { empresaId: string; contaId: string; loteEm: Date; usuarioId: string | null }) {
  return comMesAberto(tx, p.empresaId, { pagar: { id: p.contaId } }, () => excluirDespesaImportadaSemTrava(tx, p));
}

async function excluirDespesaImportadaSemTrava(tx: Tx, p: { empresaId: string; contaId: string; loteEm: Date; usuarioId: string | null }) {
  const pgs = await tx.pagamentoContaPagar.findMany({
    where: { contaPagarId: p.contaId, contaPagar: { empresaId: p.empresaId }, estornadoEm: null, ...pagamentoDaImportacao(p.loteEm) }, select: { id: true },
  });
  for (const pg of pgs)
    await estornarPagamentoPagar(tx, { empresaId: p.empresaId, contaId: p.contaId, pagamentoId: pg.id, motivo: MOTIVO_DESFAZER_DESPESA, usuarioId: p.usuarioId });
  const conta = await tx.contaPagar.findFirst({ where: { id: p.contaId, empresaId: p.empresaId }, select: { numero: true, status: true } });
  if (!conta) throw new Error("A despesa mudou durante o desfazer. Tente de novo.");
  const motivo = motivoNaoCancelarContaPagar(conta);
  if (motivo) throw new Error(`A despesa ${conta.numero} mudou durante o desfazer (${motivo}). Tente de novo.`);
  const n = await tx.contaPagar.updateMany({
    where: { id: p.contaId, empresaId: p.empresaId, status: { not: "CANCELADO" } },
    data: { status: "CANCELADO", motivoCancelamento: MOTIVO_DESFAZER_DESPESA },
  });
  if (n.count !== 1) throw new Error(`A despesa ${conta.numero} mudou durante o desfazer. Tente de novo.`);
  await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: p.contaId, tipo: "CANCELADA", detalhe: MOTIVO_DESFAZER_DESPESA, usuarioId: p.usuarioId }, tx);
}
