/**
 * Medição do CONTRATO — o núcleo único que monta e grava a cobrança de uma competência. Usado pelo
 * "Gerar medições do mês" (uma medição por cliente, com os contratos dele) e pela rotina automática
 * (D3: uma medição por contrato). Mesmas travas nos dois caminhos:
 * - contratos TRANCADOS (FOR UPDATE, por id) e a cobrança da competência conferida de novo lá dentro:
 *   o botão e a rotina ao mesmo tempo não cobram o mesmo contrato duas vezes;
 * - OS e orçamentos consolidados trancados (`travarParaFaturar`);
 * - número da medição sob trava por empresa+ano (sem colisão entre os dois caminhos).
 */
import { Prisma, type Cliente, type Contrato, type ContratoItem } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emLotesDeIds } from "@/lib/lotes-ids";
import { calcularVencimento } from "@/lib/medicao-helpers";
import { itensFaturaveisDaOs, type itensFaturaveisDasOs, orcamentoJaFaturado, osJaFaturada, travarParaFaturar } from "@/lib/faturamento-os";
import { detalheSoEstaParcela } from "@/lib/contratos/valor-contrato";
import { valoresPrevistos as previstosDosContratos, valoresVigentes, valorProprioDaConta } from "@/lib/contratos/valor-parcela-server";
import { contratosNaCompetencia } from "@/lib/contratos/troca-repeticao-server";
import { descricaoDaLinha, itensDaCobranca, mensalidadePrevista } from "@/lib/contratos/itens";
import { addDays } from "date-fns";
import { ajustarDiaNaoUtil, camposDaCobranca, descricaoDaCobranca, passoCobranca, rotuloReferencia, valorMensalDe, vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";
import { retencoesHerdadas, servicosDasLinhas } from "@/lib/financeiro/retencoes-server";
import { gruposPorRetencao } from "@/lib/faturamento/separar-por-retencao";
import { proximoNumero } from "@/lib/numeracao-server";
import { materiaisConferidosDoContrato, travarMateriais } from "@/lib/contratos/materiais-campo-server";
import { linhaDoMaterial } from "@/lib/contratos/materiais-campo";
import { OBRA_QUE_COBRA } from "@/lib/projetos/obra-que-cobra-server";
import { agrupaAdicionaisNaFatura } from "@/lib/faturamento/agrupa-adicionais";
import { rotuloDaOs } from "@/lib/os/aceite";
import { diasDoAteste } from "@/lib/contratos/publico";
import { hojeDiaCivil, inicioDiaBR, partesBR } from "@/lib/fuso";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { faturaDaOs, faturaDoOrcamento, SELECT_ORC, vencimentoAvulso, numeroFatura } from "@/lib/faturamento/fatura";
import { ErroMesFechado, exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Db = Prisma.TransactionClient | typeof prisma;
export type ContratoComCliente = Contrato & { cliente: Cliente };

/**
 * Os contratos que a competência cobra: os ativos e o que saiu de Ativo (suspenso, encerrado...) e ainda tem a previsão
 * daquela competência em aberto: como no Conta Azul, a parcela atual fica quando o contrato para
 * (lib/financeiro-server › previsoesQueSaemDoContrato). Cancelado nunca entra. O que trocou de repetição no meio da
 * vigência vem como cobra neste mês (lib/contratos/troca-repeticao).
 */
export async function contratosQueCobram(db: Db, empresaId: string, ano: number, mes: number) {
  const contratos = await db.contrato.findMany({
    where: {
      empresaId,
      OR: [
        { status: "ATIVO" },
        {
          status: { notIn: ["ATIVO", "CANCELADO"] },
          contasReceber: { some: { refAno: ano, refMes: mes, status: "PREVISTO", medicaoId: null, lancamentoId: null, excluidaEm: null } },
        },
      ],
    },
    include: { cliente: true },
    orderBy: { numero: "asc" },
  });
  return contratosNaCompetencia(db, contratos, ano, mes);
}

/**
 * Medição viva (não cancelada) que já cobra o contrato nesta competência — direta ou pela previsão ligada.
 * `exceto`: a própria medição (a edição e a aprovação não acusam a si mesmas).
 */
export async function cobrancaDoContrato(db: Db, contratoId: string, ano: number, mes: number, exceto?: string) {
  const direta = await db.medicao.findFirst({
    where: { contratoId, mes, ano, tipo: { in: ["MENSAL_FIXO", "FATURA_UNICA"] }, status: { not: "CANCELADA" }, ...(exceto ? { id: { not: exceto } } : {}) },
    select: { id: true, numero: true, status: true, contratoId: true },
    orderBy: { criadoEm: "asc" },
  });
  if (direta) return direta;
  const previsao = await db.contaReceber.findFirst({
    where: {
      contratoId, refAno: ano, refMes: mes, medicao: { status: { not: "CANCELADA" } },
      ...(exceto ? { AND: [{ medicaoId: { not: null } }, { medicaoId: { not: exceto } }] } : { medicaoId: { not: null } }),
    },
    select: { medicao: { select: { id: true, numero: true, status: true, contratoId: true } } },
  });
  return previsao?.medicao ?? null;
}

/** O mesmo, de muitos contratos de uma vez: a fatura viva que cobra cada mês, por "contrato|ano|mês" */
export async function cobrancasDosContratos(db: Db, contratoIds: readonly string[]): Promise<(contratoId: string, ano: number, mes: number) => string | null> {
  const [diretas, previsoes] = await Promise.all([
    // sem-empresa: os contratos vêm de quem chama, lidos com a empresa
    emLotesDeIds(contratoIds, (lote) => db.medicao.findMany({
      where: { contratoId: { in: lote }, mes: { not: null }, ano: { not: null }, tipo: { in: ["MENSAL_FIXO", "FATURA_UNICA"] }, status: { not: "CANCELADA" } },
      select: { id: true, contratoId: true, ano: true, mes: true }, orderBy: { criadoEm: "asc" },
    })),
    // sem-empresa: os contratos vêm de quem chama, lidos com a empresa
    emLotesDeIds(contratoIds, (lote) => db.contaReceber.findMany({
      where: { contratoId: { in: lote }, refAno: { not: null }, refMes: { not: null }, medicaoId: { not: null }, medicao: { status: { not: "CANCELADA" } } },
      select: { medicaoId: true, contratoId: true, refAno: true, refMes: true },
    })),
  ]);
  const porMes = new Map<string, string>();
  const guardar = (id: string, contratoId: string | null, ano: number | null, mes: number | null) => { const k = `${contratoId}|${ano}|${mes}`; if (!porMes.has(k)) porMes.set(k, id); };
  // A direta vale antes da que chega pela previsão
  diretas.forEach((m) => guardar(m.id, m.contratoId, m.ano, m.mes));
  previsoes.forEach((p) => guardar(p.medicaoId!, p.contratoId, p.refAno, p.refMes));
  return (contratoId, ano, mes) => porMes.get(`${contratoId}|${ano}|${mes}`) ?? null;
}

/**
 * QA-50: a medição que cobra a competência do contrato (Mensal fixo ou Fatura única, com contrato e mês) num mês
 * que já está cobrado, numa medição viva ou numa conta lançada fora de medição. O servidor recusa criar e salvar a
 * medição assim (antes a tela só avisava, e a aprovação ficava sem conta). null = a competência está livre.
 * A medição Adicional não cobra a competência: passa sempre.
 */
export async function competenciaJaCobrada(
  db: Db, m: { tipo: string; contratoId?: string | null; mes?: number | null; ano?: number | null }, exceto?: string,
): Promise<{ tipo: "medicao" | "conta"; id: string; numero: string; erro: string } | null> {
  if (m.tipo === "ADICIONAL" || !m.contratoId || !m.mes || !m.ano) return null;
  const medicao = await cobrancaDoContrato(db, m.contratoId, m.ano, m.mes, exceto);
  const conta = medicao ? null : await contaLancadaDoContrato(db, m.contratoId, m.ano, m.mes);
  if (!medicao && !conta) return null;
  const ct = await db.contrato.findUnique({ where: { id: m.contratoId }, select: { numero: true } });
  const competencia = `${String(m.mes).padStart(2, "0")}/${m.ano}`;
  const onde = medicao ? `já está na fatura ${numeroFatura(medicao.numero)}` : `já foi cobrada na conta ${conta!.numero}`;
  return {
    tipo: medicao ? "medicao" : "conta", id: (medicao ?? conta)!.id, numero: (medicao ?? conta)!.numero,
    erro: `A competência ${competencia} do contrato ${ct?.numero ?? ""} ${onde}. Para cobrar um serviço a mais neste mês, use o tipo Adicional.`.replace("  ", " "),
  };
}

/**
 * O valor da parcela prevista de cada contrato na competência. É ele que a fatura cobra: a parcela com "valor só dela" e
 * o mês anterior ao reajuste ainda em aberto não têm o valor atual do contrato. Sem previsão, o contrato não está no mapa.
 */
export async function valoresPrevistos(contratoIds: string[], ano: number, mes: number, db: Db = prisma): Promise<Map<string, number>> {
  // Uma leitura só (FX-11 e #1348): lib/contratos/valor-parcela-server
  return previstosDosContratos(db, contratoIds, ano, mes);
}

/** QA-34: a cobrança nunca vence antes do dia em que é gerada ou aprovada */
export function naoAntesDeHoje(vencimento: Date, agora: Date = new Date()): Date {
  const hoje = hojeDiaCivil(agora);
  return vencimento < hoje ? hoje : vencimento;
}

/**
 * QA-32: a conta a receber da competência já lançada FORA de medição — a previsão recebida direto (o cliente pagou
 * adiantado) ou a conta lançada à mão. Em aberto ou recebida, a mensalidade já está cobrada: nenhuma medição cobra de
 * novo. Não conta a previsão ainda prevista (é ela que a medição vai cobrar), a cancelada nem a excluída. A conta ligada
 * a uma medição cancelada volta a valer sozinha (a medição viva, essa a `cobrancaDoContrato` já enxerga).
 */
export async function contaLancadaDoContrato(db: Db, contratoId: string, ano: number, mes: number) {
  return db.contaReceber.findFirst({
    where: {
      contratoId, refAno: ano, refMes: mes, excluidaEm: null, status: { notIn: ["PREVISTO", "CANCELADO"] },
      OR: [{ medicaoId: null }, { medicao: { status: "CANCELADA" } }],
    },
    select: { id: true, numero: true, status: true, contratoId: true },
    orderBy: { criadoEm: "asc" },
  });
}

/**
 * Os contratos cuja competência já está cobrada: os que `cobrancaDoContrato` ou `contaLancadaDoContrato` achariam um
 * a um, em três consultas no lugar de até três por contrato (o "A faturar" de quem tem centenas de contratos).
 */
export async function contratosJaCobrados(db: Db, contratoIds: string[], ano: number, mes: number): Promise<Set<string>> {
  if (!contratoIds.length) return new Set();
  const daCompetencia = { contratoId: { in: contratoIds }, refAno: ano, refMes: mes };
  const achados = await Promise.all([
    db.medicao.findMany({ where: { contratoId: { in: contratoIds }, mes, ano, tipo: { in: ["MENSAL_FIXO", "FATURA_UNICA"] }, status: { not: "CANCELADA" } }, select: { contratoId: true } }),
    db.contaReceber.findMany({ where: { ...daCompetencia, medicaoId: { not: null }, medicao: { status: { not: "CANCELADA" } } }, select: { contratoId: true } }),
    db.contaReceber.findMany({
      where: { ...daCompetencia, excluidaEm: null, status: { notIn: ["PREVISTO", "CANCELADO"] }, OR: [{ medicaoId: null }, { medicao: { status: "CANCELADA" } }] },
      select: { contratoId: true },
    }),
  ]);
  return new Set(achados.flat().map((x) => x.contratoId!));
}

/** Os itens de muitos contratos, na ordem de cada um (para `PreCargaFatura`) */
export async function itensDosContratos(contratoIds: string[]): Promise<Map<string, ContratoItem[]>> {
  const saida = new Map<string, ContratoItem[]>(contratoIds.map((id) => [id, []]));
  if (!contratoIds.length) return saida;
  for (const i of await prisma.contratoItem.findMany({ where: { contratoId: { in: contratoIds } }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] })) saida.get(i.contratoId)?.push(i);
  return saida;
}

/**
 * D2 + QA-34: vencimento da cobrança da competência. Um contrato: a regra dele (a mesma da previsão).
 * Vários (medição do cliente): o vencimento mais tarde entre os contratos, para nenhuma previsão passar
 * a vencer antes do que vencia. Sem contrato: o dia do cliente. Nunca antes de hoje.
 */
export function vencimentoDosContratos(
  contratos: (Parameters<typeof vencimentoDaCompetencia>[0] & { vencimentoDoAteste?: boolean })[], ano: number | null, mes: number | null, diaCliente: number, agora: Date = new Date(),
): Date {
  // Contrato público com o prazo contado do ateste: vence tantos dias depois de hoje (esta conta é refeita ao aprovar)
  const doAteste = (c: (typeof contratos)[number]) => ajustarDiaNaoUtil(addDays(hojeDiaCivil(agora), diasDoAteste(c.diasAposVencimento)), c.ajusteFinsDeSemana);
  const datas = ano && mes ? contratos.map((c) => (c.vencimentoDoAteste ? doAteste(c) : vencimentoDaCompetencia(c, ano, mes, diaCliente)).getTime()) : [];
  const vencimento = datas.length ? new Date(Math.max(...datas)) : calcularVencimento(diaCliente, mes, ano);
  return naoAntesDeHoje(vencimento, agora);
}

/**
 * Vencimento da medição na aprovação: os contratos dela (o da medição, ou os das previsões ligadas) pela regra acima.
 * Caçada FA-1: sem contrato, o vencimento que a fatura já tem vale (a fatura só de OS e orçamentos do Faturar o mês
 * nasce no próximo dia do cliente; a aprovação recalculava pelo dia da competência e a conta vencia hoje)
 */
export async function vencimentoDaMedicao(db: Db, m: { id: string; contratoId: string | null; mes: number | null; ano: number | null; dataVencimento?: Date | null; cliente: { diaFaturamento: number } }) {
  const ids = m.contratoId
    ? [m.contratoId]
    : [...new Set((await db.contaReceber.findMany({ where: { medicaoId: m.id, contratoId: { not: null } }, select: { contratoId: true } })).map((c) => c.contratoId!))];
  if (!ids.length && m.dataVencimento) return naoAntesDeHoje(m.dataVencimento);
  const contratos = ids.length ? await db.contrato.findMany({ where: { id: { in: ids } } }) : [];
  return vencimentoDosContratos(contratos, m.ano, m.mes, m.cliente.diaFaturamento);
}

/** Próximo número MED-N pelo contador da empresa, sob trava até o fim da transação */
const proximoNumeroMedicao = (tx: Prisma.TransactionClient, empresaId: string) => proximoNumero(tx, empresaId, "medicao");

type Item = {
  tipo: "SERVICO" | "PRODUTO"; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number;
  orcamentoId?: string; ordemServicoId?: string; servicoId?: string | null; ordem: number;
  /** PJ4.2 (item 17): o material de campo (item da OS) que a linha cobra */
  produtoId?: string | null; osItemId?: string;
  /** De que origem é a linha ("contrato:id", "os:id", "orcamento:id"): o "A faturar" mostra uma linha por origem */
  grupo?: string;
};

export type ResultadoMedicaoContrato =
  | { status: "criada"; medicao: { id: string; numero: string } }
  | { status: "sem-itens" }
  | { status: "ja-cobrado"; medicao: { id: string; numero: string; status: string; contratoId: string | null } }
  /** QA-32: a mensalidade já está numa conta lançada sem medição (previsão recebida direto ou conta à mão) */
  | { status: "conta-lancada"; conta: { id: string; numero: string; status: string; contratoId: string | null } }
  | { status: "item-faturado" }
  /** A conta nova cairia num mês fechado */
  | { status: "mes-fechado"; erro: string };

/**
 * Faturar o mês (docs/faturar-o-mes.md): o que o usuário deixou marcado no "A faturar". Com a seleção, a fatura
 * leva só as OS e os orçamentos dela (a OS do contrato CONSOLIDADO desmarcada fica para o próximo faturamento;
 * a OS e o orçamento avulsos entram com as linhas do "Faturar" de cada um) e pode não ter contrato nenhum.
 * Sem a seleção, nada muda (o "Gerar medições do mês" e a rotina diária).
 */
export interface SelecaoFatura { osIds: string[]; orcamentoIds: string[] }

type EntradaFatura = {
  empresaId: string; cliente: Cliente; contratos: Contrato[]; ano: number; mes: number; porContrato?: boolean; selecao?: SelecaoFatura;
};

/**
 * Leituras das OS da seleção já feitas em lote por quem monta muitas faturas de uma vez (o "A faturar", só leitura):
 * a OS (concluída, da empresa), se já está faturada e os itens a cobrar. OS fora do mapa: lida uma a uma, como sempre.
 */
export interface PreCargaFatura {
  os: Map<string, { id: string; numero: string; clienteId: string; contratoId: string | null; dataConclusao: Date | null }>;
  jaFaturadas: ReadonlySet<string>;
  itens: Awaited<ReturnType<typeof itensFaturaveisDasOs>>;
  /** Os itens gravados de cada contrato e a parcela prevista da competência (a que não tem fica fora do mapa) */
  itensContratos: Map<string, ContratoItem[]>;
  previstos: Map<string, number>;
  vigente: Awaited<ReturnType<typeof valoresVigentes>>;
  /** Os orçamentos aprovados (tipo comum, da empresa) ainda não faturados */
  orcamentos: Map<string, Prisma.OrcamentoGetPayload<{ select: typeof SELECT_ORC }> & { clienteId: string }>;
}

/**
 * As linhas da OS na fatura, dentro do contrato ou solta: a peça sai como produto e o serviço leva o cadastro dele (os
 * dados da NFS-e e as retenções). Caçada 28ª volta: dentro do contrato tudo saía como serviço sem cadastro, e a peça
 * pagava ISS.
 */
function linhasDaOs(os: { id: string; numero: string }, execucao: Faturaveis["itens"], adicionais: Faturaveis["adicionais"]): Omit<Item, "ordem">[] {
  const f = faturaDaOs(os.id, execucao.map((i) => ({ ...i, servicoId: i.orcamentoServico?.servicoId ?? i.servicoId ?? null })), adicionais);
  return f.linhas.map((l) => ({
    tipo: l.tipo, descricao: `${rotuloDaOs(os.numero)} — ${l.descricao}`.slice(0, 500), quantidade: l.quantidade,
    valorUnitario: l.valorUnitario, valorTotal: l.valorTotal, servicoId: l.servicoId ?? null, produtoId: l.produtoId ?? null,
    ordemServicoId: os.id, grupo: `os:${os.id}`,
  }));
}
type Faturaveis = Awaited<ReturnType<typeof itensFaturaveisDaOs>>;

/**
 * As linhas da fatura, sem gravar nada: o "A faturar" mostra com elas o valor de cada origem (o mesmo cálculo
 * do "Gerar faturas"). `descontoPorGrupo`: o desconto do contrato e do orçamento, por origem.
 */
export async function montarFatura(o: EntradaFatura, pre?: PreCargaFatura) {
  const { empresaId, cliente, ano, mes, selecao } = o;
  const faturaUnica = !o.porContrato && cliente.tipoFaturamento === "FATURA_UNICA";
  const itens: Item[] = [];
  const descontoPorGrupo = new Map<string, number>();
  let ordem = 0;
  // ISS por município: de que contrato é cada linha (a fatura única junta vários; o local de cada um vale para a sua)
  const contratoDaLinha = new Map<number, string>();

  // Contratos (itens, 15/12): cada item do contrato é uma linha (com o serviço dele: NFS-e sem pendência e retenções
  // do serviço); o desconto do contrato vai para o desconto da medição (a NFS-e rateia pelos itens). Contrato sem item
  // (de antes do SQL) sai com o item único de sempre ("Contrato N — mensalidade", o valor e o serviço da nota).
  const lidos = !!pre && o.contratos.every((c) => pre.itensContratos.has(c.id));
  const itensGravados = lidos ? o.contratos.flatMap((c) => pre!.itensContratos.get(c.id)!) : o.contratos.length ? await prisma.contratoItem.findMany({
    where: { contratoId: { in: o.contratos.map((c) => c.id) } }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }],
  }) : [];
  // FX-11 e #1348: a fatura cobra a parcela prevista (o valor só dela, ou o de antes do reajuste), com os itens na
  // proporção; a sobra de centavo vai para a maior linha, nunca para o desconto (mensalidadePrevista)
  const previstos = lidos ? pre!.previstos : await valoresPrevistos(o.contratos.map((c) => c.id), ano, mes);
  let descontoContratos = 0;
  const vigente = lidos ? pre!.vigente : await valoresVigentes(prisma, o.contratos); // sem previsão: o valor do contrato naquele mês
  for (const ct of o.contratos) {
    if (valorMensalDe(ct) <= 0) continue;
    const noMes = vigente(ct.id, ano, mes);
    const { linhas, desconto } = mensalidadePrevista(
      itensDaCobranca({ ...ct, itens: itensGravados.filter((i) => i.contratoId === ct.id) }),
      { tipo: ct.descontoTipo, valor: ct.desconto != null ? Number(ct.desconto) : null },
      previstos.get(ct.id) ?? (noMes !== valorMensalDe(ct) ? noMes : null),
    );
    descontoContratos += desconto;
    if (desconto) descontoPorGrupo.set(`contrato:${ct.id}`, desconto);
    for (const it of linhas) {
      const subtotal = it.subtotal;
      if (subtotal <= 0) continue;
      contratoDaLinha.set(ordem, ct.id);
      itens.push({
        tipo: "SERVICO",
        descricao: descricaoDaLinha(ct, it.descricao, ano, mes),
        quantidade: it.quantidade, valorUnitario: it.valorUnitario, valorTotal: subtotal,
        servicoId: it.servicoId,
        ordem: ordem++, grupo: `contrato:${ct.id}`,
      });
    }
  }

  // D3/D4: contrato CONSOLIDADO traz os serviços avulsos das OS do contrato concluídas no período
  // que ainda não entraram em nenhuma medição viva — a mesma trava única da OS (osJaFaturada).
  // Caçada FA-7: o mês de Brasília, não o do relógio do servidor (UTC)
  const inicioMes = inicioDiaBR(ano, mes - 1, 1);
  const fimMes = new Date(inicioDiaBR(ano, mes, 1).getTime() - 1);
  for (const ct of o.contratos) {
    if (ct.faturamentoAdicionais !== "CONSOLIDADO") continue;
    // Pré-carregadas: só as da seleção entram mesmo, e todas estão no mapa, da concluída primeiro para a última
    const osLidas = !!pre && !!selecao && selecao.osIds.every((id) => pre.os.has(id) && pre.itens.has(id));
    const ossDoMes = osLidas ? selecao!.osIds.map((id) => pre!.os.get(id)!)
      .filter((os) => os.contratoId === ct.id && !!os.dataConclusao && os.dataConclusao >= inicioMes && os.dataConclusao <= fimMes)
      .sort((a, b) => a.dataConclusao!.getTime() - b.dataConclusao!.getTime()) : await prisma.ordemServico.findMany({
      // Lote 8: a OS de garantia fica fora da medição por serviço (a mensalidade não muda); a do orçamento que virou
      // obra também: quem cobra é a obra
      where: {
        empresaId, contratoId: ct.id, status: "CONCLUIDA", emGarantia: false, dataConclusao: { gte: inicioMes, lte: fimMes },
        NOT: { orcamentoOrigem: { is: { projetos: { some: OBRA_QUE_COBRA } } } },
        // Caçada 28ª volta: com material de campo por conferir, a OS não entra (a mesma trava do "Faturar"); sai depois,
        // solta, no "A faturar". No contrato que escolheu como cobrar o material, ele tem caminho próprio e não segura
        ...(ct.materiaisCampo ? {} : { itensOrcamento: { none: { conferirCampo: true } } }),
      },
      select: { id: true, numero: true },
      orderBy: { dataConclusao: "asc" },
    });
    for (const os of ossDoMes) {
      if (selecao && !selecao.osIds.includes(os.id)) continue; // desmarcada no "A faturar": fica para o próximo
      if (osLidas ? pre!.jaFaturadas.has(os.id) : await osJaFaturada(os.id)) continue;
      const { itens: execucao, adicionais } = osLidas ? pre!.itens.get(os.id)! : await itensFaturaveisDaOs(os.id);
      itens.push(...linhasDaOs(os, execucao, adicionais).map((l) => ({ ...l, ordem: ordem++ })));
    }
  }

  // PJ4.2 (item 17): "Junto na fatura do mês" — o material de campo CONFERIDO das OS do contrato, ainda não cobrado,
  // em linhas próprias (produto, quantidade, valor da tabela do cliente, total), somado à mensalidade
  for (const ct of o.contratos) {
    for (const m of await materiaisConferidosDoContrato(prisma, ct, fimMes)) {
      itens.push({ ...linhaDoMaterial(m), ordem: ordem++, grupo: `contrato:${ct.id}` });
    }
  }

  // Fatura única: agrega orçamentos aprovados do cliente ainda não faturados. A opção é lida do contrato, com
  // queda para o cliente enquanto o contrato não tiver o campo (lib/faturamento/agrupa-adicionais.ts)
  if (!selecao && faturaUnica && agrupaAdicionaisNaFatura(o.contratos, cliente)) {
    const orcamentos = await prisma.orcamento.findMany({
      where: {
        // A proposta de contrato é cobrada pelo contrato, e o orçamento que virou obra, pela obra
        empresaId, clienteId: cliente.id, status: "APROVADO", tipo: "COMUM", projetos: { none: OBRA_QUE_COBRA },
        // Medição CANCELADA não prende o orçamento: ele volta ao gerar-mes (F4)
        medicaoItens: { none: { medicao: { status: { not: "CANCELADA" } } } },
      },
    });
    // A OS gerada dele que entrou acima, pelo contrato, já leva os mesmos serviços
    const nestaFatura = new Set((await prisma.ordemServico.findMany({
      where: { id: { in: itens.flatMap((i) => (i.ordemServicoId ? [i.ordemServicoId] : [])) }, orcamentoOrigemId: { not: null } }, select: { orcamentoOrigemId: true },
    })).map((o) => o.orcamentoOrigemId));
    for (const orc of orcamentos) {
      if (nestaFatura.has(orc.id)) continue;
      // a OS gerada deste orçamento já foi faturada (itens copiados): não cobra de novo
      if (await orcamentoJaFaturado(orc.id)) continue;
      const valor = Number(orc.totalGeral);
      itens.push({ tipo: "SERVICO", descricao: `Adicional — orçamento ${orc.codigo}`, quantidade: 1, valorUnitario: valor, valorTotal: valor, orcamentoId: orc.id, ordem: ordem++, grupo: `orcamento:${orc.id}` });
    }
  }

  // Faturar o mês: as OS e os orçamentos marcados que não vieram dentro de um contrato CONSOLIDADO acima. As
  // linhas são as do "Faturar" de cada origem (lib/faturamento/fatura.ts), com o número da OS ou do orçamento na
  // frente; o desconto do orçamento soma ao desconto da fatura. A trava de origem (travarParaFaturar) vale igual.
  let descontoOrigens = 0;
  if (selecao) {
    const jaNaFatura = new Set(itens.map((i) => i.ordemServicoId).filter(Boolean));
    for (const osId of selecao.osIds) {
      if (jaNaFatura.has(osId)) continue;
      const lida = pre?.os.has(osId) && pre.itens.has(osId);
      const os = lida
        ? (pre!.os.get(osId)!.clienteId === cliente.id ? pre!.os.get(osId)! : null)
        : await prisma.ordemServico.findFirst({
          where: { id: osId, empresaId, clienteId: cliente.id, status: "CONCLUIDA", emGarantia: false },
          select: { id: true, numero: true },
        });
      if (!os || (lida ? pre!.jaFaturadas.has(os.id) : await osJaFaturada(os.id))) continue;
      const { itens: execucao, adicionais } = lida ? pre!.itens.get(osId)! : await itensFaturaveisDaOs(os.id);
      itens.push(...linhasDaOs(os, execucao, adicionais).map((l) => ({ ...l, ordem: ordem++ })));
    }
    for (const orcamentoId of selecao.orcamentoIds) {
      const lido = pre?.orcamentos.get(orcamentoId);
      const orc = lido ? (lido.clienteId === cliente.id ? lido : null) : await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId, clienteId: cliente.id, status: "APROVADO", tipo: "COMUM" }, select: SELECT_ORC });
      if (!orc || (!lido && (await orcamentoJaFaturado(orc.id)))) continue;
      const f = faturaDoOrcamento(orc);
      if (f.valorLiquido <= 0) continue;
      for (const l of f.linhas) {
        itens.push({
          tipo: l.tipo, descricao: `Orçamento ${orc.codigo} — ${l.descricao}`.slice(0, 500), quantidade: l.quantidade,
          valorUnitario: l.valorUnitario, valorTotal: l.valorTotal, servicoId: l.servicoId ?? null, produtoId: l.produtoId ?? null,
          orcamentoId: orc.id, ordem: ordem++, grupo: `orcamento:${orc.id}`,
        });
      }
      descontoOrigens += f.descontoValor;
      if (f.descontoValor) descontoPorGrupo.set(`orcamento:${orc.id}`, f.descontoValor);
    }
  }

  return { itens, contratoDaLinha, descontoContratos, descontoOrigens, descontoPorGrupo };
}

/**
 * A mesma cobrança em uma fatura por retenção (gruposPorRetencao): o contrato com ISS retido não se junta ao que não
 * retém. Uma origem só, ou todas iguais (o normal): a entrada volta como veio. Sem `selecao`, só os contratos se separam:
 * as OS e os orçamentos do mês entram na fatura do contrato deles, como sempre.
 */
export async function separarPorRetencao(o: EntradaFatura): Promise<EntradaFatura[]> {
  if (o.contratos.length + (o.selecao?.osIds.length ?? 0) + (o.selecao?.orcamentoIds.length ?? 0) < 2) return [o];
  const { itens, contratoDaLinha } = await montarFatura(o);
  const linhas = itens.filter((i) => i.grupo && (o.selecao || i.grupo.startsWith("contrato:"))).map((i) => ({ ...i, contratoId: contratoDaLinha.get(i.ordem) ?? null }));
  const { servicos, issPadrao } = await servicosDasLinhas(o.empresaId, linhas, { clienteId: o.cliente.id, contratoId: o.contratos.length === 1 ? o.contratos[0].id : null });
  const grupos = gruposPorRetencao(linhas.map((l, k) => ({ grupo: l.grupo, tipo: l.tipo, valorTotal: l.valorTotal, servico: servicos[k] })), issPadrao);
  if (grupos.length < 2) return [o];
  // O que não gerou linha (contrato sem valor, OS já cobrada no meio-tempo) segue na primeira, onde a geração diz o motivo
  const comLinha = new Set(grupos.flat());
  return grupos.map((g, i) => {
    const entra = (chave: string) => g.includes(chave) || (i === 0 && !comLinha.has(chave));
    return {
      ...o, contratos: o.contratos.filter((c) => entra(`contrato:${c.id}`)),
      ...(o.selecao ? { selecao: { osIds: o.selecao.osIds.filter((id) => entra(`os:${id}`)), orcamentoIds: o.selecao.orcamentoIds.filter((id) => entra(`orcamento:${id}`)) } } : {}),
    };
  });
}

/**
 * Monta e grava a medição da competência para os contratos (todos do MESMO cliente).
 * `porContrato` (rotina, D3): uma medição só deste contrato — sem a fatura única do cliente.
 * `selecao` (Faturar o mês): as OS e os orçamentos marcados (ver SelecaoFatura).
 * Liga a previsão (PREVISTO) de cada contrato à medição (C6); sem previsão, cria uma já ligada.
 */
export function gerarMedicaoDeContratos(o: EntradaFatura): Promise<ResultadoMedicaoContrato> {
  return gerarMedicaoDeContratosSemTrava(o).catch((e) => { if (e instanceof ErroMesFechado) return { status: "mes-fechado", erro: e.message }; throw e; });
}

async function gerarMedicaoDeContratosSemTrava(o: EntradaFatura): Promise<ResultadoMedicaoContrato> {
  const { empresaId, cliente, ano, mes, selecao } = o;
  const faturaUnica = !o.porContrato && cliente.tipoFaturamento === "FATURA_UNICA";
  const { itens, contratoDaLinha, descontoContratos, descontoOrigens } = await montarFatura(o);

  if (itens.length === 0) return { status: "sem-itens" };

  const valorTotal = Math.round(itens.reduce((acc, it) => acc + it.valorTotal, 0) * 100) / 100;
  // O valor líquido: os itens − o desconto dos contratos (= a soma das previsões que a medição cobra) e dos orçamentos
  const descontoValor = Math.round(Math.min(descontoContratos + descontoOrigens, valorTotal) * 100) / 100;
  const valorLiquido = Math.round((valorTotal - descontoValor) * 100) / 100;
  const unico = !faturaUnica && o.contratos.length === 1 ? o.contratos[0] : null;
  const comMensalidade = o.contratos.filter((c) => valorMensalDe(c) > 0);
  // Fatura sem mensalidade (só OS e orçamentos do Faturar o mês): o vencimento da fatura avulsa (o próximo dia do cliente)
  const hoje = partesBR(new Date());
  const vencimento = selecao && !comMensalidade.length
    ? vencimentoAvulso(cliente.diaFaturamento, { ano: hoje.ano, mes0: hoje.mes, dia: hoje.dia })
    : vencimentoDosContratos(unico ? [unico] : comMensalidade, ano, mes, cliente.diaFaturamento);
  // Retenções herdadas dos serviços dos itens — a mesma regra do "Faturar" (sem serviço = sem retenção)
  const linhasRet = itens.map((it) => ({ ...it, contratoId: contratoDaLinha.get(it.ordem) ?? null }));
  const ret = await retencoesHerdadas(empresaId, { valorTotal, valorLiquido, linhas: linhasRet }, { clienteId: cliente.id, contratoId: o.contratos.length === 1 ? o.contratos[0].id : null });
  const passoUnico = unico ? passoCobranca(unico) : 1;
  const descricao = selecao
    ? `Fatura ${String(mes).padStart(2, "0")}/${ano}`
    : faturaUnica
    ? `Fatura única ${String(mes).padStart(2, "0")}/${ano}`
    : passoUnico > 1 ? `Cobrança ${rotuloReferencia(ano, mes, passoUnico)}` : `Fatura mensal ${String(mes).padStart(2, "0")}/${ano}`;

  return prisma.$transaction(async (tx): Promise<ResultadoMedicaoContrato> => {
    // Contratos trancados (ordem fixa) e a competência conferida de novo: quem chegou depois vê a medição do primeiro
    const ids = o.contratos.map((c) => c.id).sort();
    if (ids.length) await tx.$queryRaw`SELECT id FROM contratos WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    for (const ct of o.contratos) {
      const ja = await cobrancaDoContrato(tx, ct.id, ano, mes);
      if (ja) return { status: "ja-cobrado", medicao: ja };
      const conta = await contaLancadaDoContrato(tx, ct.id, ano, mes);
      if (conta) return { status: "conta-lancada", conta };
    }
    // Trava (a/c): OS e orçamentos desta fatura TRANCADOS; se outro caminho faturou algum deles
    // enquanto a lista era montada, fica para a próxima rodada (nada sai em dobro)
    const travadas = await travarParaFaturar(tx, { osIds: itens.map((i) => i.ordemServicoId), orcamentoIds: itens.map((i) => i.orcamentoId) });
    if (travadas.os.length || travadas.orcamentos.length) return { status: "item-faturado" };
    // O material de campo trancado e conferido de novo: o que outra fatura levou nesse meio-tempo não sai em dobro
    if (await travarMateriais(tx, itens.flatMap((i) => (i.osItemId ? [i.osItemId] : [])))) return { status: "item-faturado" };

    const numero = await proximoNumeroMedicao(tx, empresaId);
    const medicao = await tx.medicao.create({
      data: {
        empresaId, clienteId: cliente.id, contratoId: unico?.id ?? null, numero,
        // Sem contrato (Faturar o mês, só OS e orçamentos): Adicional — não ocupa a competência de contrato nenhum
        tipo: !o.contratos.length ? "ADICIONAL" : faturaUnica ? "FATURA_UNICA" : "MENSAL_FIXO", mes, ano, descricao, status: "RASCUNHO",
        valorTotal, descontoValor, valorLiquido, ...ret.campos, valorRetencoes: ret.total, dataVencimento: vencimento,
        tokenPublico: crypto.randomUUID(),
        itens: {
          create: itens.map((it, k) => ({
            ...ret.itens[k], tipo: it.tipo, descricao: it.descricao, quantidade: it.quantidade, valorUnitario: it.valorUnitario, valorTotal: it.valorTotal,
            orcamentoId: it.orcamentoId ?? null, ordemServicoId: it.ordemServicoId ?? null, servicoId: it.servicoId ?? null, ordem: it.ordem,
            produtoId: it.produtoId ?? null, osItemId: it.osItemId ?? null,
          })),
        },
      },
      select: { id: true, numero: true },
    });

    // C6/D3: a medição É a cobrança da previsão — liga a conta PREVISTO de cada contrato (sem criar
    // conta nova). Competência sem previsão (contrato antigo): cria uma já ligada. Segue PREVISTO até a aprovação/NF.
    const vigente = await valoresVigentes(tx, o.contratos);
    for (const ct of o.contratos) {
      const valorCt = valorMensalDe(ct) > 0 ? vigente(ct.id, ano, mes) : 0;
      if (valorCt <= 0) continue;
      const previsao = await tx.contaReceber.findFirst({ where: { contratoId: ct.id, refAno: ano, refMes: mes, status: "PREVISTO", medicaoId: null } });
      if (previsao) {
        await tx.contaReceber.update({ where: { id: previsao.id }, data: { medicaoId: medicao.id } });
        // O valor mudado à mão na previsão fica na linha do tempo: cancelar a fatura devolve a previsão com ele
        const previsto = Number(previsao.valor);
        if (previsto !== valorCt && previsto !== (await valorProprioDaConta(tx, previsao.id))) {
          await tx.contaReceberEvento.create({
            data: { empresaId, contaReceberId: previsao.id, tipo: "EDITADA", detalhe: detalheSoEstaParcela(ct.numero, valorCt, previsto) },
          });
        }
      } else if (!(await tx.contaReceber.findFirst({ where: { contratoId: ct.id, refAno: ano, refMes: mes }, select: { id: true } }))) {
        await exigirMesAberto(tx, empresaId, [vencimento]);
        await tx.contaReceber.create({
          data: {
            empresaId, clienteId: cliente.id, contratoId: ct.id, refAno: ano, refMes: mes, medicaoId: medicao.id,
            numero: `${ct.numero}/${ano}${String(mes).padStart(2, "0")}`,
            descricao: descricaoDaCobranca({ ...ct, descricaoNFSe: null }, ano, mes),
            valor: valorCt, status: "PREVISTO", dataVencimento: vencimento, clienteCnpj: cliente.cpfCnpj ?? null,
            // PR2: a classificação e o pagamento do contrato (sem categoria no contrato, a padrão)
            ...camposDaCobranca(ct, ct.categoriaId ? null : await categoriaPadraoId(tx, empresaId, "CONTRATO")),
          },
        });
      }
    }
    return { status: "criada", medicao };
  }, { timeout: 20_000 });
}
