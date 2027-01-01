/**
 * PEDIDO DO CLIENTE — servidor. A regra pura está em ./regra; aqui, as consultas e as gravações:
 *  - quem está "Aguardando pedido" (o `where` das listas, do filtro rápido, do painel e do sino);
 *  - registrar o pedido (um pedido cobre várias OS e orçamentos do MESMO cliente) e liberar sem pedido;
 *  - as travas da fatura, da NFS-e e do início da execução;
 *  - o número do pedido para a discriminação da NFS-e.
 *
 * Um jeito só: o "Registrar PC recebido" da fatura (medição) também passa por `registrarPedido`, e a fatura
 * que estava "Aguardando PC" avança sozinha quando todas as OS e orçamentos dela têm pedido (ou foram liberados).
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { somaDasNegociacoes } from "@/lib/orcamentos/valor-da-negociacao-server";
import { TAMANHO_MAX_PEDIDO } from "@/lib/pedido-cliente/arquivo";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { faturadoDoEmpenho, saldoDoEmpenho } from "@/lib/contratos/empenhos";
import { prisma } from "@/lib/prisma";
import { validarDataUrl } from "@/lib/anexos-server";
import { FATURAS_EMITIDAS, whereMedicaoAguardando, whereOrcamentoAguardando, whereOsAguardando } from "@/lib/pedido-cliente/where";
export { whereOrcamentoAguardando, whereOsAguardando };
import { chaveHojeBR } from "@/lib/fuso";
import { MSG_FORA_DO_ESCOPO } from "@/lib/escopo/proprios-server";
import { MSG_MOTIVO_RECUSA, MSG_PEDIDO_RESOLVIDO, MSG_PEDIDO_RETIRADO } from "@/lib/pedido-cliente/lembretes";
import { avisarRecusaPorEmail } from "@/lib/pedido-cliente/recusa-email-server";
import {
  aguardandoPedido, alertaValorPedido, inicioDaEspera, limparMotivo, limparNumeroPedido, modoEfetivo, MSG_MOTIVO, textoPedidoNaNota,
  travaFaturar, travaIniciar, DIAS_ALERTA_PEDIDO_PADRAO, reais, diasEsperando, type ModoPedido, type SituacaoPedido,
} from "@/lib/pedido-cliente/regra";

/** A empresa tem algum cliente (ou unidade) que exige pedido? Sem nenhum, nada disto aparece nas telas. */
export const usaPedidoCliente = cache(async (empresaId: string): Promise<boolean> => {
  const [c, u] = await Promise.all([
    prisma.cliente.findFirst({ where: { empresaId, exigePcAntesNf: true }, select: { id: true } }),
    prisma.unidade.findFirst({ where: { empresaId, exigePedido: { in: ["FATURAR", "EXECUTAR"] } }, select: { id: true } }),
  ]);
  return !!(c || u);
});

/* ───────── a situação de cada OS / orçamento (para a etiqueta e as travas) ───────── */

const SELECT_MODO = { cliente: { select: { exigePcAntesNf: true, exigePedidoExecutar: true } }, unidade: { select: { exigePedido: true } } } as const;
export const SELECT_PEDIDO_OS = {
  id: true, status: true, emGarantia: true, pedidoClienteId: true, pedidoLiberadoEm: true, ...SELECT_MODO,
  medicaoItens: { select: { medicao: { select: { status: true, pcNumero: true } } } },
} as const;
export const SELECT_PEDIDO_ORCAMENTO = {
  id: true, status: true, pedidoClienteId: true, pedidoLiberadoEm: true, ...SELECT_MODO,
  medicaoItens: { select: { medicao: { select: { status: true, pcNumero: true } } } },
  osGerada: { select: { pedidoClienteId: true, pedidoLiberadoEm: true, medicaoItens: { select: { medicao: { select: { status: true, pcNumero: true } } } } } },
} as const;

type ItemMedicao = { medicao: { status: string; pcNumero: string | null } };
// O número na fatura só vale para todas as linhas quando ela já seguiu (PC recebido). A que ainda espera mostra o número
// da OS que já tem pedido, e as outras linhas continuam aguardando o delas
const faturado = (itens: ItemMedicao[] = []) =>
  itens.some((i) => (FATURAS_EMITIDAS as readonly string[]).includes(i.medicao.status) || (!!i.medicao.pcNumero && i.medicao.status === "PC_RECEBIDO"));

export function situacaoDaOs(o: {
  status: string; emGarantia?: boolean; pedidoClienteId: string | null; pedidoLiberadoEm: Date | null;
  cliente: { exigePcAntesNf: boolean; exigePedidoExecutar: boolean } | null; unidade: { exigePedido: string | null } | null; medicaoItens?: ItemMedicao[];
}): SituacaoPedido {
  return {
    modo: modoEfetivo(o.cliente, o.unidade), pedidoId: o.pedidoClienteId, liberado: !!o.pedidoLiberadoEm,
    encerradoSemCobranca: o.status === "CANCELADA" || !!o.emGarantia, faturado: faturado(o.medicaoItens),
  };
}

export function situacaoDoOrcamento(o: {
  status: string; pedidoClienteId: string | null; pedidoLiberadoEm: Date | null;
  cliente: { exigePcAntesNf: boolean; exigePedidoExecutar: boolean } | null; unidade: { exigePedido: string | null } | null; medicaoItens?: ItemMedicao[];
  osGerada?: { pedidoClienteId: string | null; pedidoLiberadoEm: Date | null; medicaoItens?: ItemMedicao[] } | null;
}): SituacaoPedido {
  const g = o.osGerada;
  return {
    modo: modoEfetivo(o.cliente, o.unidade), pedidoId: o.pedidoClienteId ?? g?.pedidoClienteId ?? null, liberado: !!o.pedidoLiberadoEm || !!g?.pedidoLiberadoEm,
    // só o aprovado espera pedido (o enviado ainda nem foi aceito; recusado/cancelado não vai ser cobrado)
    encerradoSemCobranca: o.status !== "APROVADO", faturado: faturado(o.medicaoItens) || faturado(g?.medicaoItens),
  };
}

/* ───────── valores ───────── */

const num = (v: unknown) => Number(v ?? 0) || 0;

/** O valor de cada OS (a soma dos itens dela, como na fatura da OS) */
export async function valoresDasOs(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const g = await prisma.osItemOrcamento.groupBy({ by: ["ordemServicoId"], where: { ordemServicoId: { in: ids } }, _sum: { valorTotal: true } });
  return new Map(g.map((x) => [x.ordemServicoId, num(x._sum.valorTotal)]));
}

/** Contagem e total (R$) das OS aguardando dentro de um filtro de lista (o chip "Aguardando pedido") */
export async function resumoOsAguardando(where: Prisma.OrdemServicoWhereInput) {
  const w = { AND: [where, whereOsAguardando()] };
  const [quantidade, soma] = await Promise.all([
    prisma.ordemServico.count({ where: w }),
    prisma.osItemOrcamento.aggregate({ where: { ordemServico: w }, _sum: { valorTotal: true } }),
  ]);
  return { quantidade, total: num(soma._sum.valorTotal) };
}

/** Contagem e total (R$) dos orçamentos aguardando dentro de um filtro de lista */
export async function resumoOrcamentosAguardando(empresaId: string, where: Prisma.OrcamentoWhereInput) {
  const w = { AND: [where, whereOrcamentoAguardando()] };
  const r = await somaDasNegociacoes(empresaId, w);
  return { quantidade: r.quantidade, total: r.valor };
}

/* ───────── registrar o pedido ───────── */

export interface Quem { empresaId: string; usuarioId: string }
export interface DadosPedido {
  numero: unknown; data?: unknown; valor?: unknown; observacao?: unknown;
  anexo?: { conteudo: string; nome: string } | null;
}
type Falha = { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro });

export function lerDadosPedido(d: DadosPedido): Falha | { numero: string; data: Date; valor: number | null; observacao: string | null; anexo: { conteudo: string; nome: string; tipo: string } | null } {
  const numero = limparNumeroPedido(d.numero);
  if (!numero) return falha(400, "Informe o número do pedido do cliente (até 60 caracteres).");
  const dataTxt = typeof d.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.data) ? d.data : null;
  // dia civil (coluna DATE): o informado, ou hoje em Brasília
  const data = new Date(`${dataTxt ?? chaveHojeBR()}T00:00:00.000Z`);
  if (Number.isNaN(data.getTime())) return falha(400, "Data do pedido inválida. Confira o campo.");
  let valor: number | null = null;
  if (d.valor !== undefined && d.valor !== null && d.valor !== "") {
    valor = Number(d.valor);
    if (!Number.isFinite(valor) || valor < 0 || valor > 1e10) return falha(400, "Valor do pedido inválido. Confira o campo.");
    valor = Math.round(valor * 100) / 100;
  }
  const observacao = typeof d.observacao === "string" ? d.observacao.trim().slice(0, 1000) || null : null;
  let anexo = null;
  if (d.anexo?.conteudo) {
    const v = validarDataUrl(d.anexo.conteudo, d.anexo.nome || "pedido", {
      tipos: ["application/pdf", "image/png", "image/jpeg", "image/webp"], mensagemTipo: "Envie o pedido em PDF ou foto (JPG, PNG, WEBP).",
      tamanhoMax: TAMANHO_MAX_PEDIDO,
    });
    if (!v.ok) return falha(400, v.erro);
    anexo = { conteudo: v.arquivo.conteudo, nome: v.arquivo.nome, tipo: v.arquivo.tipo };
  }
  return { numero, data, valor, observacao, anexo };
}

/** As OS e os orçamentos alvo, da empresa, com o cliente — e a propagação orçamento ⇄ OS gerada dele */
async function alvos(empresaId: string, osIds: string[], orcamentoIds: string[]) {
  const [oss, orcs] = await Promise.all([
    osIds.length ? prisma.ordemServico.findMany({ where: { id: { in: osIds }, empresaId }, select: { id: true, numero: true, clienteId: true, orcamentoOrigemId: true, pedidoClienteId: true } }) : [],
    orcamentoIds.length ? prisma.orcamento.findMany({ where: { id: { in: orcamentoIds }, empresaId }, select: { id: true, codigo: true, clienteId: true, pedidoClienteId: true, osGerada: { select: { id: true, numero: true, pedidoClienteId: true } } } }) : [],
  ]);
  return { oss, orcs };
}

/**
 * As faturas ainda não emitidas dessas OS/orçamentos: o número do pedido vai para elas (é o que entra na NFS-e,
 * lib/faturamento/fatura › referenciaNota), e a que estava "Aguardando PC" segue quando nenhuma linha espera mais.
 */
async function avancarFaturas(tx: Prisma.TransactionClient, osIds: string[], orcamentoIds: string[], extraMedicaoId?: string | null) {
  const medicoes = await tx.medicao.findMany({
    where: { status: { in: ["RASCUNHO", "AGUARDANDO_APROVACAO", "APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO"] }, OR: [{ itens: { some: { OR: [{ ordemServicoId: { in: osIds } }, { orcamentoId: { in: orcamentoIds } }] } } }, ...(extraMedicaoId ? [{ id: extraMedicaoId }] : [])] },
    select: {
      id: true, status: true,
      itens: {
        select: {
          ordemServico: { select: { ...SELECT_PEDIDO_OS, pedidoCliente: { select: { numero: true } } } },
          orcamento: { select: { ...SELECT_PEDIDO_ORCAMENTO, pedidoCliente: { select: { numero: true } } } },
        },
      },
    },
  });
  for (const m of medicoes) {
    // A fatura de contrato não tem OS nem orçamento de onde ler o número: quem grava é o ligarAoPedido. Andar aqui
    // deixava a fatura "liberada" sem o número, e a nota saía sem o pedido que o cliente exige
    if (!m.itens.some((i) => i.ordemServico || i.orcamento)) continue;
    const esperando = m.itens.some((i) => (i.ordemServico && aguardandoPedido(situacaoDaOs(i.ordemServico))) || (i.orcamento && aguardandoPedido(situacaoDoOrcamento(i.orcamento))));
    const numeros = [...new Set(m.itens.map((i) => i.ordemServico?.pedidoCliente?.numero ?? i.orcamento?.pedidoCliente?.numero).filter(Boolean))].join(", ") || null;
    if (numeros) await tx.medicao.update({ where: { id: m.id }, data: { pcNumero: numeros } });
    if (!esperando && m.status === "AGUARDANDO_PC") {
      await tx.medicao.updateMany({ where: { id: m.id, status: "AGUARDANDO_PC" }, data: { status: "PC_RECEBIDO", pcRecebidoEm: new Date() } });
    }
  }
}

/** A fatura de contrato: nenhuma linha vem de OS nem de orçamento */
const SEM_ORIGEM = { none: { OR: [{ ordemServicoId: { not: null } }, { orcamentoId: { not: null } }] } } satisfies Prisma.MedicaoItemListRelationFilter;

/** As linhas da fatura com o pedido de cada OS/orçamento */
export const SELECT_LINHA_FATURA = { ordemServicoId: true, orcamentoId: true, ordemServico: { select: { pedidoClienteId: true } }, orcamento: { select: { pedidoClienteId: true } } } as const;
interface LinhaFatura { ordemServicoId: string | null; orcamentoId: string | null; ordemServico: { pedidoClienteId: string | null } | null; orcamento: { pedidoClienteId: string | null } | null }
/** Das OS e dos orçamentos da fatura, os que ainda não têm pedido; com todos já com pedido, todos (é a troca do pedido) */
export function semPedidoNaFatura(itens: readonly LinhaFatura[], os: string[], orcamentos: string[]): [string[], string[]] {
  const comPedido = new Set(itens.flatMap((i) => [i.ordemServico?.pedidoClienteId ? i.ordemServicoId : null, i.orcamento?.pedidoClienteId ? i.orcamentoId : null]));
  const [o, c] = [os, orcamentos].map((ids) => ids.filter((id) => !comPedido.has(id)));
  return o.length || c.length ? [o, c] : [os, orcamentos];
}

export async function registrarPedido(
  quem: Quem, dados: DadosPedido,
  ligar: {
    osIds?: string[]; orcamentoIds?: string[]; medicaoId?: string | null;
    /** COM-1.1: "Ver só os próprios" — o que vem da fatura passa por aqui (só as OS/orçamentos da pessoa) */
    soDaPessoa?: { os: (ids: string[]) => Promise<string[]>; orcamentos: (ids: string[]) => Promise<string[]> };
  },
): Promise<Falha | { ok: true; pedidoId: string; alerta: string | null; ligadas: { os: number; orcamentos: number } }> {
  const lido = lerDadosPedido(dados);
  if ("ok" in lido) return lido;
  const osIds = [...new Set(ligar.osIds ?? [])].slice(0, 500);
  const orcamentoIds = [...new Set(ligar.orcamentoIds ?? [])].slice(0, 500);
  // A fatura (Registrar PC): as OS e orçamentos dela entram no pedido
  let clienteDaFatura: string | null = null;
  if (ligar.medicaoId) {
    const m = await prisma.medicao.findFirst({ where: { id: ligar.medicaoId, empresaId: quem.empresaId }, select: { clienteId: true, itens: { select: SELECT_LINHA_FATURA } } });
    if (!m) return falha(404, "Fatura não encontrada. Atualize a página.");
    clienteDaFatura = m.clienteId;
    let daFaturaOs = m.itens.map((i) => i.ordemServicoId).filter(Boolean) as string[];
    let daFaturaOrc = m.itens.map((i) => i.orcamentoId).filter(Boolean) as string[];
    if (ligar.soDaPessoa) {
      const [os, orc] = await Promise.all([ligar.soDaPessoa.os(daFaturaOs), ligar.soDaPessoa.orcamentos(daFaturaOrc)]);
      const compartilhada = os.length < daFaturaOs.length || orc.length < daFaturaOrc.length;
      // Nada da fatura é da pessoa: a fatura não existe para ela. Parte é: o pedido vale só nas OS dela (a fatura
      // segue "Aguardando PC" enquanto a OS do outro esperar o pedido dele, e mostra os números dos dois)
      if (compartilhada && !os.length && !orc.length) return falha(404, MSG_FORA_DO_ESCOPO);
      [daFaturaOs, daFaturaOrc] = [os, orc];
    }
    // Só o que ainda não tem pedido: a OS que já tem o dela não troca de pedido porque a fatura registrou o que faltava
    [daFaturaOs, daFaturaOrc] = semPedidoNaFatura(m.itens, daFaturaOs, daFaturaOrc);
    osIds.push(...daFaturaOs); orcamentoIds.push(...daFaturaOrc);
  }
  if (!osIds.length && !orcamentoIds.length && !ligar.medicaoId) return falha(400, "Escolha ao menos uma OS ou orçamento.");
  const { oss, orcs } = await alvos(quem.empresaId, [...new Set(osIds)], [...new Set(orcamentoIds)]);
  if (oss.length !== new Set(osIds).size || orcs.length !== new Set(orcamentoIds).size) return falha(404, "OS ou orçamento não encontrado. Atualize a página.");
  const clientes = new Set([...oss.map((o) => o.clienteId), ...orcs.map((o) => o.clienteId), ...(clienteDaFatura ? [clienteDaFatura] : [])]);
  if (clientes.size !== 1) return falha(400, "Um pedido do cliente cobre OS e orçamentos de um cliente só. Selecione itens do mesmo cliente.");
  const clienteId = [...clientes][0];
  const { todasOs, orcFinais } = await propagacao(quem.empresaId, oss, orcs);

  const pedido = await prisma.$transaction(async (tx) => {
    const p = await tx.pedidoCliente.create({
      data: {
        empresaId: quem.empresaId, clienteId, numero: lido.numero, data: lido.data, valor: lido.valor, observacao: lido.observacao,
        anexo: lido.anexo?.conteudo ?? null, anexoNome: lido.anexo?.nome ?? null, anexoTipo: lido.anexo?.tipo ?? null, criadoPorId: quem.usuarioId,
      },
    });
    await ligarAoPedido(tx, quem, { id: p.id, numero: lido.numero, valor: lido.valor }, todasOs, orcFinais, ligar.medicaoId ?? null);
    return p;
  });

  const daFatura = !todasOs.length && !orcFinais.length && ligar.medicaoId ? await faturaSemOrigem(quem.empresaId, ligar.medicaoId) : null;
  const total = daFatura?.total ?? await totalLigado(todasOs, orcFinais);
  return { ok: true, pedidoId: pedido.id, alerta: alertaValorPedido(lido.valor, total, !!daFatura), ligadas: { os: todasOs.length, orcamentos: orcFinais.length } };
}

type Alvos = Awaited<ReturnType<typeof alvos>>;

/** A propagação: o orçamento leva a OS gerada dele, e a OS leva o orçamento de origem (os que ainda não têm pedido) */
async function propagacao(empresaId: string, oss: Alvos["oss"], orcs: Alvos["orcs"]) {
  const todasOs = new Set(oss.map((o) => o.id));
  const todosOrc = new Set(orcs.map((o) => o.id));
  for (const o of orcs) if (o.osGerada && !o.osGerada.pedidoClienteId) todasOs.add(o.osGerada.id);
  for (const o of oss) if (o.orcamentoOrigemId) todosOrc.add(o.orcamentoOrigemId);
  const origens = await prisma.orcamento.findMany({ where: { id: { in: [...todosOrc].filter((id) => !orcs.some((o) => o.id === id)) }, empresaId, pedidoClienteId: null }, select: { id: true } });
  return { todasOs: [...todasOs], orcFinais: [...orcs.map((o) => o.id), ...origens.map((o) => o.id)] };
}

/**
 * Liga as OS e os orçamentos ao pedido, com o histórico, e avança as faturas (o número vai para elas; a que estava
 * "Aguardando PC" segue). Um caminho só: o pedido informado pelo escritório e o do portal, quando confirmado.
 */
async function ligarAoPedido(
  tx: Prisma.TransactionClient, quem: Quem, pedido: { id: string; numero: string; valor: number | null },
  osAlvo: string[], orcFinais: string[], medicaoId: string | null,
  rotulo: { os: string; orcamento: string } = { os: "Pedido do cliente informado", orcamento: "Pedido do cliente" },
) {
  if (osAlvo.length) await tx.ordemServico.updateMany({ where: { id: { in: osAlvo }, empresaId: quem.empresaId }, data: { pedidoClienteId: pedido.id } });
  if (orcFinais.length) await tx.orcamento.updateMany({ where: { id: { in: orcFinais }, empresaId: quem.empresaId }, data: { pedidoClienteId: pedido.id } });
  const detalhe = `nº ${pedido.numero}${pedido.valor != null ? ` · ${reais(pedido.valor)}` : ""}`;
  if (osAlvo.length) await tx.osHistorico.createMany({ data: osAlvo.map((id) => ({ ordemServicoId: id, usuarioId: quem.usuarioId, acao: rotulo.os, detalhes: detalhe })) });
  if (orcFinais.length) await tx.orcamentoEvento.createMany({ data: orcFinais.map((id) => ({ empresaId: quem.empresaId, orcamentoId: id, tipo: "PEDIDO_CLIENTE", detalhe: `${rotulo.orcamento} ${detalhe}`, usuarioId: quem.usuarioId })) });
  await avancarFaturas(tx, osAlvo, orcFinais, medicaoId);
  // A fatura sem OS nem orçamento (contrato): o PC vai direto nela. A liberada que ficou sem número também recebe,
  // enquanto a nota não saiu
  if (medicaoId) {
    // Contrato público: o número é o de um empenho dele? A fatura sai do saldo desse empenho
    const doContrato = await tx.medicao.findUnique({ where: { id: medicaoId, empresaId: quem.empresaId }, select: { contratoId: true } });
    const empenho = doContrato?.contratoId ? await tx.contratoEmpenho.findUnique({ where: { contratoId_numero: { contratoId: doContrato.contratoId, numero: pedido.numero } }, select: { id: true } }) : null;
    if (empenho) await tx.medicao.update({ where: { id: medicaoId }, data: { empenhoId: empenho.id } });
    await tx.medicao.updateMany({ where: { id: medicaoId, OR: [{ status: "AGUARDANDO_PC" }, { status: "PC_RECEBIDO", pcNumero: null }], itens: SEM_ORIGEM }, data: { status: "PC_RECEBIDO", pcNumero: pedido.numero, pcRecebidoEm: new Date() } });
  }
}

/**
 * PC-2 — o escritório CONFIRMA o pedido de compra que o comprador anexou no portal: liga as OS e os orçamentos
 * que ele disse cobrir (os que ainda esperam; o que nesse meio-tempo ganhou outro pedido fica como está) e o
 * faturamento segue, pelo mesmo caminho do pedido informado pela equipe.
 */
export async function confirmarPedidoDoPortal(quem: Quem, pedidoId: string) {
  const p = await prisma.pedidoCliente.findFirst({
    where: { id: pedidoId, empresaId: quem.empresaId },
    select: { id: true, numero: true, valor: true, situacao: true, clienteId: true, osPropostas: true, orcamentosPropostos: true },
  });
  if (!p) return falha(404, "Pedido do cliente não encontrado. Atualize a página.");
  if (p.situacao === "RESOLVIDO") return falha(409, MSG_PEDIDO_RESOLVIDO);
  if (p.situacao === "RETIRADO") return falha(409, MSG_PEDIDO_RETIRADO);
  if (p.situacao !== "CONFERIR") return falha(409, "Este pedido já foi conferido.");
  const { oss, orcs } = await alvos(quem.empresaId, p.osPropostas, p.orcamentosPropostos);
  // Só os do mesmo cliente que ainda não têm pedido (outro cliente nunca entra, mesmo que o id venha errado)
  const livresOs = oss.filter((o) => o.clienteId === p.clienteId && !o.pedidoClienteId);
  const livresOrc = orcs.filter((o) => o.clienteId === p.clienteId && !o.pedidoClienteId);
  const { todasOs, orcFinais } = await propagacao(quem.empresaId, livresOs, livresOrc);
  const valor = p.valor == null ? null : Number(p.valor);
  const confirmou = await prisma.$transaction(async (tx) => {
    // a trava da confirmação: dois cliques (ou duas pessoas) não ligam duas vezes
    const r = await tx.pedidoCliente.updateMany({ where: { id: p.id, situacao: "CONFERIR" }, data: { situacao: "CONFIRMADO", conferidoEm: new Date(), conferidoPorId: quem.usuarioId, motivoRecusa: null } });
    if (!r.count) return false;
    await ligarAoPedido(tx, quem, { id: p.id, numero: p.numero, valor }, todasOs, orcFinais, null, { os: "Pedido do cliente confirmado (enviado pelo portal)", orcamento: "Pedido do cliente confirmado (enviado pelo portal)" });
    return true;
  });
  if (!confirmou) return falha(409, "Este pedido já foi conferido.");
  const total = await totalLigado(todasOs, orcFinais);
  return { ok: true as const, alerta: alertaValorPedido(valor, total), ligadas: { os: todasOs.length, orcamentos: orcFinais.length } };
}

/** PC-2 — o escritório RECUSA o pedido do portal, com o motivo (o cliente vê no portal e recebe por e-mail). Nada é ligado. */
export async function recusarPedidoDoPortal(quem: Quem, pedidoId: string, motivoBruto: unknown) {
  const motivo = limparMotivo(motivoBruto);
  if (!motivo) return falha(400, MSG_MOTIVO_RECUSA);
  const p = await prisma.pedidoCliente.findFirst({ where: { id: pedidoId, empresaId: quem.empresaId }, select: { id: true, numero: true, situacao: true, clienteId: true, osPropostas: true, orcamentosPropostos: true } });
  if (!p) return falha(404, "Pedido do cliente não encontrado. Atualize a página.");
  if (p.situacao === "RESOLVIDO") return falha(409, MSG_PEDIDO_RESOLVIDO);
  if (p.situacao === "RETIRADO") return falha(409, MSG_PEDIDO_RETIRADO);
  if (p.situacao !== "CONFERIR") return falha(409, "Este pedido já foi conferido.");
  const { oss, orcs } = await alvos(quem.empresaId, p.osPropostas, p.orcamentosPropostos);
  const recusou = await prisma.$transaction(async (tx) => {
    const r = await tx.pedidoCliente.updateMany({ where: { id: p.id, situacao: "CONFERIR" }, data: { situacao: "RECUSADO", conferidoEm: new Date(), conferidoPorId: quem.usuarioId, motivoRecusa: motivo } });
    if (!r.count) return false;
    const doCliente = oss.filter((o) => o.clienteId === p.clienteId);
    if (doCliente.length) await tx.osHistorico.createMany({ data: doCliente.map((o) => ({ ordemServicoId: o.id, usuarioId: quem.usuarioId, acao: "Pedido de compra do portal recusado", detalhes: `nº ${p.numero} · ${motivo}` })) });
    const orcDoCliente = orcs.filter((o) => o.clienteId === p.clienteId);
    if (orcDoCliente.length) await tx.orcamentoEvento.createMany({ data: orcDoCliente.map((o) => ({ empresaId: quem.empresaId, orcamentoId: o.id, tipo: "PEDIDO_CLIENTE", detalhe: `Pedido de compra do portal nº ${p.numero} recusado: ${motivo}`, usuarioId: quem.usuarioId })) });
    return true;
  });
  if (!recusou) return falha(409, "Este pedido já foi conferido.");
  // Leva I.2: o cliente recebe a recusa e o motivo por e-mail; a falha do envio não desfaz a recusa
  const email = await avisarRecusaPorEmail(quem.empresaId, p.id, quem.usuarioId)
    .catch((e: unknown) => ({ ok: false, erro: (e as Error)?.message ?? "erro no envio" }));
  return { ok: true as const, email };
}

/**
 * A fatura de contrato (sem OS nem orçamento), para a gaveta do pedido: o número e o total dela, e o pedido usado na
 * última fatura do MESMO contrato (o empenho do órgão público vale para vários meses). null: a fatura tem OS ou orçamento.
 */
export async function faturaSemOrigem(empresaId: string, medicaoId: string): Promise<{ numero: string; total: number; ultimoPedido: string | null; empenhos: { numero: string; saldo: number }[] } | null> {
  const m = await prisma.medicao.findFirst({ where: { id: medicaoId, empresaId, itens: SEM_ORIGEM }, select: { numero: true, valorLiquido: true, contratoId: true } });
  if (!m) return null;
  const ultima = m.contratoId ? await prisma.medicao.findFirst({
    where: { empresaId, contratoId: m.contratoId, id: { not: medicaoId }, pcNumero: { not: null }, status: { not: "CANCELADA" } },
    orderBy: [{ ano: "desc" }, { mes: "desc" }, { criadoEm: "desc" }], select: { pcNumero: true },
  }) : null;
  return { numero: m.numero, total: num(m.valorLiquido), ultimoPedido: limparNumeroPedido(ultima?.pcNumero), empenhos: await empenhosDoContrato(empresaId, m.contratoId) };
}

/** Contrato público: os empenhos com o saldo, para escolher em vez de digitar o número. Sem empenho, nada */
async function empenhosDoContrato(empresaId: string, contratoId: string | null) {
  if (!contratoId) return [];
  const l = await prisma.contratoEmpenho.findMany({
    where: { empresaId, contratoId }, orderBy: { data: "desc" },
    select: { numero: true, valor: true, valorAnulado: true, faturas: { select: { status: true, valorLiquido: true } } },
  });
  return l.map((e) => ({ numero: e.numero, saldo: saldoDoEmpenho({ valor: num(e.valor), valorAnulado: num(e.valorAnulado) }, faturadoDoEmpenho(e.faturas.map((f) => ({ status: f.status, valorLiquido: num(f.valorLiquido) })))) }));
}

/** O total das OS e orçamentos ligados (o orçamento que gerou uma das OS não conta duas vezes) */
export async function totalLigado(osIds: string[], orcamentoIds: string[]) {
  const [valores, orcs, origens] = await Promise.all([
    valoresDasOs(osIds),
    orcamentoIds.length ? prisma.orcamento.findMany({ where: { id: { in: orcamentoIds } }, select: { id: true, tipo: true, totalGeral: true, valorMensal: true } }) : [],
    osIds.length ? prisma.ordemServico.findMany({ where: { id: { in: osIds }, orcamentoOrigemId: { not: null } }, select: { orcamentoOrigemId: true } }) : [],
  ]);
  const jaNaOs = new Set(origens.map((o) => o.orcamentoOrigemId));
  return [...valores.values()].reduce((s, v) => s + v, 0) + orcs.filter((o) => !jaNaOs.has(o.id)).reduce((s, o) => s + valorDaNegociacao(o), 0);
}

/** Corrigir o pedido (número, data, valor, observação, anexo) — as ligações ficam */
export async function editarPedido(quem: Quem, pedidoId: string, dados: DadosPedido & { manterAnexo?: boolean }) {
  const atual = await prisma.pedidoCliente.findFirst({ where: { id: pedidoId, empresaId: quem.empresaId }, select: { id: true, numero: true, clienteId: true, ordens: { select: { id: true } }, orcamentos: { select: { id: true } } } });
  if (!atual) return falha(404, "Pedido do cliente não encontrado. Atualize a página.");
  const lido = lerDadosPedido(dados);
  if ("ok" in lido) return lido;
  await prisma.$transaction(async (tx) => {
    await tx.pedidoCliente.update({
      where: { id: pedidoId },
      data: {
        numero: lido.numero, data: lido.data, valor: lido.valor, observacao: lido.observacao,
        ...(lido.anexo ? { anexo: lido.anexo.conteudo, anexoNome: lido.anexo.nome, anexoTipo: lido.anexo.tipo } : dados.manterAnexo === false ? { anexo: null, anexoNome: null, anexoTipo: null } : {}),
      },
    });
    if (atual.ordens.length) {
      await tx.osHistorico.createMany({ data: atual.ordens.map((o) => ({ ordemServicoId: o.id, usuarioId: quem.usuarioId, acao: "Pedido do cliente corrigido", detalhes: atual.numero === lido.numero ? `nº ${lido.numero}` : `nº ${atual.numero} → nº ${lido.numero}` })) });
    }
    if (atual.numero === lido.numero) return;
    // O número certo vai para as faturas que ainda não tiveram nota (é ele que sai na NFS-e); a que já teve fica como saiu
    await avancarFaturas(tx, atual.ordens.map((o) => o.id), atual.orcamentos.map((o) => o.id));
    // A fatura sem OS nem orçamento (contrato) guarda só o número
    await tx.medicao.updateMany({
      where: { empresaId: quem.empresaId, clienteId: atual.clienteId, pcNumero: atual.numero, status: "PC_RECEBIDO", itens: { none: { OR: [{ ordemServicoId: { not: null } }, { orcamentoId: { not: null } }] } } },
      data: { pcNumero: lido.numero },
    });
  });
  const total = await totalLigado(atual.ordens.map((o) => o.id), atual.orcamentos.map((o) => o.id));
  return { ok: true as const, alerta: alertaValorPedido(lido.valor, total) };
}

/** Liberar sem pedido (quem tem a permissão): fica na OS/orçamento e no histórico, com o motivo */
export async function liberarSemPedido(quem: Quem, ligar: { osIds?: string[]; orcamentoIds?: string[] }, motivoBruto: unknown) {
  const motivo = limparMotivo(motivoBruto);
  if (!motivo) return falha(400, MSG_MOTIVO);
  const osIds = [...new Set(ligar.osIds ?? [])].slice(0, 500);
  const orcamentoIds = [...new Set(ligar.orcamentoIds ?? [])].slice(0, 500);
  if (!osIds.length && !orcamentoIds.length) return falha(400, "Escolha ao menos uma OS ou orçamento.");
  const { oss, orcs } = await alvos(quem.empresaId, osIds, orcamentoIds);
  if (oss.length !== osIds.length || orcs.length !== orcamentoIds.length) return falha(404, "OS ou orçamento não encontrado. Atualize a página.");
  // Como no pedido informado: o orçamento leva a OS que já saiu dele (a que não tem pedido nem liberação)
  const geradas = await prisma.ordemServico.findMany({ where: { orcamentoOrigemId: { in: orcamentoIds }, empresaId: quem.empresaId, pedidoClienteId: null, pedidoLiberadoEm: null }, select: { id: true } });
  const todasOs = [...new Set([...osIds, ...geradas.map((o) => o.id)])];
  const agora = new Date();
  const dados = { pedidoLiberadoEm: agora, pedidoLiberadoPorId: quem.usuarioId, pedidoLiberadoMotivo: motivo };
  await prisma.$transaction(async (tx) => {
    if (todasOs.length) {
      await tx.ordemServico.updateMany({ where: { id: { in: todasOs }, empresaId: quem.empresaId }, data: dados });
      await tx.osHistorico.createMany({ data: todasOs.map((id) => ({ ordemServicoId: id, usuarioId: quem.usuarioId, acao: "Liberada sem pedido do cliente", detalhes: motivo })) });
    }
    if (orcamentoIds.length) {
      await tx.orcamento.updateMany({ where: { id: { in: orcamentoIds }, empresaId: quem.empresaId }, data: dados });
      await tx.orcamentoEvento.createMany({ data: orcamentoIds.map((id) => ({ empresaId: quem.empresaId, orcamentoId: id, tipo: "PEDIDO_CLIENTE", detalhe: `Liberado sem pedido do cliente: ${motivo}`, usuarioId: quem.usuarioId })) });
    }
    await avancarFaturas(tx, todasOs, orcamentoIds);
  });
  return { ok: true as const, liberadas: osIds.length + orcamentoIds.length };
}

/* ───────── travas ───────── */

export async function travaFaturarOs(empresaId: string, osId: string) {
  const o = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: SELECT_PEDIDO_OS });
  return o ? travaFaturar([situacaoDaOs(o)]) : null;
}

/**
 * O mesmo de `travaFaturarOs` para muitas OS de uma vez (o "A faturar" da empresa grande tem milhares): uma consulta
 * por lote no lugar de uma por OS. OS de outra empresa ou inexistente: null, como na de uma OS só.
 */
export async function travasFaturarOs(empresaId: string, osIds: string[]): Promise<Map<string, string | null>> {
  const saida = new Map<string, string | null>();
  const unicos = [...new Set(osIds)];
  for (let i = 0; i < unicos.length; i += 5000) {
    const oss = await prisma.ordemServico.findMany({ where: { id: { in: unicos.slice(i, i + 5000) }, empresaId }, select: SELECT_PEDIDO_OS });
    for (const o of oss) saida.set(o.id, travaFaturar([situacaoDaOs(o)]));
  }
  return saida;
}

export async function travaFaturarOrcamento(empresaId: string, orcamentoId: string) {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: SELECT_PEDIDO_ORCAMENTO });
  return o ? travaFaturar([situacaoDoOrcamento(o)]) : null;
}

/** O mesmo de `travaFaturarOrcamento` para muitos orçamentos de uma vez (o "A faturar") */
export async function travasFaturarOrcamentos(empresaId: string, orcamentoIds: string[]): Promise<Map<string, string | null>> {
  const saida = new Map<string, string | null>();
  const unicos = [...new Set(orcamentoIds)];
  for (let i = 0; i < unicos.length; i += 5000) {
    const orcs = await prisma.orcamento.findMany({ where: { id: { in: unicos.slice(i, i + 5000) }, empresaId }, select: SELECT_PEDIDO_ORCAMENTO });
    for (const o of orcs) saida.set(o.id, travaFaturar([situacaoDoOrcamento(o)]));
  }
  return saida;
}

/** O início da execução (escritório, "Cheguei" e iniciar no app): só no modo "para executar e faturar" */
export async function travaIniciarAtividade(empresaId: string, atividadeId: string): Promise<string | null> {
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { ordemServico: { select: SELECT_PEDIDO_OS } } });
  return a ? travaIniciar(situacaoDaOs(a.ordemServico)) : null;
}

/* ───────── painel e sino ───────── */

/** As OS aguardando da empresa (o painel de pendências): quantas e o total, para a lista filtrada */
/** `escopoOs` (COM-1, "Ver só os próprios"): vazio = sem limite */
export async function resumoAguardandoEmpresa(empresaId: string, escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  return resumoOsAguardando(Object.keys(escopoOs).length ? { AND: [{ empresaId }, escopoOs] } : { empresaId });
}

/** As OS aguardando há mais que os dias da empresa (desde a conclusão; no "para executar", desde a aprovação), a mais antiga antes */
export async function idsPedidoAtrasado(empresaId: string, agora: Date = new Date(), escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  const [cfg, oss] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { pedidoClienteDiasAlerta: true } }),
    prisma.ordemServico.findMany({
      where: Object.keys(escopoOs).length ? { AND: [{ empresaId, ...whereOsAguardando() }, escopoOs] } : { empresaId, ...whereOsAguardando() },
      select: { id: true, criadoEm: true, dataConclusao: true, ...SELECT_MODO, orcamentoOrigem: { select: { assinadoEm: true } } },
      orderBy: { criadoEm: "asc" },
    }),
  ]);
  const dias = cfg?.pedidoClienteDiasAlerta ?? DIAS_ALERTA_PEDIDO_PADRAO;
  const atrasadas = oss.filter((o) => {
    const inicio = inicioDaEspera({ modo: modoEfetivo(o.cliente, o.unidade), aprovadoEm: o.orcamentoOrigem?.assinadoEm ?? null, criadoEm: o.criadoEm, concluidoEm: o.dataConclusao });
    return inicio !== null && diasEsperando(inicio, agora) > dias;
  });
  return { ids: atrasadas.map((o) => o.id), dias };
}

/** O sino: quantas são, a mais antiga e os dias da empresa. A lista de OS (?aviso=pedido-parado) usa os mesmos ids */
export async function contarPedidosAtrasados(empresaId: string, agora: Date = new Date(), escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  const { ids, dias } = await idsPedidoAtrasado(empresaId, agora, escopoOs);
  return { pedidosAtrasados: ids.length, pedidoAtrasadoOsId: ids[0] ?? null, diasAlertaPedido: dias };
}

/**
 * Para onde vai a fatura aprovada: "Aguardando PC" se alguma OS/orçamento dela ainda espera o pedido do cliente
 * (ou, na fatura sem OS nem orçamento — a de contrato —, se o cliente exige o pedido); senão, segue, já com o
 * número do pedido das linhas.
 */
export async function situacaoDaFaturaAprovada(medicaoId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<{ status: "AGUARDANDO_PC" | "PC_RECEBIDO"; pcNumero: string | null }> {
  const m = await db.medicao.findUnique({
    where: { id: medicaoId },
    select: {
      empenhoId: true,
      cliente: { select: { exigePcAntesNf: true } },
      itens: { select: { ordemServico: { select: { ...SELECT_PEDIDO_OS, pedidoCliente: { select: { numero: true } } } }, orcamento: { select: { ...SELECT_PEDIDO_ORCAMENTO, pedidoCliente: { select: { numero: true } } } } } },
    },
  });
  if (!m) return { status: "PC_RECEBIDO", pcNumero: null };
  const linhas = m.itens.filter((i) => i.ordemServico || i.orcamento);
  const esperando = linhas.length
    ? linhas.some((i) => (i.ordemServico && aguardandoPedido(situacaoDaOs(i.ordemServico))) || (i.orcamento && aguardandoPedido(situacaoDoOrcamento(i.orcamento))))
    : m.cliente.exigePcAntesNf && !m.empenhoId; // contrato público: o empenho já escolhido na fatura é o pedido
  const numeros = [...new Set(linhas.map((i) => i.ordemServico?.pedidoCliente?.numero ?? i.orcamento?.pedidoCliente?.numero).filter(Boolean))] as string[];
  return { status: esperando ? "AGUARDANDO_PC" : "PC_RECEBIDO", pcNumero: esperando ? null : numeros.join(", ") || null };
}

/** O início pela OS (o status manual "Em andamento" no escritório): a mesma trava do início da atividade */
export async function travaIniciarOs(empresaId: string, osId: string): Promise<string | null> {
  const o = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: SELECT_PEDIDO_OS });
  return o ? travaIniciar(situacaoDaOs(o)) : null;
}

/** A etiqueta de cada linha (lista de OS, cabeçalho): null = o cliente não exige (nada aparece) */
export interface PedidoDaLinha {
  aguardando: boolean; pedido: { id: string; numero: string } | null; liberadoMotivo: string | null;
  /** PC-2: um pedido de compra do portal cobre este item e espera a conferência do escritório */
  conferir: { id: string; numero: string } | null;
  /** PC-2: o último lembrete por e-mail ao contato de compras (ISO) */
  ultimoLembrete: string | null;
}

/** PC-2: os pedidos do portal em conferência e o último lembrete de cada item (a etiqueta do escritório) */
async function conferenciaELembretes(empresaId: string, tipo: "os" | "orcamento", ids: string[]) {
  const campo = tipo === "os" ? "osPropostas" : "orcamentosPropostos";
  const [conf, lembretes] = await Promise.all([
    prisma.pedidoCliente.findMany({ where: { empresaId, situacao: "CONFERIR", [campo]: { hasSome: ids } }, select: { id: true, numero: true, osPropostas: true, orcamentosPropostos: true }, orderBy: { criadoEm: "desc" } }),
    tipo === "os"
      ? prisma.pedidoClienteLembrete.groupBy({ by: ["ordemServicoId"], where: { empresaId, ordemServicoId: { in: ids } }, _max: { enviadoEm: true } })
      : prisma.pedidoClienteLembrete.groupBy({ by: ["orcamentoId"], where: { empresaId, orcamentoId: { in: ids } }, _max: { enviadoEm: true } }),
  ]);
  const conferir = new Map<string, { id: string; numero: string }>();
  for (const p of conf) for (const id of p[campo]) if (!conferir.has(id)) conferir.set(id, { id: p.id, numero: p.numero });
  const ultimo = new Map<string, string>();
  for (const l of lembretes as { ordemServicoId?: string | null; orcamentoId?: string | null; _max: { enviadoEm: Date | null } }[]) {
    const id = (tipo === "os" ? l.ordemServicoId : l.orcamentoId) ?? null;
    if (id && l._max.enviadoEm) ultimo.set(id, l._max.enviadoEm.toISOString());
  }
  return { conferir, ultimo };
}

/** As etiquetas das OS; vazio quando a empresa não tem nenhum cliente que exige pedido */
export async function pedidoDasOs(empresaId: string, ids: string[]): Promise<Map<string, PedidoDaLinha>> {
  if (!ids.length || !(await usaPedidoCliente(empresaId))) return new Map();
  const [oss, extra] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { id: { in: ids }, empresaId },
      select: { ...SELECT_PEDIDO_OS, pedidoLiberadoMotivo: true, pedidoCliente: { select: { id: true, numero: true } } },
    }),
    conferenciaELembretes(empresaId, "os", ids),
  ]);
  const r = new Map<string, PedidoDaLinha>();
  for (const o of oss) {
    const s = situacaoDaOs(o);
    if (s.modo === "NAO" && !o.pedidoCliente) continue;
    const aguardando = aguardandoPedido(s);
    r.set(o.id, {
      aguardando, pedido: o.pedidoCliente, liberadoMotivo: o.pedidoLiberadoEm ? o.pedidoLiberadoMotivo : null,
      conferir: aguardando ? extra.conferir.get(o.id) ?? null : null, ultimoLembrete: aguardando ? extra.ultimo.get(o.id) ?? null : null,
    });
  }
  return r;
}

/** As etiquetas dos orçamentos (mesma regra) */
export async function pedidoDosOrcamentos(empresaId: string, ids: string[]): Promise<Map<string, PedidoDaLinha>> {
  if (!ids.length || !(await usaPedidoCliente(empresaId))) return new Map();
  const [orcs, extra] = await Promise.all([
    prisma.orcamento.findMany({
      where: { id: { in: ids }, empresaId },
      select: { ...SELECT_PEDIDO_ORCAMENTO, pedidoLiberadoMotivo: true, pedidoCliente: { select: { id: true, numero: true } } },
    }),
    conferenciaELembretes(empresaId, "orcamento", ids),
  ]);
  const r = new Map<string, PedidoDaLinha>();
  for (const o of orcs) {
    const s = situacaoDoOrcamento(o);
    if (s.modo === "NAO" && !o.pedidoCliente) continue;
    const aguardando = aguardandoPedido(s);
    r.set(o.id, {
      aguardando, pedido: o.pedidoCliente, liberadoMotivo: o.pedidoLiberadoEm ? o.pedidoLiberadoMotivo : null,
      conferir: aguardando ? extra.conferir.get(o.id) ?? null : null, ultimoLembrete: aguardando ? extra.ultimo.get(o.id) ?? null : null,
    });
  }
  return r;
}

/** Faturas da lista que esperam o pedido do cliente (a etiqueta) — vazio quando a empresa não usa */
export async function medicoesAguardando(empresaId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length || !(await usaPedidoCliente(empresaId))) return new Set();
  const r = await prisma.medicao.findMany({ where: { id: { in: ids }, empresaId, ...whereMedicaoAguardando() }, select: { id: true } });
  return new Set(r.map((m) => m.id));
}

/** O filtro rápido das faturas: quantas esperam o pedido e o total (R$) */
export async function resumoMedicoesAguardando(where: Prisma.MedicaoWhereInput) {
  const r = await prisma.medicao.aggregate({ where: { AND: [where, whereMedicaoAguardando()] }, _count: { _all: true }, _sum: { valorLiquido: true } });
  return { quantidade: r._count._all, total: num(r._sum.valorLiquido) };
}
