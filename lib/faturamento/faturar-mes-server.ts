/**
 * Faturar o mês (docs/faturar-o-mes.md) — servidor. A empresa vem sempre de quem chama (sessão).
 *
 * `aFaturarDoMes`: o que há para cobrar na competência, por cliente, sem gravar nada — a mensalidade dos contratos
 * (com as OS do mês dos contratos CONSOLIDADO dentro), as OS concluídas ainda não cobradas e os orçamentos aprovados
 * já executados (a OS gerada deles concluída). O valor de cada linha sai do mesmo montador do "Gerar faturas"
 * (`montarFatura`), para a tela e a fatura nunca divergirem.
 *
 * `gerarFaturasDoMes`: uma fatura por cliente com o que ficou marcado (uma por contrato quando o cliente pede), pelo
 * núcleo único `gerarMedicaoDeContratos` — contratos e origens trancados, competência e "já cobrada" conferidas de
 * novo lá dentro: o duplo clique e a rotina ao mesmo tempo não cobram nada duas vezes. Depois:
 * - cliente "Com aprovação": vai como boletim de medição (enviada, e-mail com o link público) e espera o cliente;
 * - os outros: aprovada na hora (a conta a receber nasce pela aprovação de sempre) e a NFS-e sai pela emissão de
 *   sempre. O boleto sai pela fatura depois da nota autorizada (a cobrança só libera com a nota).
 * Uma falha na nota ou no e-mail não desfaz a fatura: vira pendência no resumo.
 */
import type { Cliente, Contrato } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inicioDiaBR, partesBR } from "@/lib/fuso";
import { enviarMedicao } from "@/lib/email";
import { valoresVigentes } from "@/lib/contratos/valor-parcela-server";
import { contratoCobraNaCompetencia, passoCobranca, rotuloReferencia, valorMensalDe } from "@/lib/financeiro/contrato-previsao";
import { contratosJaCobrados, contratosQueCobram, gerarMedicaoDeContratos, itensDosContratos, montarFatura, separarPorRetencao, valoresPrevistos, type ContratoComCliente, type PreCargaFatura, type ResultadoMedicaoContrato } from "@/lib/faturamento/medicao-contrato-server";
import { faturaDaOs, faturaDoOrcamento, numeroFatura, SELECT_ORC } from "@/lib/faturamento/fatura";
import { itensFaturaveisDasOs, orcamentosComFatura, osJaFaturadasEmLote } from "@/lib/faturamento-os";
import { msgCobradoPelaObra, obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";
import { lembrarRegimeDoCliente, retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import type { MemoLeituras } from "@/lib/memo-leituras";
import { travasFaturarOrcamentos, travasFaturarOs } from "@/lib/pedido-cliente/server";
import { travasFaturarCampoDasOs } from "@/lib/os/material-campo-cobranca-server";
import { travasFaturarConferencia } from "@/lib/materiais/conferencia-server";
import { travasFaturarPrestacao } from "@/lib/estoque/devolucao-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { aprovarMedicao, marcarEnviada } from "@/lib/faturamento/aprovar-medicao-server";
import { ErroCobrancaMedicao } from "@/lib/financeiro-server";
import { emitirNotas, ErroEmissao, previaEmissao } from "@/lib/nfse/emissao-server";
import { STATUS_MEDICAO_EMITE } from "@/lib/nfse/nota";
import { competenciaAtrasada, textoPendenciaNfse } from "@/lib/faturamento/rotina-contratos";
import { temModulo } from "@/lib/modulos/servidor";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { formatarData } from "@/lib/utils";
import {
  chavesValidas, type AFaturar, type ClienteAFaturar, type Competencia, type FaturaGerada, type ItemFora, type LinhaAFaturar,
  type ResumoFaturamento, type SelecaoCliente,
} from "@/lib/faturamento/faturar-mes";

const r2 = (v: number) => Math.round(v * 100) / 100;
/** A OS concluída há mais de um ano sem cobrança não volta sozinha para o "A faturar" (fatura-se pela própria OS) */
const MESES_PARA_TRAS = 12;
const VIVA = { status: { not: "CANCELADA" as const } };

const primeiraLinha = (t: string | null | undefined) => (t ?? "").split("\n")[0].trim();

/** Uma leitura por item, até 5 ao mesmo tempo (o banco tem poucas conexões), com o resultado na ordem da lista */
async function emParalelo<T, R>(lista: readonly T[], ler: (item: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = new Array(lista.length);
  let proximo = 0;
  await Promise.all(Array.from({ length: Math.min(5, lista.length) }, async () => {
    for (let i = proximo++; i < lista.length; i = proximo++) saida[i] = await ler(lista[i]);
  }));
  return saida;
}

/**
 * Os contratos automáticos que a rotina diária ainda cobra nesta competência. Ela só olha contrato ativo e o mês corrente;
 * o mês anterior, apenas nos primeiros dias (competenciaAtrasada) ou com a cobrança já na fila. Fora disso ninguém cobra
 * sozinho, e a mensalidade sem cobrança é faturada à mão: contrato encerrado antes do dia de faturar, automático ligado
 * depois do mês, fatura da rotina cancelada ou apagada.
 */
async function cobradosPelaRotina(empresaId: string, contratos: ContratoComCliente[], ano: number, mes: number, hoje: { ano: number; mes: number; dia: number }): Promise<Set<string>> {
  const ativos = contratos.filter((c) => c.faturamentoAutomatico && c.status === "ATIVO");
  if (!ativos.length) return new Set();
  const execucoes = await prisma.faturamentoContratoExecucao.findMany({
    where: { empresaId, contratoId: { in: ativos.map((c) => c.id) }, refAno: ano, refMes: mes },
    select: { contratoId: true, situacao: true, medicao: { select: { status: true } } },
  });
  const porContrato = new Map(execucoes.map((e) => [e.contratoId, e]));
  const mesPassou = ano * 12 + mes < hoje.ano * 12 + hoje.mes;
  return new Set(ativos.filter((c) => {
    const e = porContrato.get(c.id);
    if (e) return !(e.situacao === "CONCLUIDA" || e.situacao === "CANCELADA" || e.medicao?.status === "CANCELADA");
    if (!mesPassou) return true;
    const atrasada = competenciaAtrasada(c, hoje, c.cliente.diaFaturamento);
    return atrasada?.ano === ano && atrasada.mes === mes;
  }).map((c) => c.id));
}

const MSG_ROTINA_COBRA = "Faturamento automático ligado no contrato: a rotina diária cobra este contrato.";
const MSG_ROTINA_NAO_VOLTA = "A rotina diária não cobra mês que já passou. Para faturar aqui, desligue o faturamento automático no contrato.";
/**
 * No mês que passou, os contratos automáticos que a rotina ainda vai cobrar: a execução aberta (em andamento, à espera
 * ou com falha) e os últimos dias do mês anterior (FX-23). Para os outros, dizer que ela cobra deixava o mês sem fatura.
 */
async function rotinaAindaCobra(empresaId: string, contratos: (Contrato & { cliente: Cliente })[], ano: number, mes: number, hoje: { ano: number; mes: number; dia: number }): Promise<Set<string>> {
  if (!contratos.length) return new Set();
  const abertas = await prisma.faturamentoContratoExecucao.findMany({
    where: { empresaId, contratoId: { in: contratos.map((c) => c.id) }, refAno: ano, refMes: mes, situacao: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    select: { contratoId: true },
  });
  const atrasadas = contratos.filter((c) => { const a = competenciaAtrasada(c, hoje, c.cliente.diaFaturamento); return a?.ano === ano && a.mes === mes; });
  return new Set([...abertas.map((e) => e.contratoId), ...atrasadas.map((c) => c.id)]);
}

/** Por cliente: o cadastro, os contratos que vão na fatura e as linhas da tela */
interface Levantado { cliente: Cliente; contratos: Contrato[]; linhas: LinhaAFaturar[] }

async function levantar(empresaId: string, comp: Competencia): Promise<Map<string, Levantado>> {
  const { ano, mes } = comp;
  // Caçada FA-7: o mês de Brasília (antes, o do relógio do servidor, em UTC: a OS concluída no último dia depois das
  // 21h caía na competência seguinte)
  const inicioMes = inicioDiaBR(ano, mes - 1, 1);
  const fimMes = new Date(inicioDiaBR(ano, mes, 1).getTime() - 1);
  const desde = inicioDiaBR(ano, mes - 1 - MESES_PARA_TRAS, 1);
  const hoje = partesBR(new Date());
  const mesPassou = ano * 12 + mes < hoje.ano * 12 + hoje.mes + 1;

  const porCliente = new Map<string, Levantado>();
  const clientesIds = new Set<string>();
  /** Contrato que não vai na fatura daqui (faturamento automático): aparece travado, com o motivo */
  const bloqueadas = new Map<string, LinhaAFaturar[]>();
  const doCliente = (id: string) => porCliente.get(id) ?? { cliente: null as unknown as Cliente, contratos: [], linhas: [] };

  // O que não depende um do outro sai junto do banco (na empresa grande, a fila de consultas era metade da espera)
  const [ativos, oss, orcamentos] = await Promise.all([
    contratosQueCobram(prisma, empresaId, ano, mes),
    prisma.ordemServico.findMany({
      // Lote 8: a OS de garantia não gera cobrança
      where: { empresaId, status: "CONCLUIDA", emGarantia: false, dataConclusao: { gte: desde, lte: fimMes } },
      select: {
        id: true, numero: true, clienteId: true, contratoId: true, descricao: true, dataConclusao: true, orcamentoOrigemId: true,
        orcamentoOrigem: { select: { tipo: true, status: true } },
      },
      orderBy: { dataConclusao: "asc" },
    }),
    // Orçamentos aprovados já executados (a OS gerada concluída)
    prisma.orcamento.findMany({
      where: { empresaId, status: "APROVADO", tipo: "COMUM", osGerada: { is: { status: "CONCLUIDA", dataConclusao: { gte: desde, lte: fimMes } } } },
      select: { ...SELECT_ORC, osGerada: { select: { id: true, numero: true, dataConclusao: true } } },
      orderBy: { codigo: "asc" },
    }),
  ]);
  const ids = oss.map((o) => o.id);

  // ── Contratos: os mesmos do "Gerar medições do mês" (vigência, período de cobrança; o automático é da rotina) ──
  const devidos = ativos.filter((c) => contratoCobraNaCompetencia(c.dataInicio, c.dataFim, ano, mes, passoCobranca(c)));
  const contratosNaFatura: (Contrato & { cliente: Cliente })[] = [];
  const consolidadoAuto = new Set<string>();
  // Tudo dos contratos de uma vez: a empresa com centenas deles não espera uma ida ao banco por contrato
  const idsDevidos = devidos.map((c) => c.id);
  const [previstos, vigente, jaCobrados, itensContratos, orcamentosFaturados, daRotina, osCobradas] = await Promise.all([
    valoresPrevistos(idsDevidos, ano, mes), valoresVigentes(prisma, devidos), contratosJaCobrados(prisma, idsDevidos, ano, mes), itensDosContratos(idsDevidos),
    orcamentosComFatura(orcamentos.map((o) => o.id)),
    cobradosPelaRotina(empresaId, devidos, ano, mes, { ano: hoje.ano, mes: hoje.mes + 1, dia: hoje.dia }),
    ids.length ? Promise.all([
      prisma.medicaoItem.findMany({ where: { ordemServicoId: { in: ids }, medicao: VIVA }, select: { ordemServicoId: true } }),
      prisma.relatorioOs.findMany({ where: { ordemServicoId: { in: ids }, escopo: "MEDICAO_COMPLETA", medicao: { is: VIVA } }, select: { ordemServicoId: true } }),
    ]).then((l) => l.flat()) : [],
  ]);
  const cobradas = new Set(osCobradas.map((x) => x.ordemServicoId).filter((id): id is string => !!id));
  const orcamentosAbertos = orcamentos.filter((o) => !orcamentosFaturados.has(o.id));
  // Caçada FA-2: a fatura do cliente sem contrato único não segura mais TODOS os contratos dele. A gerada daqui liga a
  // previsão de cada contrato que cobra (a cobrança dele é achada); a desmarcada e a "Nova fatura" sem contrato não cobram
  // contrato nenhum. Antes, o contrato desmarcado ("fica para o próximo faturamento") sumia da competência.
  const daRotina = mesPassou
    ? await rotinaAindaCobra(empresaId, devidos.filter((c) => c.faturamentoAutomatico && !jaCobrados.has(c.id)), ano, mes, { ano: hoje.ano, mes: hoje.mes + 1, dia: hoje.dia })
    : null;
  for (const ct of devidos) {
    const cobraSozinho = ct.faturamentoAutomatico && (jaCobrados.has(ct.id) || daRotina.has(ct.id));
    if (cobraSozinho && ct.faturamentoAdicionais === "CONSOLIDADO") consolidadoAuto.add(ct.id);
    if (jaCobrados.has(ct.id)) continue;
    const linha: LinhaAFaturar = {
      chave: `contrato:${ct.id}`, tipo: "contrato", id: ct.id, titulo: `Contrato ${ct.numero}`,
      detalhe: `Mensalidade ${rotuloReferencia(ano, mes, passoCobranca(ct))}`,
      valor: valorMensalDe(ct) > 0 ? previstos.get(ct.id) ?? vigente(ct.id, ano, mes) : 0, retencoes: 0, bloqueio: null, href: `/contratos/${ct.id}`,
    };
    clientesIds.add(ct.clienteId);
    const atual = doCliente(ct.clienteId);
    porCliente.set(ct.clienteId, { ...atual, cliente: ct.cliente });
    if (cobraSozinho) {
      const travada = { ...linha, bloqueio: !daRotina || daRotina.has(ct.id) ? MSG_ROTINA_COBRA : MSG_ROTINA_NAO_VOLTA };
      bloqueadas.set(ct.clienteId, [...(bloqueadas.get(ct.clienteId) ?? []), travada]);
      continue;
    }
    contratosNaFatura.push(ct);
    porCliente.get(ct.clienteId)!.contratos.push(ct);
  }
  const consolidadoNaFatura = new Map(contratosNaFatura.filter((c) => c.faturamentoAdicionais === "CONSOLIDADO").map((c) => [c.id, c]));

  // ── OS concluídas até o fim da competência, ainda não cobradas ──
  const osAvulsas: { os: (typeof oss)[number]; dentroDe?: string }[] = [];
  // A OS que veio de orçamento pode estar faturada pelo orçamento: o mesmo osJaFaturada, numa leva só
  const faturadasDeOrcamento = await osJaFaturadasEmLote(oss.filter((o) => o.orcamentoOrigemId && !cobradas.has(o.id)).map((o) => o.id));
  for (const os of oss) {
    if (cobradas.has(os.id)) continue;
    // A OS gerada de um orçamento aprovado aparece como o orçamento (a linha dele, com o número da OS)
    if (os.orcamentoOrigemId && os.orcamentoOrigem?.tipo === "COMUM" && os.orcamentoOrigem.status === "APROVADO") continue;
    const noMes = os.dataConclusao && os.dataConclusao >= inicioMes;
    // A rotina leva junto com o contrato: só a do mês que ela ainda vai cobrar. Caçada 28ª volta: a concluída depois da
    // cobrança do mês (ou num mês que passou) sumia daqui para sempre, e ninguém a cobrava
    if (os.contratoId && consolidadoAuto.has(os.contratoId) && noMes && !mesPassou && !jaCobrados.has(os.contratoId)) continue;
    if (os.orcamentoOrigemId && faturadasDeOrcamento.has(os.id)) continue;
    const ct = os.contratoId ? consolidadoNaFatura.get(os.contratoId) : undefined;
    osAvulsas.push({ os, dentroDe: ct && noMes ? `contrato:${ct.id}` : undefined });
  }

  // O que cada OS tem para cobrar, de uma vez: sem nada, ela não vira linha nem traz o cliente
  const itensDasOs = await itensFaturaveisDasOs(osAvulsas.map(({ os }) => os.id));
  const osComValor = osAvulsas.flatMap(({ os, dentroDe }) => {
    const doOs = itensDasOs.get(os.id);
    if (!doOs) return [];
    const { valorLiquido } = faturaDaOs(os.id, doOs.itens.map((i) => ({ ...i, servicoId: i.orcamentoServico?.servicoId ?? i.servicoId ?? null })), doOs.adicionais);
    return valorLiquido > 0 ? [{ os, dentroDe, valorLiquido }] : [];
  });

  // Os clientes das OS e orçamentos (sem contrato no mês)
  for (const { os } of osComValor) clientesIds.add(os.clienteId);
  for (const o of orcamentosAbertos) clientesIds.add(o.clienteId);
  const faltam = [...clientesIds].filter((id) => !porCliente.has(id));
  if (faltam.length) for (const c of await prisma.cliente.findMany({ where: { id: { in: faltam }, empresaId } })) porCliente.set(c.id, { cliente: c, contratos: [], linhas: [] });

  // As linhas de OS e orçamento (com as travas do Faturar da OS: pedido do cliente, prestação de contas, conferência)
  const linhasOrigem = new Map<string, LinhaAFaturar[]>();
  const add = (clienteId: string, l: LinhaAFaturar) => linhasOrigem.set(clienteId, [...(linhasOrigem.get(clienteId) ?? []), l]);
  // As travas (pedido do cliente, material de campo a conferir) e o que a montagem da fatura lê de cada OS, em lote
  const idsComValor = osComValor.map(({ os }) => os.id);
  const osDosOrcamentos = orcamentosAbertos.map((o) => o.osGerada?.id).filter((id): id is string => !!id);
  const [travasOs, travasOrcamento, travasCampo, travasPrestacao, travasConferencia, jaFaturadas, osDaSelecao, obras] = await Promise.all([
    travasFaturarOs(empresaId, idsComValor),
    travasFaturarOrcamentos(empresaId, orcamentosAbertos.map((o) => o.id)),
    travasFaturarCampoDasOs([...idsComValor, ...osDosOrcamentos]),
    travasFaturarPrestacao(empresaId, [...idsComValor, ...osDosOrcamentos]),
    travasFaturarConferencia(empresaId, [...osComValor.map(({ os }) => os), ...orcamentosAbertos.flatMap((o) => o.osGerada ?? [])]),
    osJaFaturadasEmLote(idsComValor),
    prisma.ordemServico.findMany({
      where: { id: { in: idsComValor }, empresaId, status: "CONCLUIDA", emGarantia: false },
      select: { id: true, numero: true, clienteId: true, contratoId: true, dataConclusao: true },
    }),
    obrasQueCobram(empresaId, orcamentosAbertos.map((o) => o.id)),
  ]);
  const pre: PreCargaFatura = { os: new Map(osDaSelecao.map((o) => [o.id, o])), jaFaturadas, itens: itensDasOs, itensContratos, previstos, vigente, orcamentos: new Map(orcamentosAbertos.map((o) => [o.id, o])) };
  // Os portões do Faturar da OS: a prestação de contas do material e a conferência (a OS do contrato também espera)
  const portao = (osId: string) => travasPrestacao.get(osId) ?? travasConferencia.get(osId) ?? null;
  const memo: MemoLeituras = new Map();
  for (const { cliente } of porCliente.values()) lembrarRegimeDoCliente(memo, empresaId, cliente);
  for (const { os, dentroDe, valorLiquido } of osComValor) {
    const titulo = primeiraLinha(os.descricao);
    // Dentro do contrato, o pedido do cliente não segura; o material por conferir, sim (o do contrato com cobrança própria do material, não)
    const comCaminhoProprio = !!dentroDe && !!consolidadoNaFatura.get(os.contratoId!)?.materiaisCampo;
    const bloqueio = (dentroDe ? null : travasOs.get(os.id) ?? null) ?? (comCaminhoProprio ? null : travasCampo.get(os.id) ?? null) ?? portao(os.id);
    add(os.clienteId, {
      chave: `os:${os.id}`, tipo: "os", id: os.id, titulo: rotuloDaOs(os.numero),
      detalhe: [titulo, os.dataConclusao ? `concluída em ${formatarData(os.dataConclusao)}` : ""].filter(Boolean).join(" · "),
      valor: valorLiquido, retencoes: 0, bloqueio, href: `/ordens/${os.id}`, ...(dentroDe ? { dentroDe } : {}),
    });
  }
  for (const orc of orcamentosAbertos) {
    const f = faturaDoOrcamento(orc);
    if (f.valorLiquido <= 0) continue;
    const obra = obras.get(orc.id);
    const bloqueio = (obra ? msgCobradoPelaObra(obra.numero) : null) ?? travasOrcamento.get(orc.id) ?? (orc.osGerada ? travasCampo.get(orc.osGerada.id) ?? portao(orc.osGerada.id) : null);
    const os = orc.osGerada;
    add(orc.clienteId, {
      chave: `orcamento:${orc.id}`, tipo: "orcamento", id: orc.id, titulo: `Orçamento ${orc.codigo}`,
      detalhe: [orc.nome, os ? `${rotuloDaOs(os.numero)} concluída${os.dataConclusao ? ` em ${formatarData(os.dataConclusao)}` : ""}` : ""].filter(Boolean).join(" · "),
      valor: f.valorLiquido, retencoes: 0, bloqueio, href: `/orcamentos/${orc.id}`,
    });
  }

  // O valor e a retenção de cada linha: o mesmo montador da fatura, com tudo o que pode ser cobrado marcado
  await emParalelo([...porCliente], async ([clienteId, lev]) => {
    const origens = linhasOrigem.get(clienteId) ?? [];
    // Sem contrato e sem OS/orçamento com valor (o cliente veio só por OS sem nada a cobrar): a fatura montada não
    // seria lida — ficam só as linhas travadas do automático, como no caminho de baixo
    if (!origens.length && !lev.contratos.length) { lev.linhas = [...(bloqueadas.get(clienteId) ?? [])]; return; }
    const livres = origens.filter((l) => !l.bloqueio);
    const montada = await montarFatura({
      empresaId, cliente: lev.cliente, contratos: lev.contratos, ano, mes,
      selecao: { osIds: livres.filter((l) => l.tipo === "os").map((l) => l.id), orcamentoIds: livres.filter((l) => l.tipo === "orcamento").map((l) => l.id) },
    }, pre);
    const valorDe = async (chave: string, contratoId: string | null) => {
      const linhas = montada.itens.filter((i) => i.grupo === chave).map((i) => ({ ...i, contratoId: montada.contratoDaLinha.get(i.ordem) ?? contratoId }));
      if (!linhas.length) return null;
      const bruto = r2(linhas.reduce((s, i) => s + i.valorTotal, 0));
      const valor = r2(bruto - (montada.descontoPorGrupo.get(chave) ?? 0));
      const ret = await retencoesHerdadas(empresaId, { valorTotal: bruto, valorLiquido: valor, linhas }, { clienteId, contratoId }, memo);
      return { valor, retencoes: ret.total };
    };
    const linhas: LinhaAFaturar[] = [];
    for (const ct of lev.contratos) {
      const v = await valorDe(`contrato:${ct.id}`, ct.id);
      const linha: LinhaAFaturar = {
        chave: `contrato:${ct.id}`, tipo: "contrato", id: ct.id, titulo: `Contrato ${ct.numero}`,
        detalhe: `Mensalidade ${rotuloReferencia(ano, mes, passoCobranca(ct))}`,
        valor: v?.valor ?? 0, retencoes: v?.retencoes ?? 0, bloqueio: null, href: `/contratos/${ct.id}`,
      };
      // Contrato sem mensalidade (só as OS do mês): a linha dele fica, para as OS de dentro terem onde entrar
      const temOs = origens.some((l) => l.dentroDe === linha.chave);
      if (!v && !temOs) continue;
      linhas.push(linha);
      for (const l of origens.filter((x) => x.dentroDe === linha.chave)) {
        const vo = await valorDe(l.chave, ct.id);
        linhas.push({ ...l, valor: vo?.valor ?? l.valor, retencoes: vo?.retencoes ?? 0 });
      }
    }
    linhas.push(...(bloqueadas.get(clienteId) ?? []));
    for (const l of origens.filter((x) => !x.dentroDe)) {
      const v = l.bloqueio ? null : await valorDe(l.chave, null);
      linhas.push({ ...l, valor: v?.valor ?? l.valor, retencoes: v?.retencoes ?? 0 });
    }
    lev.linhas = linhas;
  });
  for (const [id, lev] of porCliente) if (!lev.linhas.length) porCliente.delete(id);
  return porCliente;
}

const paraTela = (lev: Levantado): ClienteAFaturar => ({
  id: lev.cliente.id,
  nome: lev.cliente.nomeFantasia || lev.cliente.nome,
  comAprovacao: lev.cliente.tipoFaturamento === "COM_APROVACAO",
  porContrato: lev.cliente.faturaPorContrato,
  linhas: lev.linhas,
});

/** O "A faturar" da competência (só leitura) */
export async function aFaturarDoMes(empresaId: string, comp: Competencia): Promise<AFaturar> {
  const lev = await levantar(empresaId, comp);
  const clientes = [...lev.values()].map(paraTela).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { competencia: comp, clientes };
}

/* ───────────────────────── Gerar faturas ───────────────────────── */

const ROTULO_TIPO: Record<string, string> = { contrato: "Contrato", os: "OS", orcamento: "Orçamento" };

const MOTIVO: Record<Exclude<ResultadoMedicaoContrato["status"], "criada" | "mes-fechado">, string> = {
  "sem-itens": "Sem valor a cobrar.",
  "ja-cobrado": "Já cobrado em outra fatura.",
  "conta-lancada": "A mensalidade já foi lançada numa conta a receber.",
  "item-faturado": "Um item foi cobrado em outra fatura enquanto esta era gerada: abra o A faturar de novo.",
};

/** O que veio na fatura: registra o faturamento na OS e no orçamento (como o "Faturar" de cada um) */
async function registrarNasOrigens(empresaId: string, usuarioId: string, medicao: { id: string; numero: string }) {
  const itens = await prisma.medicaoItem.findMany({ where: { medicaoId: medicao.id }, select: { ordemServicoId: true, orcamentoId: true } });
  const detalhe = `Fatura ${numeroFatura(medicao.numero)} (Faturar o mês)`;
  for (const osId of new Set(itens.map((i) => i.ordemServicoId).filter((x): x is string => !!x))) {
    await prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: "OS faturada", detalhes: detalhe } });
  }
  for (const orcamentoId of new Set(itens.map((i) => i.orcamentoId).filter((x): x is string => !!x))) {
    await registrarEvento({ empresaId, orcamentoId, tipo: "FATURADO", detalhe, usuarioId });
  }
}

/** Depois da fatura criada: aprovação do cliente (boletim de medição) ou aprovada na hora + a NFS-e */
async function seguirFatura(
  p: { empresaId: string; usuarioId: string; podeEmitirNota: boolean }, lev: Levantado, medicao: { id: string; numero: string },
): Promise<FaturaGerada> {
  const m0 = await prisma.medicao.findUniqueOrThrow({ where: { id: medicao.id }, select: { valorLiquido: true } });
  const fatura: FaturaGerada = {
    id: medicao.id, numero: medicao.numero, cliente: lev.cliente.nomeFantasia || lev.cliente.nome, valor: Number(m0.valorLiquido),
    caminho: "aprovada", nota: null, boleto: false, pendencias: [],
  };
  await marcarEnviada(medicao.id);

  if (lev.cliente.tipoFaturamento === "COM_APROVACAO") {
    fatura.caminho = "aprovacao";
    const email = await enviarMedicao(medicao.id).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "erro no envio" }));
    if (!email.ok) fatura.pendencias.push(`O e-mail com a fatura para aprovação não saiu (${(email.erro ?? "motivo desconhecido").replace(/[.\s]+$/, "")}). Mande o link pela fatura.`);
    return fatura;
  }

  try {
    await aprovarMedicao(medicao.id);
  } catch (e) {
    if (!(e instanceof ErroCobrancaMedicao)) throw e;
    fatura.pendencias.push(e.message);
    return fatura;
  }
  const m = await prisma.medicao.findUniqueOrThrow({ where: { id: medicao.id }, select: { status: true } });
  if (!(STATUS_MEDICAO_EMITE as readonly string[]).includes(m.status)) {
    fatura.nota = "nao";
    fatura.pendencias.push(m.status === "AGUARDANDO_PC" ? "Aguardando o pedido de compra do cliente para emitir a nota." : "A nota não pode sair agora.");
    return fatura;
  }
  fatura.nota = await emitirNota(p, medicao, fatura.pendencias);
  return fatura;
}

/** A NFS-e da fatura pela emissão de sempre (as mesmas pendências da tela). null = não houve tentativa */
async function emitirNota(p: { empresaId: string; usuarioId: string; podeEmitirNota: boolean }, medicao: { id: string; numero: string }, pendencias: string[]) {
  if (!(await temModulo(p.empresaId, "fiscal"))) { pendencias.push("O módulo NFS-e está desligado: registre a nota à mão na fatura."); return "nao" as const; }
  if (!p.podeEmitirNota) { pendencias.push("Sem permissão para emitir NFS-e: quem emite notas emite pela fatura."); return "nao" as const; }
  try {
    const previa = await previaEmissao(p.empresaId, medicao.id);
    if (previa.pendencias.length) { pendencias.push(textoPendenciaNfse(previa.pendencias)); return "nao" as const; }
    if (!previa.grupos.length) { pendencias.push("Nada a emitir na NFS-e: confira os serviços dos itens."); return "nao" as const; }
    await emitirNotas({ id: p.usuarioId, empresaId: p.empresaId }, medicao.id, { origem: "MEDICAO" });
  } catch (e) {
    if (!(e instanceof ErroEmissao)) throw e;
    pendencias.push(e.pendencias?.length ? textoPendenciaNfse(e.pendencias) : `A NFS-e não saiu: ${e.message}`);
    return "nao" as const;
  }
  const depois = await prisma.medicao.findUnique({ where: { id: medicao.id }, select: { status: true } });
  return depois?.status === "NF_EMITIDA" ? "autorizada" as const : "enviada" as const;
}

/**
 * Gera as faturas da competência com o que ficou marcado. O que não está mais a faturar (cobrado no meio-tempo,
 * travado) fica de fora com o motivo; o desmarcado também aparece no resumo, para o próximo faturamento.
 */
export async function gerarFaturasDoMes(p: {
  empresaId: string; usuarioId: string; podeEmitirNota: boolean; competencia: Competencia; selecao: SelecaoCliente[];
}): Promise<ResumoFaturamento> {
  const { empresaId, competencia: { ano, mes } } = p;
  const atual = await levantar(empresaId, p.competencia);
  const faturas: FaturaGerada[] = [];
  const fora: ItemFora[] = [];
  const pedidas = new Map(p.selecao.map((s) => [s.clienteId, new Set(s.chaves)]));

  // Pedido para cliente/linha que não está mais a faturar: já cobrado ou travado no meio-tempo
  for (const s of p.selecao) {
    const lev = atual.get(s.clienteId);
    for (const chave of s.chaves) {
      if (lev?.linhas.some((l) => l.chave === chave)) continue;
      fora.push({ cliente: lev ? paraTela(lev).nome : "Cliente", item: ROTULO_TIPO[chave.split(":")[0]] ?? "Item", motivo: "Não está mais a faturar (cobrado em outra fatura ou fora da competência)." });
    }
  }

  for (const [clienteId, lev] of atual) {
    const tela = paraTela(lev);
    const marcadas = pedidas.get(clienteId) ?? new Set<string>();
    const validas = new Set(chavesValidas(tela, marcadas));
    for (const l of tela.linhas) {
      if (validas.has(l.chave)) continue;
      fora.push({ cliente: tela.nome, item: l.titulo, motivo: l.bloqueio ?? (marcadas.has(l.chave) ? "O contrato dela ficou desmarcado." : "Desmarcado: fica para o próximo faturamento.") });
    }
    if (!validas.size) continue;

    const linhas = tela.linhas.filter((l) => validas.has(l.chave));
    const contratos = lev.contratos.filter((c) => validas.has(`contrato:${c.id}`));
    const osDe = (pred: (l: LinhaAFaturar) => boolean) => linhas.filter((l) => l.tipo === "os" && pred(l)).map((l) => l.id);
    const orcamentoIds = linhas.filter((l) => l.tipo === "orcamento").map((l) => l.id);
    const pedidos: { contratos: Contrato[]; osIds: string[]; orcamentoIds: string[]; porContrato?: boolean; rotulo: string }[] = [];
    if (lev.cliente.faturaPorContrato && contratos.length) {
      for (const ct of contratos) pedidos.push({ contratos: [ct], porContrato: true, osIds: osDe((l) => l.dentroDe === `contrato:${ct.id}`), orcamentoIds: [], rotulo: `Contrato ${ct.numero}` });
      const soltas = osDe((l) => !l.dentroDe);
      if (soltas.length || orcamentoIds.length) pedidos.push({ contratos: [], osIds: soltas, orcamentoIds, rotulo: "OS e orçamentos" });
    } else {
      pedidos.push({ contratos, osIds: osDe(() => true), orcamentoIds, rotulo: "Fatura" });
    }

    for (const ped of pedidos) {
      const entradas = await separarPorRetencao({
        empresaId, cliente: lev.cliente, contratos: ped.contratos, ano, mes, porContrato: ped.porContrato,
        selecao: { osIds: ped.osIds, orcamentoIds: ped.orcamentoIds },
      });
      for (const entrada of entradas) {
        const r = await gerarMedicaoDeContratos(entrada);
        if (r.status !== "criada") { fora.push({ cliente: tela.nome, item: ped.rotulo, motivo: r.status === "mes-fechado" ? r.erro : MOTIVO[r.status] }); continue; }
        await registrarNasOrigens(empresaId, p.usuarioId, r.medicao);
        faturas.push(await seguirFatura(p, lev, r.medicao));
      }
    }
  }
  return { faturas, fora, total: r2(faturas.reduce((s, f) => s + f.valor, 0)) };
}
