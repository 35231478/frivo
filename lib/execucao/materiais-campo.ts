/**
 * MATERIAIS USADOS EM CAMPO — lado do banco. As regras são as puras de lib/tecnico/materiais.ts.
 *
 *  - Técnico (fila do app, lib/tecnico/sync): grava/corrige a linha dele (`gravarMaterial`) e remove a linha
 *    dele com a atividade aberta (`removerMaterial`). Idempotente pelo `clientId`.
 *  - Escritório (OS › Materiais usados em campo): corrige a quantidade ou estorna QUALQUER linha da OS, com
 *    registro de quem fez (`corrigido_*` / `removido_*` + histórico da OS).
 *
 * Toda mudança acerta o estoque NA MESMA TRANSAÇÃO, só pela diferença (movimentar trava a linha do produto):
 *  - linha ligada a uma separação da OS: o consumo dela passa a ser a soma das linhas do campo (a reserva troca
 *    para saída; nunca baixa duas vezes) — o mesmo estado CONSUMIDO do fluxo do Estoque (E4.2);
 *  - linha sem separação: SAIDA direta (ESTORNO_SAIDA ao diminuir/estornar);
 *  - produto que não controla estoque: a mesma SAIDA, que dá o custo da OS, sem aviso de saldo (ele não tem saldo a cuidar);
 *  - material fora do catálogo ou módulo Estoque desligado: só o registro.
 * De onde sai: com "Controlar estoque do veículo" ligado, do veículo; desligado, do estoque principal.
 * O que o escritório já informou desta peça antes de o uso chegar não sai de novo (`baixaDoUso`), e o uso gravado sem baixa
 * (de antes desta regra) continua sem ela: corrigir só lança o que passar do que já estava gravado.
 * Saldo negativo é permitido (o técnico não trava em campo): volta como aviso e o escritório vê no sino.
 *
 * Leva I.2 — materiais "Cobrado à parte" (regra da OS = A_PARTE): o uso vira item cobrado da OS, a conferir pelo
 * escritório (lib/os/material-campo-cobranca). Criado, corrigido e removido NA MESMA TRANSAÇÃO do uso.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { agendarPush, notificarEstoqueNegativo } from "@/lib/push/eventos";
import { movimentar } from "@/lib/estoque/servidor";
import { arred } from "@/lib/estoque/regras";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { medicaoValida } from "@/lib/os/status";
import { prepararCobrancaCampo, sincronizarItemCampo, type CobrancaCampo } from "@/lib/os/material-campo-cobranca-server";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import {
  baixaDoUso, deltaBaixaDireta, escolherSeparacao, identificado, MSG_EQUIP_FORA, MSG_SEM_MATERIAL, MSG_MATERIAL_REMOVIDO, MSG_PRODUTO_INVALIDO, MSG_SO_O_SEU, MSG_SOBRA_DEVOLVIDA,
  planoAjusteConsumo, separadoParaUso, textoQuantidade, type DadosMaterial, type MaterialDoEscritorio, type MaterialTela, type SeparacaoCandidata,
} from "@/lib/tecnico/materiais";
import { temModulo } from "@/lib/modulos/servidor";
import { controlaEstoqueDoVeiculo } from "@/lib/estoque/estoque-veiculo";
import { travarMateriais } from "@/lib/estoque/separacao-server";
// N10: a regra única de quem mexe no que lançou — no material, SEM o líder (só quem lançou: a regra conferida na auditoria)
import { materialJaFaturado } from "@/lib/faturamento-os";
import { podeMexerNoQueLancou } from "@/lib/tecnico/autoria";
import { rotuloDaOs } from "@/lib/os/rotulo";

type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };
const ok = <T>(dados: T, status = 200): Resultado<T> => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string): Resultado<never> => ({ ok: false, status, erro: mensagem });

/** Recusa no meio da transação (desfaz tudo) com o status para a resposta. */
class ErroMaterial extends Error { constructor(readonly status: number, msg: string) { super(msg); } }

type Linha = {
  id: string; empresaId: string; ordemServicoId: string; atividadeId: string; clientId: string; produtoId: string | null; osMaterialId: string | null;
  veiculoId: string | null; quantidade: Prisma.Decimal; baixado: Prisma.Decimal; descricao: string; unidade: string; equipamentoId: string | null;
  criadoPorId: string | null; removidoEm: Date | null; doCliente: boolean;
};
const SELECT_LINHA = {
  id: true, empresaId: true, ordemServicoId: true, atividadeId: true, clientId: true, produtoId: true, osMaterialId: true, veiculoId: true,
  quantidade: true, baixado: true, descricao: true, unidade: true, equipamentoId: true, criadoPorId: true, removidoEm: true, doCliente: true,
} as const;

/** A17: o que a linha tira do estoque — o material do cliente não tira nada */
const qtdNoEstoque = (doCliente: boolean, qtd: number) => (doCliente ? 0 : qtd);

interface Acerto { avisos: string[]; mexeuNaSeparacao: boolean }
const SEM_ACERTO: Acerto = { avisos: [], mexeuNaSeparacao: false };

/**
 * Leva o estoque da linha ao que ela vale agora (`novaQtd`; 0 = removida/estornada), lançando só a diferença.
 * Roda dentro da transação de quem chama.
 */
async function acertarEstoque(tx: Prisma.TransactionClient, l: Linha, novaQtd: number, usuarioId: string, osNumero: string, nasceu = false): Promise<Acerto> {
  const acerto: Acerto = { avisos: [], mexeuNaSeparacao: false };
  if (!l.produtoId) return acerto;
  const produto = await tx.produto.findFirst({ where: { id: l.produtoId, empresaId: l.empresaId }, select: { controlaEstoque: true } });
  if (!produto) return acerto;
  const base = { empresaId: l.empresaId, produtoId: l.produtoId, usuarioId, refId: l.ordemServicoId, localId: l.veiculoId ?? undefined };
  const obs = `Uso em campo — ${rotuloDaOs(osNumero)} · ${l.descricao}`;
  const lancar = async (operacao: "SAIDA" | "ESTORNO_SAIDA" | "RESERVA" | "ESTORNO_RESERVA", valor: number) => {
    if (!(Math.abs(valor) > 0)) return null;
    const r = await movimentar({ ...base, operacao, valor: Math.abs(valor), observacao: obs }, tx);
    if (!produto.controlaEstoque) return r;
    if (r.aviso) acerto.avisos.push(`${l.descricao}: ${r.aviso}`);
    // Ficou negativo: o escritório (quem vê o Estoque) recebe o push — um por produto por dia; relê o saldo depois
    if (r.saldo < 0) agendarPush(() => notificarEstoqueNegativo(l.empresaId, l.produtoId!, osNumero));
    return r;
  };

  if (l.osMaterialId) {
    await travarMateriais(tx, l.ordemServicoId);
    const m = await tx.osMaterial.findFirst({ where: { id: l.osMaterialId, ordemServicoId: l.ordemServicoId }, select: { id: true, estadoSeparacao: true, quantidadeSeparada: true, quantidadeConsumida: true } });
    if (m) {
      if (m.estadoSeparacao === "DEVOLVIDO") throw new ErroMaterial(409, MSG_SOBRA_DEVOLVIDA);
      // O consumo da separação = a soma das linhas do campo ligadas a ela (as outras + esta, como fica)
      // (o material do cliente não consome a separação)
      const outras = await tx.atividadeMaterial.aggregate({ where: { osMaterialId: m.id, removidoEm: null, doCliente: false, id: { not: l.id } }, _sum: { quantidade: true } });
      const antes = Number(m.quantidadeConsumida);
      const depois = arred(Number(outras._sum.quantidade ?? 0) + novaQtd);
      const plano = planoAjusteConsumo(Number(m.quantidadeSeparada), antes, depois);
      // Primeiro a reserva (estorno), depois a saída: o saldo nunca "pisca" negativo à toa
      if (plano.reserva > 0) await lancar("ESTORNO_RESERVA", plano.reserva);
      if (plano.saida !== 0) await lancar(plano.saida > 0 ? "SAIDA" : "ESTORNO_SAIDA", plano.saida);
      if (plano.reserva < 0) await lancar("RESERVA", plano.reserva);
      const consumido = depois > 0;
      await tx.osMaterial.update({
        where: { id: m.id },
        data: consumido
          ? { quantidadeConsumida: depois, estadoSeparacao: "CONSUMIDO", consumidoEm: new Date(), consumidoPorId: usuarioId }
          : { quantidadeConsumida: 0, estadoSeparacao: Number(m.quantidadeSeparada) > 0 ? "SEPARADO" : null, consumidoEm: null, consumidoPorId: null },
      });
      acerto.mexeuNaSeparacao = antes !== depois;
      return acerto;
    }
  }
  // Sem separação: SAIDA direta pela diferença
  const baixado = Number(l.baixado);
  const alvo = baixaDoUso({
    quantidade: novaQtd, semBaixa: nasceu || l.doCliente ? 0 : arred(Number(l.quantidade) - baixado),
    doEscritorio: novaQtd > 0 && baixado === 0 ? await informadoPeloEscritorio(tx, l) : 0,
  });
  const delta = deltaBaixaDireta(baixado, alvo);
  if (delta !== 0) {
    const r = await lancar(delta > 0 ? "SAIDA" : "ESTORNO_SAIDA", delta);
    // Módulo Estoque desligado: nada foi lançado, nada fica marcado como baixado
    if (r?.movimentacao) await tx.atividadeMaterial.update({ where: { id: l.id }, data: { baixado: alvo } });
  }
  return acerto;
}

/**
 * Sem o estoque do veículo, a peça tem um estoque só: o consumo que o escritório informou antes de o uso chegar (app sem
 * sinal) é o mesmo material. Devolve quanto dele ainda não foi casado com outro uso. Com o veículo ligado, são dois
 * estoques (o almoxarifado e o veículo) e o uso baixa inteiro.
 */
async function informadoPeloEscritorio(tx: Prisma.TransactionClient, l: Linha): Promise<number> {
  if (await controlaEstoqueDoVeiculo(l.empresaId)) return 0;
  await travarMateriais(tx, l.ordemServicoId);
  const daPeca = { ordemServicoId: l.ordemServicoId, produtoId: l.produtoId };
  const consumo = await tx.osMaterial.aggregate({ where: { ...daPeca, usosCampo: { none: { removidoEm: null } } }, _sum: { quantidadeConsumida: true } });
  const informado = Number(consumo._sum.quantidadeConsumida ?? 0);
  if (!(informado > 0)) return 0;
  const outros = await tx.atividadeMaterial.aggregate({ where: { ...daPeca, osMaterialId: null, removidoEm: null, doCliente: false, id: { not: l.id } }, _sum: { quantidade: true, baixado: true } });
  return Math.max(0, arred(informado - (Number(outros._sum.quantidade ?? 0) - Number(outros._sum.baixado ?? 0))));
}

/** A linha travada e relida: dois cliques (ou o reenvio do app) não lançam a mesma diferença duas vezes no estoque */
async function travarLinha(tx: Prisma.TransactionClient, id: string): Promise<Linha> {
  await tx.$queryRaw`SELECT id FROM atividade_materiais WHERE id = ${id} FOR NO KEY UPDATE`;
  return tx.atividadeMaterial.findUniqueOrThrow({ where: { id }, select: SELECT_LINHA });
}

/** De onde o material sai: o veículo da atividade; sem ele, o veículo padrão do técnico (ou do responsável). */
async function veiculoDoUso(ctx: ContextoExecucao): Promise<string | null> {
  const a = await prisma.atividadeOs.findUnique({ where: { id: ctx.atividade.id }, select: { veiculoId: true, tecnico: { select: { veiculoId: true } } } });
  if (a?.veiculoId) return a.veiculoId;
  if (ctx.escopo.tecnicoId) {
    const t = await prisma.tecnico.findFirst({ where: { id: ctx.escopo.tecnicoId, empresaId: ctx.empresaId }, select: { veiculoId: true } });
    if (t?.veiculoId) return t.veiculoId;
  }
  return a?.tecnico?.veiculoId ?? null;
}

const numeroDaOs = async (tx: Prisma.TransactionClient, osId: string) =>
  (await tx.ordemServico.findUnique({ where: { id: osId }, select: { numero: true, chamadoNumero: true } }).then((o) => o?.chamadoNumero ?? o?.numero)) ?? "";

function apresentar(l: Pick<Linha, "id" | "clientId" | "produtoId" | "descricao" | "unidade" | "quantidade" | "equipamentoId" | "criadoPorId" | "doCliente">, usuarioId: string, nome: string | null = null): MaterialTela {
  return {
    id: l.id, clientId: l.clientId, produtoId: l.produtoId, descricao: l.descricao, unidade: l.unidade, quantidade: Number(l.quantidade),
    equipamentoId: l.equipamentoId, meu: podeMexerNoQueLancou({ usuarioId }, l.criadoPorId), criadoPor: nome,
    ...(l.doCliente && { doCliente: true }),
  };
}

/** O item cobrado acompanha o uso (Leva I.2). `antes` = quanto o uso valia antes desta gravação (0 = nasceu agora). */
const acompanharCobranca = (tx: Prisma.TransactionClient, l: Linha, antes: number, quantidade: number, removido: boolean, cobranca: CobrancaCampo | null = null) =>
  sincronizarItemCampo(tx, { id: l.id, empresaId: l.empresaId, ordemServicoId: l.ordemServicoId, produtoId: l.produtoId, descricao: l.descricao, antes, quantidade, removido }, cobranca);

async function executar<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T | Resultado<never>> {
  try {
    return await prisma.$transaction(fn);
  } catch (e) {
    if (e instanceof ErroMaterial) return erro(e.status, e.message);
    if ((e as { code?: string })?.code === "P2002") return erro(409, "Gravação repetida: tente de novo.");
    throw e;
  }
}
const ehErro = (r: unknown): r is Resultado<never> => !!r && typeof r === "object" && "ok" in r && (r as { ok: boolean }).ok === false;

/* ───────── técnico (fila do app) ───────── */

/** Grava (ou corrige) o material usado. A mesma gravação reenviada não duplica nem baixa de novo. */
export async function gravarMaterial(ctx: ContextoExecucao, d: DadosMaterial): Promise<Resultado<{ material: MaterialTela; avisos: string[] }>> {
  const { empresaId, usuarioId } = ctx;
  const atividadeId = ctx.atividade.id;
  const osId = ctx.atividade.ordemServico.id;
  if (d.equipamentoId) {
    const v = await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId: d.equipamentoId }, select: { id: true } });
    if (!v) return erro(404, MSG_EQUIP_FORA);
  }
  let existe = await prisma.atividadeMaterial.findUnique({ where: { empresaId_clientId: { empresaId, clientId: d.clientId } }, select: SELECT_LINHA });
  if (existe) {
    if (existe.atividadeId !== atividadeId) return erro(409, "Identificador de material já usado em outra atividade.");
    if (existe.removidoEm) return erro(409, MSG_MATERIAL_REMOVIDO);
    if (!podeMexerNoQueLancou({ usuarioId }, existe.criadoPorId)) return erro(403, MSG_SO_O_SEU);
  }
  else if (!identificado(d)) return erro(400, MSG_SEM_MATERIAL);
  const veiculoId = existe ? existe.veiculoId : await veiculoDoUso(ctx);
  // A17: "Do cliente" — o material era do cliente: não baixa estoque nem é cobrado à parte (ausente = fica como está)
  const doCliente = d.doCliente ?? existe?.doCliente ?? false;
  // "Cobrado à parte": a regra da OS e o preço de venda, lidos antes (quem decide se o item nasce é a cobrança)
  // D-80: feito antes de a OS ser cancelada, o uso fica registrado sem baixar estoque nem cobrar; só o que diminui volta
  const cobranca = doCliente || ctx.osCancelada ? null : await prepararCobrancaCampo(empresaId, osId, d.produtoId ?? existe?.produtoId ?? null);
  // Com o estoque do veículo, o uso sai dele e o app avisa o saldo; sem, sai do estoque principal e o aviso é do escritório
  const controla = await controlaEstoqueDoVeiculo(empresaId);
  let mexeu = false;
  const r = await executar(async (tx) => {
    const osNumero = await numeroDaOs(tx, osId);
    const qtd = arred(d.quantidade);
    if (existe) {
      existe = await travarLinha(tx, existe.id);
      if (existe.removidoEm) throw new ErroMaterial(409, MSG_MATERIAL_REMOVIDO);
      const mesmo = Number(existe.quantidade) === qtd && (d.equipamentoId === undefined || (d.equipamentoId ?? null) === existe.equipamentoId) && doCliente === existe.doCliente;
      if (mesmo) return { material: apresentar(existe, usuarioId), avisos: [] as string[] };
      const soRegistra = ctx.osCancelada && qtd > Number(existe.quantidade);
      const acerto = soRegistra ? SEM_ACERTO : await acertarEstoque(tx, existe, qtdNoEstoque(doCliente, qtd), usuarioId, osNumero);
      mexeu = acerto.mexeuNaSeparacao;
      const nova = await tx.atividadeMaterial.update({
        where: { id: existe.id },
        data: { quantidade: qtd, doCliente, ...(d.equipamentoId !== undefined && { equipamentoId: d.equipamentoId ?? null }) },
        select: SELECT_LINHA,
      });
      if (!soRegistra) await acompanharCobranca(tx, nova, qtdNoEstoque(existe.doCliente, Number(existe.quantidade)), qtd, doCliente, cobranca);
      return { material: apresentar(nova, usuarioId), avisos: controla ? acerto.avisos : [] };
    }
    let produto: { id: string; nome: string; unidade: string; controlaEstoque: boolean } | null = null;
    if (d.produtoId) {
      produto = await tx.produto.findFirst({ where: { id: d.produtoId, empresaId, ativo: true }, select: { id: true, nome: true, unidade: true, controlaEstoque: true } });
      if (!produto) throw new ErroMaterial(400, MSG_PRODUTO_INVALIDO);
    }
    // Material desta OS que o uso consome (mesmo produto: separado, consumido pelo próprio campo ou ainda sem separação)
    let osMaterialId: string | null = null;
    if (produto && !doCliente && !ctx.osCancelada) {
      await travarMateriais(tx, osId);
      const separacoes = await tx.osMaterial.findMany({
        where: { ordemServicoId: osId, produtoId: produto.id },
        select: { id: true, produtoId: true, estadoSeparacao: true, quantidadeSeparada: true, quantidadeConsumida: true, ordem: true, _count: { select: { usosCampo: { where: { removidoEm: null } } } } },
      });
      osMaterialId = escolherSeparacao(separacoes.map((m) => ({
        id: m.id, produtoId: m.produtoId, estadoSeparacao: m.estadoSeparacao, quantidadeSeparada: Number(m.quantidadeSeparada),
        quantidadeConsumida: Number(m.quantidadeConsumida), ordem: m.ordem, doCampo: m._count.usosCampo > 0,
      })), produto.id);
      // Uso antigo da mesma peça, gravado sem baixa: o escritório ainda informa o consumo dela, e este uso baixa à parte
      const escolhida = separacoes.find((m) => m.id === osMaterialId);
      if (escolhida && escolhida.estadoSeparacao !== "CONSUMIDO") {
        const soltos = await tx.atividadeMaterial.aggregate({ where: { ordemServicoId: osId, produtoId: produto.id, osMaterialId: null, removidoEm: null, doCliente: false }, _sum: { quantidade: true, baixado: true } });
        if (arred(Number(soltos._sum.quantidade ?? 0) - Number(soltos._sum.baixado ?? 0)) > 0) osMaterialId = null;
      }
    }
    const criada = await tx.atividadeMaterial.create({
      data: {
        empresaId, ordemServicoId: osId, atividadeId, equipamentoId: d.equipamentoId ?? null, produtoId: produto?.id ?? null,
        descricao: produto?.nome ?? (d.descricao ?? "").trim(), unidade: produto?.unidade ?? ((d.unidade ?? "").trim() || "un"),
        quantidade: qtd, clientId: d.clientId, veiculoId: controla || doCliente || !produto ? veiculoId : null, osMaterialId, criadoPorId: usuarioId, doCliente, criadoEm: horaDaGravacao(ctx),
      },
      select: SELECT_LINHA,
    });
    const acerto = ctx.osCancelada ? SEM_ACERTO : await acertarEstoque(tx, { ...criada, quantidade: criada.quantidade }, qtdNoEstoque(doCliente, qtd), usuarioId, osNumero, true);
    mexeu = acerto.mexeuNaSeparacao;
    if (!ctx.osCancelada) await acompanharCobranca(tx, criada, 0, qtd, doCliente, cobranca);
    // A17: lançou material — o "Não usei material" da atividade deixa de valer
    await tx.atividadeOs.updateMany({ where: { id: atividadeId, empresaId, semMaterialEm: { not: null } }, data: { semMaterialEm: null, semMaterialPorId: null } });
    return { material: apresentar(criada, usuarioId), avisos: controla ? acerto.avisos : [] };
  });
  if (ehErro(r)) return r;
  // Consumo informado: o status automático da OS pode destravar (igual ao "Informar consumo" do Estoque)
  if (mexeu) await sincronizarStatusOs(osId, empresaId, usuarioId, ctx.momento).catch(() => null);
  return ok(r, existe ? 200 : 201);
}

/** O técnico tira a linha DELE (atividade aberta — o contexto já garante). O estoque volta pela diferença. */
export async function removerMaterial(ctx: ContextoExecucao, ref: { id?: string; clientId?: string }): Promise<Resultado<{ removido: boolean }>> {
  const { empresaId, usuarioId } = ctx;
  const l = await prisma.atividadeMaterial.findFirst({
    where: { empresaId, atividadeId: ctx.atividade.id, ...(ref.clientId ? { clientId: ref.clientId } : { id: ref.id }) },
    select: SELECT_LINHA,
  });
  if (!l) return erro(404, "Material não encontrado nesta atividade. Atualize a tela.");
  if (l.removidoEm) return ok({ removido: true }); // reenvio: já está fora
  if (!podeMexerNoQueLancou({ usuarioId }, l.criadoPorId)) return erro(403, MSG_SO_O_SEU);
  return retirar(l, usuarioId, null);
}

async function retirar(lida: Linha, usuarioId: string, historico: string | null): Promise<Resultado<{ removido: boolean }>> {
  let mexeu = false;
  const r = await executar(async (tx) => {
    const l = await travarLinha(tx, lida.id);
    if (l.removidoEm) return { removido: true };
    const osNumero = await numeroDaOs(tx, l.ordemServicoId);
    const acerto = await acertarEstoque(tx, l, 0, usuarioId, osNumero);
    mexeu = acerto.mexeuNaSeparacao;
    await tx.atividadeMaterial.update({ where: { id: l.id }, data: { removidoEm: new Date(), removidoPorId: usuarioId } });
    await acompanharCobranca(tx, l, qtdNoEstoque(l.doCliente, Number(l.quantidade)), 0, true);
    if (historico) await tx.osHistorico.create({ data: { ordemServicoId: l.ordemServicoId, usuarioId, acao: "Material usado em campo estornado", detalhes: historico.slice(0, 1000) } });
    return { removido: true };
  });
  if (ehErro(r)) return r;
  if (mexeu) await sincronizarStatusOs(lida.ordemServicoId, lida.empresaId, usuarioId).catch(() => null);
  return ok(r);
}

/** O que a atividade tem de materiais usados (para o retrato do app). Nunca leva valor. */
export async function materiaisDaAtividade(empresaId: string, atividadeId: string, usuarioId: string): Promise<MaterialTela[]> {
  const linhas = await prisma.atividadeMaterial.findMany({ where: { empresaId, atividadeId, removidoEm: null }, orderBy: { criadoEm: "asc" }, select: SELECT_LINHA });
  const nomes = await nomesDeUsuarios(empresaId, linhas.map((l) => l.criadoPorId));
  const usos = await unidadesDeUso(empresaId, linhas.map((l) => l.produtoId));
  return linhas.map((l) => ({ ...apresentar(l, usuarioId, l.criadoPorId ? nomes.get(l.criadoPorId) ?? null : null), ...(l.produtoId && usos.get(l.produtoId)) }));
}

/** A unidade de uso dos produtos que têm uma (tubo em kg, usado em metro) */
async function unidadesDeUso(empresaId: string, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  const ps = unicos.length ? await prisma.produto.findMany({ where: { empresaId, id: { in: unicos }, unidadeUso: { not: null } }, select: { id: true, unidadeUso: true, fatorUso: true } }) : [];
  return new Map(ps.map((p) => [p.id, { unidadeUso: p.unidadeUso, fatorUso: p.fatorUso == null ? null : Number(p.fatorUso) }]));
}

/**
 * O que o ESCRITÓRIO já lançou nesta OS: o separado à espera do uso e o usado. O consumo informado pelo próprio campo
 * fica de fora (já está nos materiais da atividade). Sem o módulo Estoque não há separação: nada.
 */
export async function materiaisDoEscritorio(empresaId: string, osId: string): Promise<MaterialDoEscritorio[]> {
  if (!(await temModulo(empresaId, "estoque"))) return [];
  const linhas = await prisma.osMaterial.findMany({
    where: {
      ordemServicoId: osId, ordemServico: { empresaId }, usosCampo: { none: { removidoEm: null } },
      OR: [{ estadoSeparacao: "SEPARADO", quantidadeSeparada: { gt: 0 } }, { quantidadeConsumida: { gt: 0 } }],
    },
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { produtoId: true, descricao: true, unidade: true, estadoSeparacao: true, quantidadeSeparada: true, quantidadeConsumida: true },
  });
  const usos = await unidadesDeUso(empresaId, linhas.map((l) => l.produtoId));
  return linhas.map((l) => {
    const usado = arred(Number(l.quantidadeConsumida));
    return {
      produtoId: l.produtoId, descricao: l.descricao, unidade: l.unidade, usado,
      separado: l.estadoSeparacao === "SEPARADO" && !(usado > 0) ? arred(Number(l.quantidadeSeparada)) : 0,
      ...(l.produtoId && usos.get(l.produtoId)),
    };
  });
}

/**
 * D5 — o separado para esta OS que o próximo uso de cada produto ainda consome (a mesma escolha do lançamento): o app
 * soma ao saldo do catálogo para avisar "vai ficar negativo" no mesmo ponto em que o escritório recebe o push.
 * Estoque desligado: nada (não há saldo para avisar).
 */
export async function separadoDaOsParaUso(empresaId: string, osId: string): Promise<Record<string, number>> {
  // A17: sem controle de estoque do veículo, o app não avisa saldo (o uso não consome a separação)
  if (!(await temModulo(empresaId, "estoque")) || !(await controlaEstoqueDoVeiculo(empresaId))) return {};
  const sep = await prisma.osMaterial.findMany({
    where: { ordemServicoId: osId, produtoId: { not: null }, quantidadeSeparada: { gt: 0 }, ordemServico: { empresaId } },
    select: { id: true, produtoId: true, estadoSeparacao: true, quantidadeSeparada: true, quantidadeConsumida: true, ordem: true, _count: { select: { usosCampo: { where: { removidoEm: null } } } } },
  });
  const lista: SeparacaoCandidata[] = sep.map((m) => ({
    id: m.id, produtoId: m.produtoId, estadoSeparacao: m.estadoSeparacao, quantidadeSeparada: Number(m.quantidadeSeparada),
    quantidadeConsumida: Number(m.quantidadeConsumida), ordem: m.ordem, doCampo: m._count.usosCampo > 0,
  }));
  const r: Record<string, number> = {};
  for (const pid of new Set(lista.map((m) => m.produtoId!))) {
    const q = separadoParaUso(lista, pid);
    if (q > 0) r[pid] = q;
  }
  return r;
}

async function nomesDeUsuarios(empresaId: string, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const us = await prisma.usuario.findMany({ where: { id: { in: unicos }, empresaId }, select: { id: true, nome: true } });
  return new Map(us.map((u) => [u.id, u.nome]));
}

/* ───────── escritório (OS) ───────── */

export interface LinhaEscritorio {
  id: string; atividadeId: string; atividade: string; equipamento: string | null; produtoId: string | null; descricao: string; unidade: string;
  quantidade: number; veiculo: string | null; daSeparacao: boolean; doCliente: boolean; criadoPor: string | null; criadoEm: string;
  corrigidoPor: string | null; corrigidoEm: string | null; removidoPor: string | null; removidoEm: string | null;
}

/** As linhas da OS (inclusive as estornadas, para o registro), para o card do escritório. */
export async function materiaisCampoDaOs(empresaId: string, osId: string): Promise<LinhaEscritorio[] | null> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) return null;
  const linhas = await prisma.atividadeMaterial.findMany({
    where: { empresaId, ordemServicoId: osId }, orderBy: { criadoEm: "asc" },
    select: {
      ...SELECT_LINHA, criadoEm: true, corrigidoEm: true, corrigidoPorId: true, removidoPorId: true,
      atividade: { select: { titulo: true } }, equipamento: { select: { nome: true, marca: true, modelo: true } },
    },
  });
  const veiculos = await prisma.veiculo.findMany({ where: { empresaId, id: { in: [...new Set(linhas.map((l) => l.veiculoId).filter((x): x is string => !!x))] } }, select: { id: true, placa: true, modelo: true } });
  const placa = new Map(veiculos.map((v) => [v.id, `${v.placa} · ${v.modelo}`]));
  const nomes = await nomesDeUsuarios(empresaId, linhas.flatMap((l) => [l.criadoPorId, l.corrigidoPorId, l.removidoPorId]));
  const nome = (u: string | null) => (u ? nomes.get(u) ?? null : null);
  return linhas.map((l) => ({
    id: l.id, atividadeId: l.atividadeId, atividade: l.atividade.titulo,
    equipamento: l.equipamento ? nomeOuFabricante(l.equipamento) : null,
    produtoId: l.produtoId, descricao: l.descricao, unidade: l.unidade, quantidade: Number(l.quantidade),
    veiculo: l.veiculoId ? placa.get(l.veiculoId) ?? null : null, daSeparacao: !!l.osMaterialId, doCliente: l.doCliente,
    criadoPor: nome(l.criadoPorId), criadoEm: l.criadoEm.toISOString(),
    corrigidoPor: nome(l.corrigidoPorId), corrigidoEm: l.corrigidoEm?.toISOString() ?? null,
    removidoPor: nome(l.removidoPorId), removidoEm: l.removidoEm?.toISOString() ?? null,
  }));
}

/** OS (ou só este material, na OS de contrato) já numa medição/fatura válida: o uso em campo não muda mais. */
async function travadaPeloFaturamento(osId: string, linhaId: string) {
  const os = await prisma.ordemServico.findUnique({ where: { id: osId }, select: { status: true, medicaoItens: { select: { medicao: { select: { status: true } } } } } });
  if (!os) return "OS não encontrada. Atualize a página.";
  if (os.medicaoItens.some((mi) => medicaoValida(mi.medicao))) return "OS já faturada: o material usado não pode mais ser alterado.";
  const fatura = await materialJaFaturado(osId, { materialCampoId: linhaId });
  if (fatura) return `Este material já está na fatura ${numeroFatura(fatura.numero)}: não pode mais ser alterado.`;
  return null;
}

async function linhaDaOs(empresaId: string, osId: string, linhaId: string) {
  return prisma.atividadeMaterial.findFirst({ where: { id: linhaId, empresaId, ordemServicoId: osId }, select: SELECT_LINHA });
}

/** Escritório corrige a quantidade de uma linha do campo (registra quem e quando, e no histórico da OS). */
export async function corrigirMaterialEscritorio(empresaId: string, osId: string, linhaId: string, usuarioId: string, quantidade: number): Promise<Resultado<{ avisos: string[] }>> {
  const lida = await linhaDaOs(empresaId, osId, linhaId);
  if (!lida) return erro(404, "Material não encontrado nesta OS.");
  if (lida.removidoEm) return erro(409, MSG_MATERIAL_REMOVIDO);
  const trava = await travadaPeloFaturamento(osId, linhaId);
  if (trava) return erro(409, trava);
  const qtd = arred(quantidade);
  if (qtd === Number(lida.quantidade)) return ok({ avisos: [] });
  const cobranca = lida.doCliente ? null : await prepararCobrancaCampo(empresaId, osId, lida.produtoId);
  let mexeu = false;
  const r = await executar(async (tx) => {
    const l = await travarLinha(tx, lida.id);
    if (l.removidoEm) throw new ErroMaterial(409, MSG_MATERIAL_REMOVIDO);
    if (qtd === Number(l.quantidade)) return { avisos: [] };
    const acerto = await acertarEstoque(tx, l, qtdNoEstoque(l.doCliente, qtd), usuarioId, await numeroDaOs(tx, osId));
    mexeu = acerto.mexeuNaSeparacao;
    await tx.atividadeMaterial.update({ where: { id: l.id }, data: { quantidade: qtd, corrigidoEm: new Date(), corrigidoPorId: usuarioId } });
    await acompanharCobranca(tx, l, qtdNoEstoque(l.doCliente, Number(l.quantidade)), qtd, l.doCliente, cobranca);
    await tx.osHistorico.create({ data: {
      ordemServicoId: osId, usuarioId, acao: "Material usado em campo corrigido",
      detalhes: `${l.descricao}: ${textoQuantidade(Number(l.quantidade), l.unidade)} → ${textoQuantidade(qtd, l.unidade)}`.slice(0, 1000),
    } });
    return { avisos: acerto.avisos };
  });
  if (ehErro(r)) return r;
  if (mexeu) await sincronizarStatusOs(osId, empresaId, usuarioId).catch(() => null);
  return ok(r);
}

/** Escritório estorna uma linha do campo: sai da OS (fica no registro) e o estoque volta. */
export async function estornarMaterialEscritorio(empresaId: string, osId: string, linhaId: string, usuarioId: string): Promise<Resultado<{ removido: boolean }>> {
  const l = await linhaDaOs(empresaId, osId, linhaId);
  if (!l) return erro(404, "Material não encontrado nesta OS.");
  if (l.removidoEm) return ok({ removido: true });
  const trava = await travadaPeloFaturamento(osId, linhaId);
  if (trava) return erro(409, trava);
  return retirar(l, usuarioId, `${l.descricao}: ${textoQuantidade(Number(l.quantidade), l.unidade)}`);
}
