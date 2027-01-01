/**
 * Conciliação bancária no servidor (docs/fluxo-extrato/proposta.md, Parte 7), sempre só da empresa de quem chama.
 * As regras são as de lib/financeiro/conciliacao e lib/financeiro/ofx (as mesmas das telas e dos testes).
 *
 *  - Importar: lê o OFX e grava as linhas; a linha que já existe na conta (mesmo identificador do banco) não entra.
 *  - A aba Conciliações pendentes: as linhas pendentes do mês, cada uma com o par que o Frivo achou sozinho.
 *  - Conciliar: liga a linha a um recebimento, um pagamento ou um lado de uma transferência; com a conta ainda em
 *    aberto, dá a baixa antes (a mesma baixa do Contas a receber e do Contas a pagar), na data e na conta do banco.
 *  - Novo lançamento e Nova transferência: criam o lançamento já com a data, o valor e a conta da linha, e ligam.
 *  - Arquivar e Restaurar (a linha do banco não se exclui).
 *  - Desfazer: lib/financeiro/conciliacao-desfazer-server (as 3 opções do Conta Azul).
 *
 * Uma linha CONCILIADO cujo lançamento do Frivo deixou de valer (recebimento ou pagamento estornado, conta cancelada
 * ou excluída, transferência excluída) volta a contar como pendente: nada fica preso a um movimento que não existe.
 */
import { semAcento } from "@/lib/listagem";
import { cicloDaFatura, diasDoCartao, faturaDoLancamento, vencimentoNoCartao } from "@/lib/financeiro/fatura-cartao";
import { emLotesDeIds, lotesDeIds } from "@/lib/lotes-ids";
import { escolhaMarcaTipo } from "@/lib/clientes/escolha";
import { conferirEscolhaSemGravar, resolverEscolha } from "@/lib/clientes/escolha-server";
import type { Permite } from "@/lib/clientes/perfis-server";
import { linhasComDevolucao, MSG_DEVOLUCAO } from "@/lib/financeiro/conciliacao-devolucao";
import { SEM_PERMISSAO_DESPESA_CONCILIACAO, SEM_PERMISSAO_RECEITA_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { proximoNumeroContaPagar, proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { MSG_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";
import { exigeAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { ErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { agendarJunto, comLoteDePush } from "@/lib/push/eventos";
import { confirmarQuitadas } from "@/lib/financeiro/confirmacao-pagamento";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { baixaRevisada, MSG_DIFERENCA, recebidoComTarifa, revisaoMexida, type RevisaoLancamento } from "@/lib/financeiro/conciliacao-revisar";
import { type FiltroBusca, MSG_TRAZER, servirNaBusca, TETO_BUSCA, DIAS_ANTECIPADA, DIAS_ATRASADA, foraDoPeriodo, foraPelaPesquisa } from "@/lib/financeiro/conciliacao-buscar";
import { criarTransferencia } from "@/lib/financeiro/transferencias-server";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { FORNECEDOR_DA_CONTA, type Db } from "@/lib/financeiro/movimentos-server";
import { categoriaParaGravar, centroCustoParaGravar, ErroRefEmpresa, fornecedorParaGravar } from "@/lib/ref-empresa";
import { lerOfx, MAX_BYTES_OFX, MSG_OFX, separarCodigoRepetido, textoDoOfx } from "@/lib/financeiro/ofx";
import {
  avisoMesesAnteriores, chaveDaDescricao, lerChave, MSG_REVISAR, partesDaBaixa, type AjusteConciliacao, linhaDaTela, movimentoDoExtrato, MSG_CONCILIACAO as MSG, MSG_CONCILIACAO_F11 as MSG_F11,
  automacoesEmOrdem, paresSugeridos, PREFERENCIAS_AUTOMATICA_PADRAO, resumoDasPendentes, somarDias, sugestaoDaLinha, DIAS_APROXIMADA, TIPOS_AUTOMACAO,
  type Automacao, type CandidatoFrivo, type LinhaBanco, type OrigemCandidato, type PessoaDoBanco, type PreferenciasComAutomatica, type PreferenciasConciliacao, type SugestaoLancamento,
} from "@/lib/financeiro/conciliacao";
import { linhasRepetidas, MOTIVO_REPETIDA } from "@/lib/financeiro/conciliacao-automatica";
import { CAMPOS_CONDICAO, CAMPOS_CONDICAO_DOCUMENTO, ROTULO_CONDICAO_DOCUMENTO, errosDasCondicoes, lerCondicoes, MAX_CONDICOES, MAX_TEXTO_CONDICAO, textosDaCondicao, condicaoPorExtenso, type CondicaoAutomacao } from "@/lib/financeiro/conciliacao-regras";
import { ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import type { SugestaoComJuros } from "@/lib/financeiro/conciliacao-juros";
import { debitosComJuros } from "@/lib/financeiro/conciliacao-juros-server";
import { exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { lancarTarifa } from "@/lib/financeiro/conciliacao-tarifa-server";

type Tx = Prisma.TransactionClient;
export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; status: number; erro: string; campos?: Record<string, string> };
const falha = (status: number, erro: string, campos?: Record<string, string>) => ({ ok: false as const, status, erro, ...(campos && { campos }) });

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;
/** O dia gravado: o dia civil à meia-noite UTC (como as outras datas de dia do financeiro) */
const diaGravado = (dia: string) => new Date(`${dia}T00:00:00Z`);

// ── O que vale ──────────────────────────────────────────────────────────────────────────────────

/** A ligação ativa com um lançamento do Frivo que ainda vale */
export const LIGACAO_VALENDO: Prisma.ConciliacaoWhereInput = {
  desfeitaEm: null,
  OR: [
    { recebimento: { estornadoEm: null, contaReceber: { excluidaEm: null, status: { not: "CANCELADO" } } } },
    { pagamento: { estornadoEm: null, contaPagar: { status: { not: "CANCELADO" } } } },
    { transferencia: { excluidaEm: null } },
  ],
};

/**
 * A linha conta como pendente: PENDENTE (com ou sem ligação), ou CONCILIADO sem nenhuma ligação que ainda valha.
 * Escrita sem OR: a ligação que tira a linha da lista é só a da linha CONCILIADO. Com "PENDENTE ou CONCILIADO sem
 * ligação", o banco conferia a ligação linha por linha: 600 ms com 28 mil linhas de extrato, contra 50 ms assim.
 */
export const ITEM_PENDENTE = {
  situacao: { in: ["PENDENTE", "CONCILIADO"] },
  conciliacoes: { none: { ...LIGACAO_VALENDO, extratoItem: { situacao: "CONCILIADO" } } },
} satisfies Prisma.ExtratoItemWhereInput;

export async function preferenciasDaEmpresa(empresaId: string, db: Db = prisma): Promise<PreferenciasComAutomatica> {
  const p = await db.conciliacaoPreferencia.findUnique({ where: { empresaId }, select: { exata: true, aproximada: true, conciliarExata: true, conciliarAproximada: true } });
  return p ?? PREFERENCIAS_AUTOMATICA_PADRAO;
}

/** Só as chaves que vieram mudam (a tela antiga, aberta em outra aba, não desliga a conciliação automática) */
export async function salvarPreferencias(empresaId: string, usuarioId: string | null, p: PreferenciasConciliacao & Partial<PreferenciasComAutomatica>, db: Db = prisma) {
  const dados = {
    exata: p.exata, aproximada: p.aproximada, atualizadoPorId: usuarioId,
    ...(p.conciliarExata !== undefined && { conciliarExata: p.conciliarExata }),
    ...(p.conciliarAproximada !== undefined && { conciliarAproximada: p.conciliarAproximada }),
  };
  await db.conciliacaoPreferencia.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
}

// ── Importar ───────────────────────────────────────────────────────────────────────────────────

export interface ResultadoImportacao {
  importacaoId: string; novos: number; repetidos: number; inicio: string | null; fim: string | null;
  /** Entraram com outro identificador do banco, mas são as mesmas que a conta já tinha: foram para os arquivados */
  arquivados: number;
}

/**
 * Lê o OFX e grava as linhas novas na conta. A linha que a conta já tem (mesmo identificador, data e valor) não entra de novo; a que
 * veio com outro identificador, mas com a mesma data, descrição e valor de uma linha de outra importação, entra já
 * arquivada (lib/financeiro/conciliacao-automatica, linhasRepetidas), e volta pelo Restaurar.
 */
export async function importarExtrato(p: { empresaId: string; contaId: string; usuarioId: string | null; arquivoNome: string; bytes: Uint8Array }, db: typeof prisma = prisma): Promise<Resultado<ResultadoImportacao>> {
  const conta = await db.contaBancaria.findFirst({ where: { id: p.contaId, empresaId: p.empresaId }, select: { id: true, ativo: true } });
  if (!conta) return falha(404, "Conta não encontrada. Atualize a página.");
  if (!conta.ativo) return falha(409, MSG.contaInativa);
  if (p.bytes.byteLength > MAX_BYTES_OFX) return falha(400, MSG_OFX.grande);
  const leitura = lerOfx(textoDoOfx(p.bytes));
  if (!leitura.ok) return falha(400, leitura.erro);
  const { inicio, fim, saldo } = leitura.extrato;
  if (!leitura.extrato.linhas.length) return falha(400, MSG_OFX.vazio);
  const de = inicio ?? leitura.extrato.linhas[0].data, ate = fim ?? leitura.extrato.linhas.at(-1)!.data;
  const r = await db.$transaction(async (tx) => {
    const imp = await tx.extratoImportacao.create({
      data: {
        empresaId: p.empresaId, contaBancariaId: conta.id, arquivoNome: p.arquivoNome.slice(0, 200) || "extrato.ofx", formato: "OFX",
        periodoInicio: diaGravado(de), periodoFim: diaGravado(ate), criadoPorId: p.usuarioId,
        // PR4: o saldo que o banco informa no arquivo (a âncora do saldo do banco por dia)
        saldoBanco: saldo?.valor ?? null, saldoBancoEm: saldo ? diaGravado(saldo.dia) : null,
      },
      select: { id: true },
    });
    // Duas importações da mesma conta ao mesmo tempo entram em fila: a segunda já vê as linhas da primeira
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`extrato:${conta.id}`}))`;
    // O banco que recomeça a contagem a cada arquivo usa o mesmo identificador em linhas diferentes: elas ganham outro
    const doBanco = leitura.extrato.linhas;
    const comOId = (await emLotesDeIds(doBanco.map((l) => l.idBanco), (idBanco) => tx.extratoItem.findMany({
      where: { empresaId: p.empresaId, contaBancariaId: conta.id, idBanco: { in: idBanco } }, select: { idBanco: true, data: true, valor: true },
    }))).map((i) => ({ idBanco: i.idBanco, data: chaveDiaCivil(i.data), valor: Number(i.valor) }));
    const linhas = separarCodigoRepetido(doBanco, comOId);
    // As que a conta já tinha nesses dias, fora as que vieram agora com o mesmo identificador (lidas antes de gravar)
    const ids = new Set(linhas.map((l) => l.idBanco));
    const existentes = (await tx.extratoItem.findMany({
      where: { empresaId: p.empresaId, contaBancariaId: conta.id, data: { gte: diaGravado(linhas.map((l) => l.data).sort()[0]), lte: diaGravado(linhas.map((l) => l.data).sort().at(-1)!) } },
      select: { data: true, valor: true, descricao: true, idBanco: true, arquivadoMotivo: true },
    })).map((i) => ({ dia: chaveDiaCivil(i.data), valor: Number(i.valor), descricao: i.descricao, noArquivo: ids.has(i.idBanco), repetida: i.arquivadoMotivo === MOTIVO_REPETIDA }));
    // A repetida já responde por uma linha de verdade: fora dela, contaria a mesma duas vezes
    const antigas = existentes.filter((i) => !i.noArquivo && !i.repetida), jaRepetidas = existentes.filter((i) => i.noArquivo && i.repetida);
    const criadas = await tx.extratoItem.createManyAndReturn({
      data: linhas.map((l) => ({
        empresaId: p.empresaId, contaBancariaId: conta.id, importacaoId: imp.id, data: diaGravado(l.data), valor: l.valor,
        descricao: l.descricao, documento: l.documento, idBanco: l.idBanco,
      })),
      skipDuplicates: true,
      select: { id: true, data: true, valor: true, descricao: true },
    });
    const repetidas = linhasRepetidas(criadas.map((c) => ({ id: c.id, dia: chaveDiaCivil(c.data), valor: Number(c.valor), descricao: c.descricao })), antigas, jaRepetidas);
    if (repetidas.length) {
      await tx.extratoItem.updateMany({ where: { id: { in: repetidas } }, data: { situacao: "ARQUIVADO", arquivadoEm: new Date(), arquivadoPorId: p.usuarioId, arquivadoMotivo: MOTIVO_REPETIDA } });
    }
    const novos = criadas.length - repetidas.length, repetidos = linhas.length - criadas.length;
    await tx.extratoImportacao.update({ where: { id: imp.id }, data: { itensNovos: novos, itensRepetidos: repetidos + repetidas.length } });
    return { importacaoId: imp.id, novos, repetidos, arquivados: repetidas.length };
  }, { timeout: 30_000 });
  return { ok: true, ...r, inicio: de, fim: ate };
}

// ── O resumo de cada conta (a lista de contas e o topo do detalhe) ───────────────────────────────

export interface ConciliacaoDaConta {
  /** Linhas pendentes em todos os meses (a coluna Conciliações da lista) */
  pendencias: number;
  /** Quando importou da última vez (null = nunca: a coluna fica vazia) */
  ultimaImportacao: Date | null;
  /** O dia do último lançamento importado ("AAAA-MM-DD") */
  ultimoLancamento: string | null;
}

export async function resumoConciliacaoDasContas(empresaId: string, db: Db = prisma): Promise<Map<string, ConciliacaoDaConta>> {
  const [pend, imps, ultimos] = await Promise.all([
    db.extratoItem.groupBy({ by: ["contaBancariaId"], where: { empresaId, ...ITEM_PENDENTE }, _count: { _all: true } }),
    db.extratoImportacao.groupBy({ by: ["contaBancariaId"], where: { empresaId }, _max: { criadoEm: true } }),
    db.extratoItem.groupBy({ by: ["contaBancariaId"], where: { empresaId }, _max: { data: true } }),
  ]);
  const r = new Map<string, ConciliacaoDaConta>();
  for (const i of imps) {
    const ult = ultimos.find((u) => u.contaBancariaId === i.contaBancariaId)?._max.data;
    r.set(i.contaBancariaId, {
      pendencias: pend.find((x) => x.contaBancariaId === i.contaBancariaId)?._count._all ?? 0,
      ultimaImportacao: i._max.criadoEm, ultimoLancamento: ult ? chaveDiaCivil(ult) : null,
    });
  }
  return r;
}

// ── Os candidatos do Frivo ───────────────────────────────────────────────────────────────────────

export const STATUS_RECEBER_ABERTA = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;
export const STATUS_PAGAR_ABERTA = ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] as const;
/** A receita sem cliente (opcional, como no CA) fica sem nome, como a despesa sem fornecedor */
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null) => (c ? nomeExibido(c) : "");
/** A despesa sem fornecedor (opcional, como no CA) fica sem nome: o "—" da lista saía como "— · Banco do Brasil" */
const nomeFornecedor = (c: Parameters<typeof fornecedorDaConta>[0]) => { const f = fornecedorDaConta(c); return f.id || c.fornecedor ? f.nome : ""; };

/**
 * Os lançamentos do Frivo da conta que ainda podem ser par, com data entre `de` e `ate` ("AAAA-MM-DD", inclusivos) e
 * valor numa das quantias pedidas (em centavos, sem sinal; vazio = qualquer). A conta em aberto entra também quando
 * não tem conta gravada (quem concilia escolhe a conta, a do banco).
 * `busca.conta` (Buscar lançamento): null = os de todas as contas; um id = os daquela conta. As transferências são
 * sempre as que passam pela conta da linha.
 */
/** A data do saldo inicial da conta ("AAAA-MM-DD"), ou null quando ela não tem */
async function inicioDoSaldo(empresaId: string, contaId: string, db: Db): Promise<string | null> {
  const c = await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { saldoInicialEm: true } });
  return c?.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null;
}

/** A conta a receber com boleto que ainda vale no banco (só lê o status; o boleto não muda aqui) */
const boletoValendo = (c: { id: string; boletoStatus: string | null }) => (c.boletoStatus === "EMITIDO" ? c.id : null);

/** A conta bancária e a categoria do candidato (o cartão encontrado e o Buscar lançamento mostram) */
const CONTA_DO_CANDIDATO = { contaBancariaId: true, contaBancaria: { select: { nome: true } } } as const;
const CATEGORIA_DO_CANDIDATO = { categoriaFinanceira: { select: { nome: true } } } as const;
const diaOuNada = (d: Date | null) => (d ? chaveDiaCivil(d) : null);

export async function candidatosDaConta(
  empresaId: string, contaId: string, de: string, ate: string, quantias: number[] = [], db: Db = prisma, semFolha = false,
  /** O dia da linha do banco (ou o 1º dia das linhas): dali em diante, o que já tinha entrado ou saído antes da data do
   *  saldo inicial da conta não é par (já está no saldo inicial: na virada, o histórico trazido do sistema anterior) */
  linhasDesde?: string,
  busca?: { conta: string | null },
): Promise<CandidatoFrivo[]> {
  const daConta = busca ? (busca.conta ? { contaBancariaId: busca.conta } : {}) : { contaBancariaId: contaId };
  const abertaDaConta = busca ? daConta : { OR: [{ contaBancariaId: contaId }, { contaBancariaId: null }] };
  const faixa = { gte: diaGravado(somarDias(de, -1)), lt: diaGravado(somarDias(ate, 2)) };
  // Cartão: a compra vence (ou é paga) com a fatura, depois do dia dela; a faixa vai até o vencimento da última fatura
  const cartao = busca ? null : diasDoCartao(await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { tipo: true, diaFechamento: true, diaVencimento: true } }));
  const faturas = cartao && { contaBancariaId: contaId, dataVencimento: { gte: faixa.gte, lt: diaGravado(somarDias(vencimentoNoCartao(ate, cartao), 2)) } };
  const compraNoCartao = (c: { dataVencimento: Date | null; dataCompetencia: Date | null }, baixa: Date | null): Pick<CandidatoFrivo, "compra" | "ciclo"> => {
    const f = cartao && faturaDoLancamento({ vencimento: diaOuNada(c.dataVencimento), competencia: diaOuNada(c.dataCompetencia), baixa: diaOuNada(baixa) }, cartao);
    if (!f) return {};
    const ciclo = cicloDaFatura(f.mes, cartao), dentro = f.dia >= ciclo.inicio && f.dia <= ciclo.fim;
    return { ...(dentro && { compra: f.dia }), ciclo: { de: ciclo.inicio, ate: ciclo.fim } };
  };
  const noCiclo = (x: Pick<CandidatoFrivo, "ciclo">) => !!x.ciclo && x.ciclo.de <= ate && x.ciclo.ate >= de;
  const serve = (valor: number) => !quantias.length || quantias.includes(cent(valor));
  const inicio = linhasDesde ? await inicioDoSaldo(empresaId, contaId, db) : null;
  const corte = inicio && linhasDesde! >= inicio ? inicio : null;
  const noDia = (d: Date) => { const k = chaveDiaCivil(d); return k >= de && k <= ate; };
  // Só para o que já foi baixado (recebimento, pagamento, transferência); a conta em aberto pode ser baixada hoje
  const realizadoNoDia = (d: Date) => noDia(d) && (!corte || chaveDiaCivil(d) >= corte);
  const [recebimentos, pagamentos, transferencias, receber, pagar] = await Promise.all([
    db.contaReceberRecebimento.findMany({
      where: {
        empresaId, ...daConta, estornadoEm: null, data: faixa,
        contaReceber: { empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, conciliacoes: { none: { desfeitaEm: null } },
      },
      select: {
        id: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, data: true, ...CONTA_DO_CANDIDATO,
        contaReceber: { select: { id: true, numero: true, descricao: true, boletoStatus: true, dataVencimento: true, ...CATEGORIA_DO_CANDIDATO, cliente: { select: { nome: true, nomeFantasia: true } } } },
      },
    }),
    db.pagamentoContaPagar.findMany({
      where: {
        ...daConta, estornadoEm: null, ...(faturas ? { OR: [{ dataPagamento: faixa }, { contaPagar: faturas }] } : { dataPagamento: faixa }),
        contaPagar: { empresaId, status: { not: "CANCELADO" } }, conciliacoes: { none: { desfeitaEm: null } },
      },
      select: { id: true, valor: true, jurosMulta: true, desconto: true, dataPagamento: true, ...CONTA_DO_CANDIDATO, contaPagar: { select: { id: true, numero: true, descricao: true, dataVencimento: true, dataCompetencia: true, contaBancariaId: true, ...CATEGORIA_DO_CANDIDATO, ...FORNECEDOR_DA_CONTA } } },
    }),
    db.transferenciaConta.findMany({
      where: {
        empresaId, excluidaEm: null, data: faixa, OR: [{ contaOrigemId: contaId }, { contaDestinoId: contaId }],
        // o lado desta conta ainda sem ligação (o outro lado é da outra conta)
        conciliacoes: { none: { desfeitaEm: null, extratoItem: { contaBancariaId: contaId } } },
      },
      select: { id: true, valor: true, data: true, descricao: true, contaOrigemId: true, contaDestinoId: true, contaOrigem: { select: { nome: true } }, contaDestino: { select: { nome: true } } },
    }),
    db.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null, status: { in: [...STATUS_RECEBER_ABERTA] }, dataVencimento: faixa,
        ...abertaDaConta,
      },
      select: { id: true, numero: true, descricao: true, valor: true, valorRecebido: true, dataVencimento: true, status: true, contratoId: true, medicaoId: true, ...CONTA_DO_CANDIDATO, ...CATEGORIA_DO_CANDIDATO, boletoStatus: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    db.contaPagar.findMany({
      where: {
        empresaId, status: { in: [...STATUS_PAGAR_ABERTA] },
        ...(faturas ? { AND: [abertaDaConta, { OR: [{ dataVencimento: faixa }, faturas] }] } : { dataVencimento: faixa, ...abertaDaConta }),
      },
      select: { id: true, numero: true, descricao: true, saldoRestante: true, dataVencimento: true, dataCompetencia: true, ...CONTA_DO_CANDIDATO, ...CATEGORIA_DO_CANDIDATO, ...FORNECEDOR_DA_CONTA },
    }),
  ]);
  // Sem a permissão Folha: o lançamento de folha entra sem nome, número nem link
  const folha = semFolha ? await contasDeFolha(empresaId, [...pagamentos.map((p) => p.contaPagar.id), ...pagar.map((c) => c.id)], db) : new Set<string>();
  const semNome = (id: string) => (folha.has(id) ? { descricao: ROTULO_FOLHA, nome: "", razaoSocial: null, numero: "", href: "", folha: true, categoria: null, jurosMulta: 0, desconto: 0, lancamentoId: null } : {});
  const lista: CandidatoFrivo[] = [];
  for (const r of recebimentos) {
    const valor = reais(cent(dinheiroDoRecebimento(r)));
    if (!realizadoNoDia(r.data) || !serve(valor)) continue;
    const c = r.contaReceber;
    lista.push({ chave: `r:${r.id}`, origem: "RECEBIMENTO", tipo: "ENTRADA", dia: chaveDiaCivil(r.data), valor, descricao: c.descricao, nome: nomeCliente(c.cliente), razaoSocial: c.cliente?.nome ?? null, numero: c.numero, href: hrefContaReceber(c.id), contaBancariaId: r.contaBancariaId, boletoEmitidoContaId: boletoValendo(c),
      contaNome: r.contaBancaria?.nome ?? null, vencimento: diaOuNada(c.dataVencimento), baixadoEm: chaveDiaCivil(r.data), categoria: c.categoriaFinanceira?.nome ?? null,
      jurosMulta: Number(r.jurosMulta ?? 0), desconto: Number(r.desconto ?? 0), tarifa: Number(r.tarifa ?? 0), lancamentoId: c.id });
  }
  for (const p of pagamentos) {
    const valor = reais(cent(p.valor));
    const c = p.contaPagar;
    const noCartao = c.contaBancariaId === contaId ? compraNoCartao(c, p.dataPagamento) : {};
    if (!realizadoNoDia(p.dataPagamento) && !(noCiclo(noCartao) && (!corte || chaveDiaCivil(p.dataPagamento) >= corte))) continue;
    if (!serve(valor)) continue;
    lista.push({ chave: `p:${p.id}`, origem: "PAGAMENTO", tipo: "SAIDA", dia: chaveDiaCivil(p.dataPagamento), valor, descricao: c.descricao, nome: nomeFornecedor(c), numero: c.numero, href: hrefContaPagar(c.id), contaBancariaId: p.contaBancariaId,
      contaNome: p.contaBancaria?.nome ?? null, vencimento: diaOuNada(c.dataVencimento), baixadoEm: chaveDiaCivil(p.dataPagamento), categoria: c.categoriaFinanceira?.nome ?? null,
      jurosMulta: Number(p.jurosMulta ?? 0), desconto: Number(p.desconto ?? 0), lancamentoId: c.id, ...noCartao, ...semNome(c.id) });
  }
  for (const t of transferencias) {
    const valor = reais(cent(t.valor));
    if (!realizadoNoDia(t.data) || !serve(valor)) continue;
    const entra = t.contaDestinoId === contaId;
    lista.push({
      chave: `t:${t.id}`, origem: "TRANSFERENCIA", tipo: entra ? "ENTRADA" : "SAIDA", dia: chaveDiaCivil(t.data), valor, descricao: t.descricao,
      nome: entra ? t.contaOrigem.nome : t.contaDestino.nome, numero: "", href: "", contaBancariaId: contaId, baixadoEm: chaveDiaCivil(t.data),
    });
  }
  for (const c of receber) {
    const valor = reais(Math.max(0, cent(c.valor) - cent(c.valorRecebido)));
    if (!c.dataVencimento || !noDia(c.dataVencimento) || !valor || !serve(valor)) continue;
    lista.push({ ...(c.contratoId && !c.medicaoId && c.status === "PREVISTO" && { previsao: true }), chave: `cr:${c.id}`, origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: chaveDiaCivil(c.dataVencimento), valor, descricao: c.descricao, nome: nomeCliente(c.cliente), razaoSocial: c.cliente?.nome ?? null, numero: c.numero, href: hrefContaReceber(c.id), contaBancariaId: c.contaBancariaId, boletoEmitidoContaId: boletoValendo(c),
      contaNome: c.contaBancaria?.nome ?? null, vencimento: chaveDiaCivil(c.dataVencimento), categoria: c.categoriaFinanceira?.nome ?? null, lancamentoId: c.id });
  }
  for (const c of pagar) {
    const valor = reais(cent(c.saldoRestante));
    const noCartao = c.contaBancariaId === contaId ? compraNoCartao(c, null) : {};
    if (!c.dataVencimento || !(noDia(c.dataVencimento) || noCiclo(noCartao)) || !valor || !serve(valor)) continue;
    lista.push({ chave: `cp:${c.id}`, origem: "PAGAR_ABERTA", tipo: "SAIDA", dia: chaveDiaCivil(c.dataVencimento), valor, descricao: c.descricao, nome: nomeFornecedor(c), numero: c.numero, href: hrefContaPagar(c.id), contaBancariaId: c.contaBancariaId,
      contaNome: c.contaBancaria?.nome ?? null, vencimento: chaveDiaCivil(c.dataVencimento), categoria: c.categoriaFinanceira?.nome ?? null, lancamentoId: c.id, ...noCartao, ...semNome(c.id) });
  }
  return lista;
}

// ── A aba Conciliações pendentes ─────────────────────────────────────────────────────────────────

export interface ParPendente { linha: LinhaBanco; par: CandidatoFrivo | null }

export interface TelaConciliacao {
  pares: ParPendente[];
  resumo: ReturnType<typeof resumoDasPendentes>;
  aviso: ReturnType<typeof avisoMesesAnteriores>;
  preferencias: PreferenciasComAutomatica;
  /** Quantas linhas arquivadas no período (o botão Ver lançamentos arquivados) */
  arquivadas: number;
  /** O que o Novo lançamento de cada linha já traz (automação ou a última conciliação da mesma descrição) */
  sugestoes: Record<string, SugestaoLancamento>;
  /** O débito sem par que parece uma conta vencida paga com juros (lib/financeiro/conciliacao-juros): só sugestão */
  comJuros: Record<string, SugestaoComJuros>;
}

/** Os clientes e fornecedores da empresa, para a sugestão não trocar a pessoa que o banco escreveu na linha */
export async function pessoasDoBanco(empresaId: string, db: Db): Promise<PessoaDoBanco[]> {
  const [clientes, fornecedores] = await Promise.all([
    db.cliente.findMany({ where: { empresaId }, select: { nome: true, nomeFantasia: true } }),
    db.fornecedor.findMany({ where: { empresaId }, select: { nome: true, razaoSocial: true } }),
  ]);
  return [
    ...clientes.map((c) => ({ tipo: "ENTRADA" as const, nome: nomeExibido(c), nomes: [c.nome, c.nomeFantasia] })),
    ...fornecedores.map((f) => ({ tipo: "SAIDA" as const, nome: f.nome, nomes: [f.nome, f.razaoSocial] })),
  ];
}

/** As linhas pendentes do período da conta ({ de, ate } "AAAA-MM-DD"), cada uma com o par que o Frivo achou */
export async function conciliacaoDaConta(empresaId: string, contaId: string, dias: { de: string; ate: string }, db: Db = prisma, semFolha = false): Promise<TelaConciliacao> {
  const faixa = { gte: diaGravado(dias.de), lte: diaGravado(dias.ate) };
  const [itens, antes, arquivadas, preferencias] = await Promise.all([
    db.extratoItem.findMany({
      where: { empresaId, contaBancariaId: contaId, data: faixa, ...ITEM_PENDENTE },
      select: { id: true, data: true, valor: true, descricao: true, documento: true },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    }),
    db.extratoItem.findMany({ where: { empresaId, contaBancariaId: contaId, data: { lt: faixa.gte }, ...ITEM_PENDENTE }, select: { data: true } }),
    db.extratoItem.count({ where: { empresaId, contaBancariaId: contaId, data: faixa, situacao: "ARQUIVADO" } }),
    preferenciasDaEmpresa(empresaId, db),
  ]);
  const linhas = itens.map(linhaDaTela);
  const quantias = [...new Set(linhas.map((l) => Math.abs(cent(l.valor))))];
  // Os candidatos, a base das sugestões e as pessoas não dependem um do outro: saem juntos
  const [candidatos, base, pessoas] = linhas.length
    ? await Promise.all([
      candidatosDaConta(empresaId, contaId, somarDias(dias.de, -DIAS_APROXIMADA), somarDias(dias.ate, DIAS_APROXIMADA), quantias, db, semFolha, dias.de),
      baseDasSugestoes(empresaId, db),
      pessoasDoBanco(empresaId, db),
    ])
    : [[], null, []];
  const pares = paresSugeridos(linhas, candidatos, preferencias, pessoas);
  const semPar = linhas.filter((l) => !pares.has(l.id));
  const [sugestoes, comJuros] = await Promise.all([
    sugestoesDasLinhas(empresaId, semPar, db, base),
    debitosComJuros(empresaId, contaId, semPar, new Set([...pares.values()].map((c) => c.chave)), db, semFolha, pessoas),
  ]);
  const porMes = new Map<string, number>();
  for (const a of antes) { const m = chaveDiaCivil(a.data).slice(0, 7); porMes.set(m, (porMes.get(m) ?? 0) + 1); }
  return {
    pares: linhas.map((linha) => ({ linha, par: pares.get(linha.id) ?? null })),
    resumo: resumoDasPendentes(linhas),
    aviso: avisoMesesAnteriores([...porMes].map(([mes, quantidade]) => ({ mes, quantidade })), dias.de.slice(0, 7)),
    preferencias, arquivadas, sugestoes, comJuros: Object.fromEntries(comJuros),
  };
}

/** Onde a regra vale: EXTRATO é a conciliação bancária; DOCUMENTO, a lista de Importações. Uma nunca aparece na outra */
export type EscopoAutomacao = "EXTRATO" | "DOCUMENTO";

/** As automações da empresa, na ordem em que valem, para a tela e para a sugestão */
export async function automacoesDaEmpresa(empresaId: string, db: Db = prisma, escopo: EscopoAutomacao = "EXTRATO"): Promise<Automacao[]> {
  const rs = await db.conciliacaoAutomacao.findMany({ where: { empresaId, escopo }, orderBy: [{ tipo: "desc" }, { texto: "asc" }] });
  return automacoesEmOrdem(rs).map((a) => ({
    id: a.id, tipo: a.tipo === "RECEITA" ? "RECEITA" : "DESPESA", nome: a.nome, texto: a.texto, condicoes: lerCondicoes(a.condicoes), ordem: a.ordem, conciliar: a.conciliar, descricao: a.descricao, categoriaId: a.categoriaId,
    contraparteId: a.tipo === "RECEITA" ? a.clienteId : a.fornecedorId, centroCustoId: a.centroCustoId, ativo: a.ativo,
  }));
}

/** O que as sugestões leem do banco: as automações da empresa e as 500 últimas conciliações (não depende das linhas) */
async function baseDasSugestoes(empresaId: string, db: Db) {
  const [automacoes, ligacoes] = await Promise.all([
    automacoesDaEmpresa(empresaId, db),
    lerPorPartes({
      where: { empresaId, desfeitaEm: null, extratoItem: { empresaId } },
      orderBy: { criadoEm: "desc" }, take: 500,
      select: {
        extratoItem: { select: { descricao: true, valor: true } },
        recebimento: { select: { contaReceber: { select: { categoriaId: true } } } },
        pagamento: { select: { contaPagar: { select: { categoriaId: true } } } },
      },
    } satisfies Prisma.ConciliacaoFindManyArgs, (a) => db.conciliacao.findMany(a), 2),
  ]);
  return { automacoes, ligacoes };
}

/**
 * A sugestão de cada linha (Parte 7, "Sugestão"): a automação que casa ou a categoria da última conciliação da mesma
 * descrição do banco, na mesma empresa (a do lançamento ligado). Nada é gravado até Conciliar.
 */
export async function sugestoesDasLinhas(
  empresaId: string, linhas: LinhaBanco[], db: Db = prisma, base?: Awaited<ReturnType<typeof baseDasSugestoes>> | null,
): Promise<Record<string, SugestaoLancamento>> {
  if (!linhas.length) return {};
  const { automacoes, ligacoes } = base ?? await baseDasSugestoes(empresaId, db);
  // Um histórico para cada lado: "PIX" que entra e "PIX" que sai têm a mesma descrição, e a última de um lado não
  // pode apagar a sugestão do outro
  const historico = { entradas: new Map<string, { categoriaId: string; entrada: boolean }>(), saidas: new Map<string, { categoriaId: string; entrada: boolean }>() };
  const doLado = (valor: number) => (valor > 0 ? historico.entradas : historico.saidas);
  for (const l of ligacoes) {
    const categoriaId = l.recebimento?.contaReceber.categoriaId ?? l.pagamento?.contaPagar.categoriaId;
    const chave = chaveDaDescricao(l.extratoItem.descricao);
    const valor = cent(l.extratoItem.valor), lado = doLado(valor);
    if (categoriaId && chave && !lado.has(chave)) lado.set(chave, { categoriaId, entrada: valor > 0 });
  }
  const r: Record<string, SugestaoLancamento> = {};
  for (const l of linhas) { const s = sugestaoDaLinha(l, automacoes, doLado(cent(l.valor))); if (s) r[l.id] = s; }
  return r;
}

// ── Conciliar ────────────────────────────────────────────────────────────────────────────────────

/** A linha da empresa, trancada para a transação, ainda pendente; desfaz as ligações que deixaram de valer */
async function linhaParaConciliar(tx: Tx, empresaId: string, itemId: string, usuarioId: string | null, agora: Date) {
  await tx.$queryRaw`SELECT id FROM extrato_itens WHERE id = ${itemId} AND empresa_id = ${empresaId} FOR UPDATE`;
  const item = await tx.extratoItem.findFirst({
    where: { id: itemId, empresaId },
    select: { id: true, data: true, valor: true, descricao: true, situacao: true, contaBancariaId: true, contaBancaria: { select: { nome: true, ativo: true } } },
  });
  if (!item) throw new ErroConta(404, MSG.itemNaoEncontrado);
  if (item.situacao === "ARQUIVADO") throw new ErroConta(409, MSG.arquivado);
  if (item.situacao === "CONCILIADO") {
    const valendo = await tx.conciliacao.count({ where: { extratoItemId: item.id, ...LIGACAO_VALENDO } });
    if (valendo) throw new ErroConta(409, MSG.jaConciliado);
    // a ligação antiga deixou de valer (estorno, exclusão): fica desfeita, com quem e quando
    await tx.conciliacao.updateMany({ where: { extratoItemId: item.id, desfeitaEm: null }, data: { desfeitaEm: agora, desfeitaPorId: usuarioId } });
  }
  if (!item.contaBancaria.ativo) throw new ErroConta(409, MSG.contaInativa);
  return { ...item, dia: chaveDiaCivil(item.data), centavos: cent(item.valor) };
}
type LinhaTrancada = Awaited<ReturnType<typeof linhaParaConciliar>>;

/** Quem concilia: a pessoa e, quando foi ao importar (sem clique), a marca de automática; `quitadas` junta as contas que a baixa quitou */
interface QuemConcilia { empresaId: string; usuarioId: string | null; automatica?: boolean; quitadas?: string[] }

/** `criou`: o que esta conciliação fez no Frivo (o Desfazer das automáticas devolve cada lançamento a como estava) */
async function ligar(tx: Tx, p: QuemConcilia, item: LinhaTrancada, alvo: { recebimentoId?: string; pagamentoId?: string; transferenciaId?: string }, criou: "BAIXA" | "LANCAMENTO" | null = null) {
  await tx.conciliacao.create({ data: { empresaId: p.empresaId, extratoItemId: item.id, criadoPorId: p.usuarioId, automatica: !!p.automatica, criou, ...alvo } });
  await tx.extratoItem.update({ where: { id: item.id }, data: { situacao: "CONCILIADO" } });
}

function conferirValor(item: LinhaTrancada, entrada: boolean, valor: unknown) {
  if ((item.centavos > 0) !== entrada) throw new ErroConta(409, MSG.sentidoDiferente);
  if (Math.abs(item.centavos) !== cent(valor)) throw new ErroConta(409, MSG.valorDiferente);
}

const OBS = "Conciliação bancária";
const obsDe = (p: QuemConcilia) => (p.automatica ? "Conciliação automática" : OBS);

async function emTransacao<T extends object>(fn: (tx: Tx) => Promise<T>, db: typeof prisma): Promise<Resultado<T>> {
  try {
    return { ok: true, ...(await db.$transaction(fn, { timeout: 20_000 })) };
  } catch (e) {
    if (e instanceof ErroConta) return falha(e.status, e.message);
    if (e instanceof ErroRefEmpresa) return falha(400, e.message);
    // o índice único parcial do banco: o lançamento do Frivo foi ligado por outra pessoa ao mesmo tempo
    if ((e as { code?: string })?.code === "P2002") return falha(409, MSG.parJaConciliado);
    // o banco ainda sem prisma/sql/2027-07-05_receita_sem_cliente.sql: a entrada sem cliente não grava
    if ((e as { code?: string })?.code === "P2011") return falha(400, MSG.cliente, { clienteId: MSG.cliente });
    throw e;
  }
}

/** Depois da transação que valeu: a Confirmação de pagamento das contas quitadas; no lote, todas juntas no fim */
function avisando<T extends object>(quitadas: string[], r: Resultado<T>): Resultado<T> {
  if (r.ok && quitadas.length) agendarJunto("confirmacao-pagamento", quitadas, confirmarQuitadas);
  return r;
}

/** "Conta: Caixa → Banco do Brasil (recebimento de 07/12/2026, conciliação bancária)" no histórico do lançamento */
const mudouDeConta = (antes: string | undefined, item: LinhaTrancada, baixa: "recebimento" | "pagamento", quando: Date) =>
  `Conta: ${antes ?? "(Em branco)"} → ${item.contaBancaria.nome} (${baixa} de ${formatarData(quando)}, conciliação bancária)`;

/**
 * As partes da baixa (centavos) da conta em aberto: do que falta inteiro, com o ajuste único (`ajuste`) ou com o que a
 * pessoa digitou em Revisar valores (juros, multa, desconto, tarifa e baixa parcial). null = o ajuste não serve.
 */
function partesDoPedido(entrada: boolean, falta: number, revisar?: { banco: number; ajuste: AjusteConciliacao } | RevisaoLancamento) {
  if (revisar && "chave" in revisar) {
    const b = baixaRevisada(entrada, reais(falta), revisar);
    if ("erro" in b) throw new ErroConta(409, b.erro);
    return { valor: cent(b.valor), jurosMulta: cent(b.jurosMulta), multa: cent(b.multa), desconto: cent(b.desconto), tarifa: cent(b.tarifa) };
  }
  const partes = partesDaBaixa(entrada, revisar?.banco ?? falta, falta, revisar?.ajuste);
  return partes && { ...partes, multa: 0 };
}

/**
 * Liga um lançamento do Frivo (a chave) à linha trancada, sem conferir o valor: devolve quanto ele vale (centavos).
 * Confere a empresa, a conta, o sentido e se ele já está ligado. A conta em aberto ganha a baixa do que falta, na data
 * e na conta do banco, antes de ligar. `trazer` (Buscar lançamento): o que foi lançado em outra conta vem para a conta
 * do banco; mudar a conta de uma baixa é mexer no lançamento, então pede o poder de lançar daquele lado.
 */
async function ligarChave(
  tx: Tx, p: QuemConcilia, item: LinhaTrancada, alvo: { origem: OrigemCandidato; id: string },
  revisar?: { banco: number; ajuste: AjusteConciliacao } | RevisaoLancamento,
  trazer?: { podeReceber: boolean; podePagar: boolean },
): Promise<number> {
  const conta = item.contaBancariaId;
  const entrada = item.centavos > 0;
  const sentido = (e: boolean) => { if (e !== entrada) throw new ErroConta(409, MSG.sentidoDiferente); };
  if (alvo.origem === "RECEBIMENTO") {
    const r = await tx.contaReceberRecebimento.findFirst({
      where: { id: alvo.id, empresaId: p.empresaId, estornadoEm: null, contaReceber: { excluidaEm: null, status: { not: "CANCELADO" } } },
      select: { id: true, contaReceberId: true, data: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, ...CONTA_DO_CANDIDATO, conciliacoes: { where: { desfeitaEm: null }, select: { id: true } } },
    });
    if (!r) throw new ErroConta(404, MSG.parNaoEncontrado);
    if (r.contaBancariaId !== conta && !trazer) throw new ErroConta(409, MSG.outraConta);
    if (r.conciliacoes.length) throw new ErroConta(409, MSG.parJaConciliado);
    sentido(true);
    if (r.contaBancariaId !== conta) {
      if (!trazer?.podeReceber) throw new ErroConta(403, MSG_TRAZER.semReceber);
      await tx.contaReceberRecebimento.update({ where: { id: r.id }, data: { contaBancariaId: conta } });
      await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: r.contaReceberId, tipo: "EDITADA", detalhe: mudouDeConta(r.contaBancaria?.nome, item, "recebimento", r.data), usuarioId: p.usuarioId }, tx);
    }
    // O boleto baixado pelo valor cheio que o banco creditou líquido: a tarifa entra no recebimento (o Desfazer a tira)
    let dinheiro = dinheiroDoRecebimento(r);
    if (revisar && "chave" in revisar && revisaoMexida(revisar)) {
      if (cent(r.tarifa)) throw new ErroConta(409, MSG_DIFERENCA.comTarifa);
      const t = recebidoComTarifa(dinheiro, revisar);
      if ("erro" in t) throw new ErroConta(409, t.erro);
      await lancarTarifa(tx, { empresaId: p.empresaId, usuarioId: p.usuarioId, recebimento: r, tarifa: t.tarifa });
      dinheiro = t.dinheiro;
    }
    await ligar(tx, p, item, { recebimentoId: r.id });
    return cent(dinheiro);
  }
  if (alvo.origem === "PAGAMENTO") {
    const pg = await tx.pagamentoContaPagar.findFirst({
      where: { id: alvo.id, estornadoEm: null, contaPagar: { empresaId: p.empresaId, status: { not: "CANCELADO" } } },
      select: { id: true, contaPagarId: true, dataPagamento: true, valor: true, ...CONTA_DO_CANDIDATO, conciliacoes: { where: { desfeitaEm: null }, select: { id: true } } },
    });
    if (!pg) throw new ErroConta(404, MSG.parNaoEncontrado);
    if (pg.contaBancariaId !== conta && !trazer) throw new ErroConta(409, MSG.outraConta);
    if (pg.conciliacoes.length) throw new ErroConta(409, MSG.parJaConciliado);
    sentido(false);
    if (pg.contaBancariaId !== conta) {
      if (!trazer?.podePagar) throw new ErroConta(403, MSG_TRAZER.semPagar);
      await tx.pagamentoContaPagar.update({ where: { id: pg.id }, data: { contaBancariaId: conta, banco: item.contaBancaria.nome } });
      await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: pg.contaPagarId, tipo: "EDITADA", detalhe: mudouDeConta(pg.contaBancaria?.nome, item, "pagamento", pg.dataPagamento), usuarioId: p.usuarioId }, tx);
    }
    await ligar(tx, p, item, { pagamentoId: pg.id });
    return cent(pg.valor);
  }
  if (alvo.origem === "TRANSFERENCIA") {
    const t = await tx.transferenciaConta.findFirst({
      where: { id: alvo.id, empresaId: p.empresaId, excluidaEm: null },
      select: { id: true, valor: true, contaOrigemId: true, contaDestinoId: true, conciliacoes: { where: { desfeitaEm: null, extratoItem: { contaBancariaId: conta } }, select: { id: true } } },
    });
    if (!t) throw new ErroConta(404, MSG.parNaoEncontrado);
    if ((entrada ? t.contaDestinoId : t.contaOrigemId) !== conta) {
      throw new ErroConta(409, t.contaOrigemId === conta || t.contaDestinoId === conta ? MSG.sentidoDiferente : MSG.outraConta);
    }
    if (t.conciliacoes.length) throw new ErroConta(409, MSG.parJaConciliado);
    await ligar(tx, p, item, { transferenciaId: t.id });
    return cent(t.valor);
  }
  if (alvo.origem === "RECEBER_ABERTA") {
    const c = await tx.contaReceber.findFirst({ where: { id: alvo.id, empresaId: p.empresaId, excluidaEm: null }, select: { contaBancariaId: true, valor: true, valorRecebido: true, status: true } });
    if (!c || !(STATUS_RECEBER_ABERTA as readonly string[]).includes(c.status)) throw new ErroConta(404, MSG.parNaoEncontrado);
    if (c.contaBancariaId && c.contaBancariaId !== conta && !trazer) throw new ErroConta(409, MSG.outraConta);
    sentido(true);
    const falta = cent(c.valor) - cent(c.valorRecebido);
    // A baixa de sempre (trava a conta, confere o saldo): do que falta (a conta sai quitada), ou a revisada (juros,
    // desconto, tarifa ou só uma parte: o resto fica em aberto)
    const partes = partesDoPedido(true, falta, revisar);
    if (!partes) throw new ErroConta(409, MSG_REVISAR.ajusteInvalido);
    const b = await registrarRecebimento(tx, {
      empresaId: p.empresaId, contaId: alvo.id, valor: reais(partes.valor), data: item.data, contaBancariaId: conta,
      jurosMulta: reais(partes.jurosMulta), multa: reais(partes.multa), desconto: reais(partes.desconto), tarifa: reais(partes.tarifa),
      origem: "MANUAL", observacao: obsDe(p), usuarioId: p.usuarioId, peloExtrato: true,
    });
    if (b.quitou) p.quitadas?.push(alvo.id);
    await ligar(tx, p, item, { recebimentoId: b.recebimentoId }, "BAIXA");
    return partes.valor + partes.jurosMulta - partes.desconto - partes.tarifa;
  }
  const c = await tx.contaPagar.findFirst({ where: { id: alvo.id, empresaId: p.empresaId }, select: { contaBancariaId: true, saldoRestante: true, status: true } });
  if (!c || !(STATUS_PAGAR_ABERTA as readonly string[]).includes(c.status)) throw new ErroConta(404, MSG.parNaoEncontrado);
  if (c.contaBancariaId && c.contaBancariaId !== conta && !trazer) throw new ErroConta(409, MSG.outraConta);
  sentido(false);
  const falta = cent(c.saldoRestante);
  const partes = partesDoPedido(false, falta, revisar);
  if (!partes) throw new ErroConta(409, MSG_REVISAR.ajusteInvalido);
  const b = await registrarPagamentoPagar(tx, {
    empresaId: p.empresaId, contaId: alvo.id,
    pagamento: {
      valor: reais(partes.valor), dataPagamento: item.data, contaBancariaId: conta, banco: item.contaBancaria.nome, observacao: obsDe(p),
      jurosMulta: reais(partes.jurosMulta), multa: reais(partes.multa), desconto: reais(partes.desconto), usuarioId: p.usuarioId, peloExtrato: true,
    },
  });
  await ligar(tx, p, item, { pagamentoId: b.pagamento.id }, "BAIXA");
  return partes.valor;
}

/**
 * Concilia a linha do banco com um ou mais lançamentos do Frivo (as chaves: "r:", "p:", "t:", "cr:" ou "cp:" e o id).
 * Mesma conta, mesmo sentido, e a soma igual ao valor do banco (o Buscar lançamento junta mais de um: um depósito que
 * paga duas contas). A conta em aberto ganha a baixa do que falta antes de ligar. Tudo numa transação: se a soma não
 * fecha, nada fica.
 */
export async function conciliar(
  p: {
    empresaId: string; usuarioId: string | null; automatica?: boolean; itemId: string; chave?: string; chaves?: string[]; ajuste?: AjusteConciliacao | null;
    /** Revisar valores: juros, multa, desconto, tarifa e baixa parcial de cada conta em aberto escolhida */
    revisoes?: RevisaoLancamento[];
    /** Buscar lançamento: aceita o que foi lançado em outra conta (a baixa vem para a conta do banco) */
    trazerDeOutraConta?: boolean;
    /** Caçada CO-1: as rotas passam o que a pessoa pode lançar; false recusa a conta em aberto daquele lado */
    podeReceber?: boolean; podePagar?: boolean;
  },
  agora = new Date(), db: typeof prisma = prisma,
): Promise<Resultado<{ itemId: string }>> {
  const chaves = p.chaves ?? (p.chave ? [p.chave] : []);
  if (!chaves.length) return falha(400, MSG_F11.nenhum);
  if (new Set(chaves).size !== chaves.length) return falha(400, MSG_F11.repetido);
  const alvos = chaves.map(lerChave);
  if (alvos.some((a) => !a)) return falha(400, MSG.parNaoEncontrado);
  // Caçada CO-1: a conta em aberto ganha a baixa aqui; sem o poder de lançar daquele lado, só o lançamento já baixado
  if (p.podeReceber === false && alvos.some((a) => a!.origem === "RECEBER_ABERTA")) return falha(403, SEM_PERMISSAO_RECEITA_CONCILIACAO);
  if (p.podePagar === false && alvos.some((a) => a!.origem === "PAGAR_ABERTA")) return falha(403, SEM_PERMISSAO_DESPESA_CONCILIACAO);
  // Revisar valores: a diferença vai para a (única) conta em aberto escolhida, ligada por último
  const abertas = alvos.filter((a) => a!.origem === "RECEBER_ABERTA" || a!.origem === "PAGAR_ABERTA");
  if (p.ajuste && abertas.length !== 1) return falha(409, MSG_REVISAR.umaAberta);
  const revisoes = new Map((p.revisoes ?? []).map((r) => [r.chave, r]));
  // A conta em aberto se revisa inteira; o recebimento já lançado, só com a tarifa, que é mexer nele: pede o poder de lançar
  const recebidos = alvos.filter((a) => a!.origem === "RECEBIMENTO");
  if ([...revisoes.keys()].some((k) => !chaves.includes(k) || ![...abertas, ...recebidos].some((a) => a!.id === lerChave(k)?.id))) return falha(409, MSG_REVISAR.soAberta);
  if (p.podeReceber === false && recebidos.some((a) => revisoes.has(`r:${a!.id}`))) return falha(403, SEM_PERMISSAO_RECEITA_CONCILIACAO);
  const trazer = p.trazerDeOutraConta ? { podeReceber: p.podeReceber !== false, podePagar: p.podePagar !== false } : undefined;
  const quem = { empresaId: p.empresaId, usuarioId: p.usuarioId, automatica: p.automatica, quitadas: [] as string[] };
  return avisando(quem.quitadas, await emTransacao(async (tx) => {
    const item = await linhaParaConciliar(tx, p.empresaId, p.itemId, p.usuarioId, agora);
    let soma = 0;
    if (p.ajuste) {
      for (const alvo of alvos) if (alvo !== abertas[0]) soma += await ligarChave(tx, quem, item, alvo!, undefined, trazer);
      const banco = Math.abs(item.centavos) - soma;
      if (banco <= 0) throw new ErroConta(409, MSG_REVISAR.semDiferenca);
      soma += await ligarChave(tx, quem, item, abertas[0]!, { banco, ajuste: p.ajuste }, trazer);
    } else {
      for (const [i, alvo] of alvos.entries()) soma += await ligarChave(tx, quem, item, alvo!, revisoes.get(chaves[i]), trazer);
    }
    if (soma !== Math.abs(item.centavos)) throw new ErroConta(409, chaves.length > 1 || revisoes.size ? MSG_F11.diferenca : MSG.valorDiferente);
    return { itemId: item.id };
  }, db));
}

/** Uma linha do lote: o par encontrado, o Novo lançamento já preenchido ou a Nova transferência já preenchida */
export type LinhaDoLote = { itemId: string } & (
  | { chave: string } | { novo: DadosNovoLancamento } | { transferencia: { outraContaId: string; descricao?: string | null } });

/** Das linhas do lote, as que têm devolução entre as pendentes da conta: a mesma regra da conciliação automática */
async function devolvidasDoLote(empresaId: string, ids: string[], db: typeof prisma): Promise<Set<string>> {
  const contas = await db.extratoItem.groupBy({ by: ["contaBancariaId"], where: { empresaId, id: { in: ids } } });
  const devolvidas = new Set<string>();
  for (const { contaBancariaId } of contas) {
    const itens = await db.extratoItem.findMany({
      where: { empresaId, contaBancariaId, ...ITEM_PENDENTE },
      select: { id: true, data: true, valor: true, descricao: true, documento: true },
    });
    for (const id of linhasComDevolucao(itens.map(linhaDaTela))) devolvidas.add(id);
  }
  return devolvidas;
}

/**
 * Lote do Conciliar (a barra de seleção): cada linha na sua transação, pelo mesmo caminho do Conciliar de uma linha
 * só; o que não der, volta com o motivo e não segura os outros. `recusa` (a rota): o que esta pessoa não pode, por linha.
 */
export async function conciliarLote(
  p: { empresaId: string; usuarioId: string | null; pares: LinhaDoLote[]; podeReceber?: boolean; podePagar?: boolean; marcarTipo?: { usuarioNome: string; permite: Permite }; recusa?: (l: LinhaDoLote) => Promise<string | null> },
  agora = new Date(), db: typeof prisma = prisma,
) {
  const feitos: string[] = [];
  const falhas: { itemId: string; erro: string }[] = [];
  const quem = { empresaId: p.empresaId, usuarioId: p.usuarioId, podeReceber: p.podeReceber, podePagar: p.podePagar };
  const devolvidas = await devolvidasDoLote(p.empresaId, p.pares.map((l) => l.itemId), db);
  // Os avisos aos clientes saem no fim do lote, um e-mail por cliente
  await comLoteDePush(async () => {
    for (const l of p.pares) {
      const recusa = (devolvidas.has(l.itemId) ? MSG_DEVOLUCAO.lote : null) ?? await p.recusa?.(l);
      if (recusa) { falhas.push({ itemId: l.itemId, erro: recusa }); continue; }
      const r = "chave" in l ? await conciliar({ ...quem, itemId: l.itemId, chave: l.chave }, agora, db)
        : "novo" in l ? await novoLancamento({ ...quem, marcarTipo: p.marcarTipo, itemId: l.itemId, dados: l.novo }, agora, db)
        : await novaTransferencia({ empresaId: p.empresaId, usuarioId: p.usuarioId, itemId: l.itemId, ...l.transferencia }, agora, db);
      if (r.ok) feitos.push(l.itemId); else falhas.push({ itemId: l.itemId, erro: r.erro });
    }
  });
  return { feitos, falhas };
}

// ── Novo lançamento e Nova transferência ─────────────────────────────────────────────────────────

export interface DadosNovoLancamento {
  descricao: string;
  categoriaId: string;
  /** Cliente (recebimento) ou fornecedor (pagamento), os dois opcionais, como no Conta Azul */
  contraparteId?: string | null;
  centroCustoId?: string | null;
}

/**
 * Novo lançamento a partir da linha do banco: a receita (com ou sem cliente) ou a despesa, já recebida ou paga na data,
 * no valor e na conta da linha, e já conciliada. Valor, data e conta nunca são digitados: vêm do banco.
 */
export async function novoLancamento(p: { empresaId: string; usuarioId: string | null; automatica?: boolean; itemId: string; dados: DadosNovoLancamento; podeReceber?: boolean; podePagar?: boolean; marcarTipo?: { usuarioNome: string; permite: Permite } }, agora = new Date(), db: typeof prisma = prisma): Promise<Resultado<{ itemId: string; contaId: string }>> {
  let d = p.dados;
  const previa = await db.extratoItem.findFirst({ where: { id: p.itemId, empresaId: p.empresaId }, select: { valor: true } });
  if (!previa) return falha(404, MSG.itemNaoEncontrado);
  const entrada = cent(previa.valor) > 0;
  // Caçada CO-1: o Novo lançamento cria a conta e a baixa; conciliar sozinho não dá esse poder
  if (entrada && p.podeReceber === false) return falha(403, SEM_PERMISSAO_RECEITA_CONCILIACAO);
  if (!entrada && p.podePagar === false) return falha(403, SEM_PERMISSAO_DESPESA_CONCILIACAO);
  const campos: Record<string, string> = {};
  if (!d.descricao?.trim()) campos.descricao = MSG.descricao;
  if (!d.categoriaId) campos.categoriaId = MSG.categoria;
  if (Object.keys(campos).length) return falha(400, Object.values(campos)[0], campos);

  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>, centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>> = {};
  let cliente: { cpfCnpj: string | null } | null = null;
  const papel = entrada ? "cliente" as const : "fornecedor" as const;
  const campoContraparte = entrada ? "clienteId" : "fornecedorId";
  const marca = escolhaMarcaTipo(papel, d.contraparteId);
  try {
    categoria = await categoriaParaGravar(d.categoriaId, p.empresaId, null, entrada ? "RECEITA" : "DESPESA");
    centro = await centroCustoParaGravar(d.centroCustoId || null, p.empresaId);
    // Cadastro único, fase 2: a entrada ligada a quem é só Fornecedor ganha a etiqueta Cliente; a saída ligada a quem é
    // só Cliente ganha a etiqueta Fornecedor (com a linha no Histórico do cadastro). Aqui só confere (permissão,
    // empresa, inativo), sem gravar; a etiqueta é marcada na MESMA transação que cria a conta e a baixa
    if (marca) {
      if (!p.marcarTipo) return falha(403, "Sem permissão para marcar o tipo do cadastro. Fale com o administrador.", { [campoContraparte]: "Sem permissão para marcar o tipo do cadastro. Fale com o administrador." });
      const r = await conferirEscolhaSemGravar(db, { empresaId: p.empresaId, usuarioId: p.usuarioId, usuarioNome: p.marcarTipo.usuarioNome }, papel, d.contraparteId, p.marcarTipo.permite);
      if (!r.ok) return falha(r.status, r.motivo, { [campoContraparte]: r.motivo });
    } else if (entrada) {
      cliente = d.contraparteId ? await db.cliente.findFirst({ where: { id: d.contraparteId, empresaId: p.empresaId }, select: { cpfCnpj: true } }) : null;
      if (d.contraparteId && !cliente) return falha(400, "Cliente não encontrado. Atualize a página.", { clienteId: "Cliente não encontrado. Atualize a página." });
    } else fornecedor = await fornecedorParaGravar(d.contraparteId || null, p.empresaId);
  } catch (e) {
    if (e instanceof ErroRefEmpresa) return falha(400, e.message);
    throw e;
  }
  const descricao = d.descricao.trim().slice(0, 300);
  const quitadas: string[] = [];
  return avisando(quitadas, await emTransacao(async (tx) => {
    const item = await linhaParaConciliar(tx, p.empresaId, p.itemId, p.usuarioId, agora);
    await exigirMesAberto(tx, p.empresaId, [item.data]);
    const valor = reais(Math.abs(item.centavos));
    if (marca && p.marcarTipo) {
      // A etiqueta que falta, junto com a conta: se a linha já foi conciliada por outra pessoa, nada fica marcado
      const r = await resolverEscolha(tx, { empresaId: p.empresaId, usuarioId: p.usuarioId, usuarioNome: p.marcarTipo.usuarioNome }, papel, d.contraparteId, p.marcarTipo.permite);
      if (!r.ok || !r.id) throw new ErroConta(r.ok ? 400 : r.status, r.ok ? "Cadastro não encontrado. Atualize a página." : r.motivo);
      d = { ...d, contraparteId: r.id };
      if (entrada) cliente = await tx.cliente.findFirst({ where: { id: r.id, empresaId: p.empresaId }, select: { cpfCnpj: true } });
      else {
        const f = await tx.fornecedor.findFirst({ where: { id: r.id, empresaId: p.empresaId }, select: { nome: true, documento: true } });
        fornecedor = { fornecedorId: r.id, nome: f?.nome ?? "", documento: f?.documento ?? null };
      }
    }
    if (entrada) {
      const conta = await tx.contaReceber.create({
        data: {
          empresaId: p.empresaId, clienteId: d.contraparteId || null, numero: await proximoNumeroContaReceber(p.empresaId, tx), descricao,
          categoriaId: categoria.categoriaId ?? null, categoria: categoria.nome ?? null, centroCustoId: centro.centroCustoId ?? null,
          valor, status: "A_RECEBER", dataVencimento: item.data, dataCompetencia: item.data, contaBancariaId: item.contaBancariaId,
          banco: item.contaBancaria.nome, clienteCnpj: cliente?.cpfCnpj ?? null,
        },
        select: { id: true },
      });
      await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: conta.id, tipo: "CRIADA", detalhe: obsDe(p), usuarioId: p.usuarioId }, tx);
      const b = await registrarRecebimento(tx, {
        empresaId: p.empresaId, contaId: conta.id, valor, data: item.data, contaBancariaId: item.contaBancariaId, origem: "MANUAL", observacao: obsDe(p), usuarioId: p.usuarioId, peloExtrato: true,
      });
      if (b.quitou) quitadas.push(conta.id);
      await ligar(tx, p, item, { recebimentoId: b.recebimentoId }, "LANCAMENTO");
      return { itemId: item.id, contaId: conta.id };
    }
    // Aprovar pagamento: o lançamento novo nasceria pago, sem ninguém aprovar
    if (await exigeAprovacao(p.empresaId, tx)) throw new ErroConta(409, MSG_APROVACAO.criarPaga);
    const conta = await tx.contaPagar.create({
      data: {
        empresaId: p.empresaId, numero: await proximoNumeroContaPagar(p.empresaId, tx), descricao,
        fornecedorId: fornecedor.fornecedorId ?? null, fornecedor: fornecedor.nome ?? "", fornecedorCnpj: fornecedor.documento ?? null,
        // A competência é a data do banco, como na receita acima (sem ela, o Clonar abria com a competência vazia)
        valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE", dataVencimento: item.data, dataCompetencia: item.data,
        contaBancariaId: item.contaBancariaId, categoriaId: categoria.categoriaId ?? null, centroCustoId: centro.centroCustoId ?? null,
        criadoPorId: p.usuarioId ?? null,
      },
      select: { id: true },
    });
    const b = await registrarPagamentoPagar(tx, {
      empresaId: p.empresaId, contaId: conta.id,
      pagamento: { valor, dataPagamento: item.data, contaBancariaId: item.contaBancariaId, banco: item.contaBancaria.nome, observacao: obsDe(p), jurosMulta: 0, usuarioId: p.usuarioId, peloExtrato: true },
    });
    await ligar(tx, p, item, { pagamentoId: b.pagamento.id }, "LANCAMENTO");
    return { itemId: item.id, contaId: conta.id };
  }, db));
}

/**
 * Nova transferência a partir da linha do banco: a transferência da Parte 3 entre esta conta e a outra, na data, no
 * valor e com a descrição da linha (entrada: veio da outra conta; saída: foi para ela), já conciliada deste lado. Na
 * outra conta, a linha do banco dela acha esta transferência como par.
 */
export async function novaTransferencia(p: { empresaId: string; usuarioId: string | null; itemId: string; outraContaId: string; descricao?: string | null }, agora = new Date(), db: typeof prisma = prisma): Promise<Resultado<{ itemId: string; transferenciaId: string }>> {
  if (!p.outraContaId) return falha(400, MSG.outraContaTransferencia, { outraContaId: MSG.outraContaTransferencia });
  return emTransacao(async (tx) => {
    const item = await linhaParaConciliar(tx, p.empresaId, p.itemId, p.usuarioId, agora);
    if (p.outraContaId === item.contaBancariaId) throw new ErroConta(400, MSG.mesmaConta);
    const entrada = item.centavos > 0;
    const r = await criarTransferencia(p.empresaId, p.usuarioId, {
      contaOrigemId: entrada ? p.outraContaId : item.contaBancariaId, contaDestinoId: entrada ? item.contaBancariaId : p.outraContaId,
      data: item.dia, valor: reais(Math.abs(item.centavos)), descricao: (p.descricao?.trim() || item.descricao).slice(0, 300),
    }, agora, tx);
    if (!r.ok) throw new ErroConta(r.status, r.campos ? Object.values(r.campos)[0] : r.erro);
    await ligar(tx, p, item, { transferenciaId: r.id }, "LANCAMENTO");
    return { itemId: item.id, transferenciaId: r.id };
  }, db);
}

// ── Arquivar, restaurar, excluir ─────────────────────────────────────────────────────────────────

/** Arquivar: a linha pendente sai das pendentes e vai para "Lançamentos arquivados" (volta pelo Restaurar) */
export async function arquivarItens(empresaId: string, usuarioId: string | null, ids: string[], agora = new Date(), db: Db = prisma) {
  const r = await db.extratoItem.updateMany({ where: { id: { in: ids }, empresaId, ...ITEM_PENDENTE }, data: { situacao: "ARQUIVADO", arquivadoEm: agora, arquivadoPorId: usuarioId, arquivadoMotivo: null } });
  return r.count;
}
/** Restaurar: a linha arquivada volta para as pendentes */
export async function restaurarItens(empresaId: string, ids: string[], db: Db = prisma) {
  const r = await db.extratoItem.updateMany({ where: { id: { in: ids }, empresaId, situacao: "ARQUIVADO" }, data: { situacao: "PENDENTE", arquivadoEm: null, arquivadoPorId: null, arquivadoMotivo: null } });
  return r.count;
}
// Linha do banco nunca se exclui (como no Conta Azul): o que não serve fica arquivado, e volta pelo Restaurar.
// Apagar faria a linha voltar a cada nova importação do mesmo período.

export interface LinhaArquivada extends LinhaBanco {
  arquivadoEm: string | null;
  /** Arquivada sozinha na importação: a conta já tinha a mesma linha, com outro identificador do banco */
  repetida: boolean;
}

/** Lançamentos arquivados da conta no período, e o mês mais antigo com arquivadas fora dele (o aviso da janela) */
export async function arquivadosDaConta(empresaId: string, contaId: string, dias: { de: string; ate: string }, q = "", db: Db = prisma) {
  const faixa = { gte: diaGravado(dias.de), lte: diaGravado(dias.ate) };
  const [itens, fora] = await Promise.all([
    db.extratoItem.findMany({
      where: { empresaId, contaBancariaId: contaId, situacao: "ARQUIVADO", data: faixa },
      select: { id: true, data: true, valor: true, descricao: true, documento: true, arquivadoEm: true, arquivadoMotivo: true }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    }),
    db.extratoItem.findMany({ where: { empresaId, contaBancariaId: contaId, situacao: "ARQUIVADO", NOT: { data: faixa } }, select: { data: true } }),
  ]);
  const t = semAcento(q);
  const linhas: LinhaArquivada[] = itens
    .map((i) => ({ ...linhaDaTela(i), arquivadoEm: i.arquivadoEm ? i.arquivadoEm.toISOString() : null, repetida: i.arquivadoMotivo === MOTIVO_REPETIDA }))
    .filter((l) => !t || semAcento(l.descricao).includes(t) || semAcento(l.documento ?? "").includes(t));
  const meses = [...new Set(fora.map((f) => chaveDiaCivil(f.data).slice(0, 7)))].sort();
  return { linhas, outrosMeses: meses.map((mes) => ({ mes, quantidade: fora.filter((f) => chaveDiaCivil(f.data).startsWith(mes)).length })) };
}

// ── F11: Buscar lançamento ───────────────────────────────────────────────────────────────────────

/**
 * Buscar lançamento: os lançamentos do Frivo do mesmo sentido da linha, ainda sem conciliação, de todas as contas (ou
 * da conta escolhida), no período pedido (sem `de` e `ate`: todo o período), com a pesquisa na descrição, no cliente ou
 * fornecedor e no número, e a situação. Vêm no máximo TETO_BUSCA, os de mesmo valor e data mais perto primeiro; `total`
 * diz quantos são.
 */
export async function buscarLancamentos(empresaId: string, itemId: string, filtro: FiltroBusca, db: Db = prisma, semFolha = false) {
  const item = await db.extratoItem.findFirst({ where: { id: itemId, empresaId }, select: { id: true, data: true, valor: true, descricao: true, documento: true, contaBancariaId: true } });
  if (!item) return null;
  const linha = linhaDaTela(item);
  const todos = await candidatosDaConta(empresaId, item.contaBancariaId, filtro.de || "1900-01-01", filtro.ate || "2999-12-31", [], db, semFolha, chaveDiaCivil(item.data), { conta: filtro.conta || null });
  const servem = servirNaBusca(linha, todos, filtro);
  /* A conta em aberto com vencimento fora do período. Sem pesquisa, a do mesmo valor (a atrasada paga agora); com
     pesquisa que não achou nada, a do nome procurado, de qualquer valor (o adiantamento de uma nota que ainda vence) */
  const q = (filtro.q ?? "").trim();
  const procurar = !!filtro.de && !!filtro.ate && !filtro.situacao && (!q || !servem.length);
  const longe = procurar ? await candidatosDaConta(
    empresaId, item.contaBancariaId, somarDias(linha.dia, -DIAS_ATRASADA), somarDias(linha.dia, DIAS_ANTECIPADA), q ? [] : [cent(Math.abs(linha.valor))],
    db, semFolha, chaveDiaCivil(item.data), { conta: filtro.conta || null },
  ) : [];
  const fora = q ? foraPelaPesquisa(linha, longe, q) : foraDoPeriodo(linha, longe, servem);
  return { linha, contaId: item.contaBancariaId, total: servem.length, candidatos: servem.slice(0, TETO_BUSCA), fora };
}

// ── F11: Desfazer conciliação (Desvincular) ─────────────────────────────────────────────────────

/**
 * Desfaz a conciliação da linha do banco: as ligações ficam guardadas como desfeitas (quem e quando), a linha volta
 * para as pendentes e o lançamento do Frivo fica como está (a baixa feita ao conciliar não se desfaz sozinha).
 * As rotas usam o desfazer com as 3 opções do Conta Azul (lib/financeiro/conciliacao-desfazer-server), que faz isto
 * no modo MANTER.
 */
export async function desfazerConciliacao(p: { empresaId: string; usuarioId: string | null; itemId: string }, agora = new Date(), db: typeof prisma = prisma): Promise<Resultado<{ itemId: string }>> {
  return emTransacao(async (tx) => {
    await tx.$queryRaw`SELECT id FROM extrato_itens WHERE id = ${p.itemId} AND empresa_id = ${p.empresaId} FOR UPDATE`;
    const item = await tx.extratoItem.findFirst({ where: { id: p.itemId, empresaId: p.empresaId }, select: { id: true, situacao: true } });
    if (!item) throw new ErroConta(404, MSG.itemNaoEncontrado);
    const r = await tx.conciliacao.updateMany({ where: { extratoItemId: item.id, empresaId: p.empresaId, desfeitaEm: null }, data: { desfeitaEm: agora, desfeitaPorId: p.usuarioId } });
    if (!r.count && item.situacao !== "CONCILIADO") throw new ErroConta(409, MSG_F11.naoConciliado);
    await tx.extratoItem.update({ where: { id: item.id }, data: { situacao: "PENDENTE" } });
    return { itemId: item.id };
  }, db);
}

export type TipoConciliacao = "MANUAL" | "AUTOMATICA";

/** Os movimentos do extrato ("r-", "p-", "ts-", "te-") com conciliação valendo, e se foi manual ou automática: o selo e o filtro do extrato */
export async function movimentosConciliados(empresaId: string, ids: string[], db: Db = prisma): Promise<Map<string, TipoConciliacao>> {
  const rec: string[] = [], pag: string[] = [], tra: string[] = [];
  for (const id of ids) {
    const m = movimentoDoExtrato(id);
    if (m?.recebimentoId) rec.push(m.recebimentoId); else if (m?.pagamentoId) pag.push(m.pagamentoId); else if (m?.transferenciaId) tra.push(m.transferenciaId);
  }
  if (!rec.length && !pag.length && !tra.length) return new Map();
  // Em lotes (lib/lotes-ids): com anos de extrato, a lista de ids passa do limite de parâmetros do PostgreSQL
  const consultas = [
    ...lotesDeIds([...new Set(rec)]).map((ids) => ({ recebimentoId: { in: ids } })),
    ...lotesDeIds([...new Set(pag)]).map((ids) => ({ pagamentoId: { in: ids } })),
    ...lotesDeIds([...new Set(tra)]).map((ids) => ({ transferenciaId: { in: ids } })),
  ];
  const ligs = (await Promise.all(consultas.map((ou) => db.conciliacao.findMany({
    where: { empresaId, ...LIGACAO_VALENDO, OR: [ou] },
    select: { automatica: true, recebimentoId: true, pagamentoId: true, transferenciaId: true, extratoItem: { select: { contaBancariaId: true } }, transferencia: { select: { contaOrigemId: true, contaDestinoId: true } } },
  })))).flat();
  const r = new Map<string, TipoConciliacao>();
  for (const l of ligs) {
    const tipo = l.automatica ? "AUTOMATICA" : "MANUAL";
    if (l.recebimentoId) r.set(`r-${l.recebimentoId}`, tipo);
    if (l.pagamentoId) r.set(`p-${l.pagamentoId}`, tipo);
    if (l.transferenciaId && l.transferencia) {
      if (l.extratoItem.contaBancariaId === l.transferencia.contaOrigemId) r.set(`ts-${l.transferenciaId}`, tipo);
      if (l.extratoItem.contaBancariaId === l.transferencia.contaDestinoId) r.set(`te-${l.transferenciaId}`, tipo);
    }
  }
  return r;
}

// ── F11: Automações ─────────────────────────────────────────────────────────────────────────────

/** O corpo das rotas de automação (o resto é conferido em salvarAutomacao) */
export const schemaAutomacao = z.object({
  tipo: z.string().max(10), nome: z.string().max(80).nullish(), texto: z.string().max(120).optional(), descricao: z.string().max(300).nullish(),
  condicoes: z.array(z.object({ campo: z.string().max(20), operador: z.string().max(20), valor: z.string().max(MAX_TEXTO_CONDICAO) })).max(MAX_CONDICOES).optional(),
  conciliar: z.boolean().optional(),
  categoriaId: z.string().max(40).nullish(), contraparteId: z.string().max(40).nullish(), centroCustoId: z.string().max(40).nullish(),
  ativo: z.boolean().optional(),
});

export interface DadosAutomacao {
  tipo: string;
  nome?: string | null;
  /** A regra de um texto só (a tela antiga); com `condicoes`, não é usado */
  texto?: string;
  condicoes?: { campo: string; operador: string; valor: string }[];
  /** Ao importar, cria o lançamento e concilia sozinha */
  conciliar?: boolean;
  descricao?: string | null;
  categoriaId?: string | null;
  contraparteId?: string | null;
  centroCustoId?: string | null;
  ativo?: boolean;
}

/** Cria (sem id) ou edita a automação; a categoria, o cliente/fornecedor e o centro de custo são da empresa */
export async function salvarAutomacao(p: { empresaId: string; usuarioId: string | null; id?: string; dados: DadosAutomacao; escopo?: EscopoAutomacao }, db: typeof prisma = prisma): Promise<Resultado<{ id: string }>> {
  const d = p.dados, escopo = p.escopo ?? "EXTRATO";
  const tipo = (TIPOS_AUTOMACAO as readonly string[]).includes(d.tipo) ? (d.tipo as "RECEITA" | "DESPESA") : null;
  const campos: Record<string, string> = {};
  if (!tipo) campos.tipo = "Escolha Receita ou Despesa.";
  const condicoes: CondicaoAutomacao[] | null = d.condicoes ? lerCondicoes(d.condicoes, escopo === "EXTRATO" ? CAMPOS_CONDICAO : CAMPOS_CONDICAO_DOCUMENTO) : null;
  if (condicoes) {
    if (!condicoes.length || condicoes.length !== d.condicoes!.length) campos.condicoes = MSG_REGRA.condicao;
    for (const [i, erro] of Object.entries(errosDasCondicoes(condicoes))) campos[`condicoes.${i}`] = erro;
  } else if (!d.texto?.trim()) campos.texto = MSG_F11.texto;
  // Criar o lançamento sozinha pede a categoria: o Novo lançamento não sai sem ela
  if (d.conciliar && !d.categoriaId) campos.categoriaId = escopo === "EXTRATO" ? MSG_REGRA.categoria : MSG_REGRA.categoriaDocumento;
  if (Object.keys(campos).length) return falha(400, Object.values(campos)[0], campos);
  if (p.id && !(await db.conciliacaoAutomacao.findFirst({ where: { id: p.id, empresaId: p.empresaId, escopo }, select: { id: true } }))) return falha(404, MSG_F11.automacaoNaoEncontrada);
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>, centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let clienteId: string | null = null, fornecedorId: string | null = null;
  try {
    categoria = await categoriaParaGravar(d.categoriaId || null, p.empresaId, null, tipo!);
    centro = await centroCustoParaGravar(d.centroCustoId || null, p.empresaId);
    if (d.contraparteId) {
      if (tipo === "RECEITA") {
        const c = await db.cliente.findFirst({ where: { id: d.contraparteId, empresaId: p.empresaId }, select: { id: true } });
        if (!c) return falha(400, "Cliente não encontrado. Atualize a página.", { contraparteId: "Cliente não encontrado. Atualize a página." });
        clienteId = c.id;
      } else fornecedorId = (await fornecedorParaGravar(d.contraparteId, p.empresaId)).fornecedorId ?? null;
    }
  } catch (e) {
    if (e instanceof ErroRefEmpresa) return falha(400, e.message);
    throw e;
  }
  // O `texto` da regra com condições é o primeiro texto delas: o nome de reserva e o desempate de quem nunca ordenou
  const primeiro = condicoes?.find((c) => c.campo !== "VALOR" && c.operador !== "NAO_CONTEM");
  const texto = condicoes ? (primeiro ? textosDaCondicao(primeiro.valor)[0] : condicaoPorExtenso(condicoes[0], escopo === "EXTRATO" ? undefined : ROTULO_CONDICAO_DOCUMENTO)) : d.texto!.trim();
  const dados = {
    tipo: tipo!, nome: d.nome?.trim().slice(0, 80) || null, texto: texto.slice(0, 120), condicoes: condicoes ? (condicoes as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    conciliar: d.conciliar ?? false, descricao: d.descricao?.trim().slice(0, 300) || null,
    categoriaId: categoria.categoriaId ?? null, clienteId, fornecedorId, centroCustoId: centro.centroCustoId ?? null, ativo: d.ativo ?? true,
  };
  const a = p.id
    ? await db.conciliacaoAutomacao.update({ where: { id: p.id }, data: dados, select: { id: true } })
    : await db.conciliacaoAutomacao.create({ data: { ...dados, escopo, ordem: await proximaOrdem(p.empresaId, db, escopo), empresaId: p.empresaId, criadoPorId: p.usuarioId }, select: { id: true } });
  return { ok: true, id: a.id };
}

const MSG_REGRA = {
  condicao: "Informe ao menos uma condição.",
  categoria: "Escolha a categoria: a regra que concilia sozinha cria o lançamento com ela.",
  categoriaDocumento: "Escolha a categoria: a regra que grava sozinha cria a conta com ela.",
  ordem: "A lista de automações mudou. Abra de novo para ordenar.",
} as const;

/** A regra nova entra no fim da ordem; enquanto ninguém ordenou (tudo 0), segue 0 e a mais específica vale primeiro */
async function proximaOrdem(empresaId: string, db: Db, escopo: EscopoAutomacao) {
  const maior = (await db.conciliacaoAutomacao.aggregate({ where: { empresaId, escopo }, _max: { ordem: true } }))._max.ordem ?? 0;
  return maior > 0 ? maior + 1 : 0;
}

/** Ordenar automações: todas as regras da empresa, na ordem em que valem */
export async function ordenarAutomacoes(empresaId: string, ids: string[], db: typeof prisma = prisma, escopo: EscopoAutomacao = "EXTRATO"): Promise<Resultado> {
  return emTransacao(async (tx) => {
    const daEmpresa = new Set((await tx.conciliacaoAutomacao.findMany({ where: { empresaId, escopo }, select: { id: true } })).map((a) => a.id));
    if (new Set(ids).size !== ids.length || ids.length !== daEmpresa.size || ids.some((id) => !daEmpresa.has(id))) throw new ErroConta(409, MSG_REGRA.ordem);
    for (const [i, id] of ids.entries()) await tx.conciliacaoAutomacao.updateMany({ where: { id, empresaId }, data: { ordem: i + 1 } });
    return {};
  }, db);
}

export async function excluirAutomacao(empresaId: string, id: string, db: Db = prisma, escopo: EscopoAutomacao = "EXTRATO"): Promise<boolean> {
  return (await db.conciliacaoAutomacao.deleteMany({ where: { id, empresaId, escopo } })).count > 0;
}
