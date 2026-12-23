/**
 * PJ4.2 (item 17) — material de campo nas OS de contrato: o banco. As regras puras estão em ./materiais-campo.
 *  - `modoDaOs`: a opção do contrato da OS (null = OS sem contrato, ou contrato que não escolheu);
 *  - `materiaisConferidosDoContrato`: o material CONFERIDO das OS do contrato, ainda não cobrado em fatura viva, usado
 *    até o fim da competência — o que a fatura do mês leva ("Junto na fatura do mês");
 *  - `materiaisConferidosDaOs` e `faturarMateriaisDaOs`: a fatura só dos materiais ("Cobrança à parte");
 *  - `aConferirDoContrato` e `contarMateriaisAConferir`: o que ainda espera o escritório (a prévia e o sino).
 *
 * Nunca cobra duas vezes: a linha da fatura guarda o item (`medicao_itens.os_item_id`) e só o que não está numa fatura
 * viva entra; dentro da transação, os itens são trancados e conferidos de novo. Só o material conferido a partir de
 * quando o contrato passou a ter a opção (`materiais_campo_desde`) segue a opção: o de antes fica como sempre foi.
 */
import { comEscopo } from "@/lib/escopo/proprios";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { proximoNumero } from "@/lib/numeracao-server";
import { vencimentoAvulso } from "@/lib/faturamento/fatura";
import { partesBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/aceite";
import { cobrarMedicaoNaTransacao, ErroCobrancaMedicao } from "@/lib/financeiro-server";
import { MSG_OS_GARANTIA_NAO_COBRA } from "@/lib/garantia/regras";
import { travaFaturarOs } from "@/lib/pedido-cliente/server";
import {
  cobraAParte, ehModoMateriaisCampo, linhaDoMaterial, MSG_FATURAR_MATERIAIS_SEM_MODO, MSG_MATERIAIS_A_CONFERIR,
  MSG_NADA_A_FATURAR_MATERIAIS, totalDosMateriais, type MaterialConferido, type ModoMateriaisCampo,
} from "@/lib/contratos/materiais-campo";

type Db = Prisma.TransactionClient | typeof prisma;

/** A medição viva (cancelada não prende o material: ele volta) */
const VIVA = { status: { not: "CANCELADA" as const } };

/** O contrato da OS e a opção dele (null = sem contrato ou sem opção) */
export async function contratoDaOs(osId: string, db: Db = prisma): Promise<{ id: string; modo: ModoMateriaisCampo | null; desde: Date | null } | null> {
  const os = await db.ordemServico.findUnique({ where: { id: osId }, select: { contrato: { select: { id: true, materiaisCampo: true, materiaisCampoDesde: true } } } });
  if (!os?.contrato) return null;
  const modo = ehModoMateriaisCampo(os.contrato.materiaisCampo) ? os.contrato.materiaisCampo : null;
  return { id: os.contrato.id, modo, desde: os.contrato.materiaisCampoDesde };
}

export async function modoDaOs(osId: string, db: Db = prisma): Promise<ModoMateriaisCampo | null> {
  return (await contratoDaOs(osId, db))?.modo ?? null;
}

/** O material de campo conferido, ainda não cobrado, a partir de quando o contrato escolheu a opção */
function whereConferido(desde: Date | null): Prisma.OsItemOrcamentoWhereInput {
  return {
    materialCampoId: { not: null }, conferirCampo: false,
    ...(desde ? { conferidoCampoEm: { gte: desde } } : {}),
    faturadoEm: { none: { medicao: VIVA } },
  };
}

const SELECT_ITEM = {
  id: true, descricao: true, produtoId: true, quantidade: true, valorUnitario: true, valorTotal: true,
  ordemServico: { select: { id: true, numero: true } },
} as const;

type ItemLido = { id: string; descricao: string; produtoId: string | null; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; ordemServico: { id: string; numero: string } };

const paraMaterial = (i: ItemLido): MaterialConferido => ({
  itemId: i.id, osId: i.ordemServico.id, osNumero: i.ordemServico.numero, descricao: i.descricao, produtoId: i.produtoId,
  quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), valorTotal: Number(i.valorTotal),
});

/**
 * O material que a fatura do mês do contrato leva ("Junto na fatura do mês"): conferido, ainda não cobrado, das OS
 * do contrato que não foram canceladas, usado em campo até o fim da competência. O que sobrou de meses anteriores
 * (conferido depois da medição daquele mês) entra também: nunca se perde.
 */
export async function materiaisConferidosDoContrato(db: Db, contrato: { id: string; materiaisCampo?: unknown; materiaisCampoDesde?: Date | null }, fimMes: Date): Promise<MaterialConferido[]> {
  if (contrato.materiaisCampo !== "JUNTO_FATURA") return [];
  const itens = await db.osItemOrcamento.findMany({
    where: {
      ...whereConferido(contrato.materiaisCampoDesde ?? null),
      // Lote 8: o material da OS de garantia não é cobrado
      ordemServico: { contratoId: contrato.id, status: { not: "CANCELADA" }, emGarantia: false },
      materialCampo: { criadoEm: { lte: fimMes } },
    },
    orderBy: [{ ordemServico: { numero: "asc" } }, { ordem: "asc" }, { id: "asc" }],
    select: SELECT_ITEM,
  });
  return itens.map(paraMaterial);
}

/** O que ainda espera a conferência nas OS do contrato, usado até o fim da competência (fica fora da fatura) */
export async function aConferirDoContrato(db: Db, contratoId: string, fimMes: Date): Promise<number> {
  return db.osItemOrcamento.count({
    where: { conferirCampo: true, materialCampoId: { not: null }, ordemServico: { contratoId, status: { not: "CANCELADA" }, emGarantia: false }, materialCampo: { criadoEm: { lte: fimMes } } },
  });
}

/** O material conferido e ainda não cobrado da OS ("Cobrança à parte") */
export async function materiaisConferidosDaOs(db: Db, osId: string, desde: Date | null): Promise<MaterialConferido[]> {
  const itens = await db.osItemOrcamento.findMany({
    where: { ordemServicoId: osId, ...whereConferido(desde) },
    orderBy: [{ ordem: "asc" }, { id: "asc" }], select: SELECT_ITEM,
  });
  return itens.map(paraMaterial);
}

/**
 * Dentro da transação da fatura: tranca os itens (ordem fixa) e diz se algum já entrou numa fatura viva enquanto a
 * lista era montada. true = algum já foi cobrado (quem chama desiste: fica para a próxima rodada).
 */
export async function travarMateriais(tx: Prisma.TransactionClient, itemIds: string[]): Promise<boolean> {
  const ids = [...new Set(itemIds)].sort();
  if (!ids.length) return false;
  await tx.$queryRaw`SELECT id FROM os_itens_orcamento WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  const ja = await tx.medicaoItem.count({ where: { osItemId: { in: ids }, medicao: VIVA } });
  return ja > 0;
}

export type ResultadoFaturarMateriais =
  | { tipo: "criada"; fatura: { id: string; numero: string }; total: number; itens: number }
  | { tipo: "nao-encontrado" }
  | { tipo: "bloqueado"; erro: string }
  | { tipo: "vazio"; erro: string };

/**
 * "Cobrança à parte": a fatura só dos materiais de campo conferidos da OS de contrato (avulsa, como o "Faturar" da
 * OS: liberada para a nota, conta a receber pelo valor). Nada fatura sozinho: é o escritório que pede, depois de
 * conferir. Sem vendedor (material de campo não é venda).
 */
export async function faturarMateriaisDaOs(p: { empresaId: string; usuarioId: string; osId: string }): Promise<ResultadoFaturarMateriais> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: p.osId, empresaId: p.empresaId },
    select: { id: true, numero: true, status: true, emGarantia: true, clienteId: true, cliente: { select: { diaFaturamento: true } }, pedidoCliente: { select: { numero: true } } },
  });
  if (!os) return { tipo: "nao-encontrado" };
  const ct = await contratoDaOs(os.id);
  if (!ct || !cobraAParte(ct.modo)) return { tipo: "bloqueado", erro: MSG_FATURAR_MATERIAIS_SEM_MODO };
  if (os.status === "CANCELADA") return { tipo: "bloqueado", erro: "OS cancelada: nada a faturar." };
  // Lote 8: a OS de garantia não gera cobrança, nem do material (a fatura do mês já a pulava)
  if (os.emGarantia) return { tipo: "bloqueado", erro: MSG_OS_GARANTIA_NAO_COBRA };
  const aConferir = await prisma.osItemOrcamento.count({ where: { ordemServicoId: os.id, conferirCampo: true } });
  if (aConferir > 0) return { tipo: "bloqueado", erro: MSG_MATERIAIS_A_CONFERIR };
  // O cliente exige o pedido dele e a OS ainda não tem: não fatura (a mesma trava do "Faturar" da OS)
  const semPedido = await travaFaturarOs(p.empresaId, os.id);
  if (semPedido) return { tipo: "bloqueado", erro: semPedido };
  const materiais = await materiaisConferidosDaOs(prisma, os.id, ct.desde);
  const total = totalDosMateriais(materiais);
  if (!materiais.length || total <= 0) return { tipo: "vazio", erro: MSG_NADA_A_FATURAR_MATERIAIS };

  const agora = partesBR();
  const r = await prisma.$transaction(async (tx) => {
    if (await travarMateriais(tx, materiais.map((m) => m.itemId))) return null;
    const numero = await proximoNumero(tx, p.empresaId, "medicao");
    const criada = await tx.medicao.create({
      data: {
        // Sem `contratoId` (como o avulso do "Faturar" da OS): com o contrato + mês, a conta desta fatura ADOTARIA a
        // previsão da mensalidade (gerarContaReceberDaMedicao) e a medição do mês passaria a "já cobrado"
        empresaId: p.empresaId, clienteId: os.clienteId, numero, tipo: "ADICIONAL", avulsa: true,
        mes: agora.mes + 1, ano: agora.ano, descricao: `${rotuloDaOs(os.numero)} — Materiais de campo`.slice(0, 300),
        status: "PC_RECEBIDO", dataAprovacao: new Date(), pcNumero: os.pedidoCliente?.numero ?? null, pcRecebidoEm: os.pedidoCliente?.numero ? new Date() : null,
        dataVencimento: vencimentoAvulso(os.cliente.diaFaturamento, { ano: agora.ano, mes0: agora.mes, dia: agora.dia }),
        valorTotal: total, valorLiquido: total, tokenPublico: crypto.randomUUID(),
        itens: { create: materiais.map((m, ordem) => ({ ...linhaDoMaterial(m), ordem })) },
      },
      select: { id: true, numero: true },
    });
    await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: p.usuarioId, acao: "Materiais de campo faturados", detalhes: `Fatura ${criada.numero}: ${materiais.length} ${materiais.length === 1 ? "material" : "materiais"}` } });
    await cobrarMedicaoNaTransacao(tx, criada.id);
    return criada;
  }, { timeout: 20_000 }).catch((e) => { if (e instanceof ErroCobrancaMedicao) return { recusa: e.message }; throw e; });
  if (!r) return { tipo: "bloqueado", erro: "Um destes materiais acabou de entrar em outra fatura. Atualize a OS." };
  if ("recusa" in r) return { tipo: "bloqueado", erro: r.recusa };
  return { tipo: "criada", fatura: r, total, itens: materiais.length };
}

/** O sino e o Painel de Pendências: quantos materiais de campo esperam a conferência na empresa (e a OS, se for uma) */
export async function contarMateriaisAConferir(empresaId: string, escopo: Prisma.OrdemServicoWhereInput = {}): Promise<{ materiaisConferir: number; materialConferirOsId: string | null }> {
  const where = { conferirCampo: true, materialCampoId: { not: null }, ordemServico: comEscopo({ empresaId, status: { not: "CANCELADA" as const } }, escopo) };
  const [quantidade, oss] = await Promise.all([
    prisma.osItemOrcamento.count({ where }),
    prisma.osItemOrcamento.findMany({ where, distinct: ["ordemServicoId"], select: { ordemServicoId: true }, take: 2 }),
  ]);
  return { materiaisConferir: quantidade, materialConferirOsId: oss.length === 1 ? oss[0].ordemServicoId : null };
}

/** A prévia da medição: os materiais de campo que ela cobra, por OS (das linhas ligadas aos itens) */
export async function materiaisDaMedicao(medicaoId: string): Promise<MaterialConferido[]> {
  const linhas = await prisma.medicaoItem.findMany({
    where: { medicaoId, osItemId: { not: null } }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { quantidade: true, valorUnitario: true, valorTotal: true, osItem: { select: SELECT_ITEM } },
  });
  return linhas.filter((l) => l.osItem).map((l) => ({
    ...paraMaterial(l.osItem as ItemLido),
    // o que a fatura cobra (o item pode ter mudado depois): o valor da linha
    quantidade: Number(l.quantidade), valorUnitario: Number(l.valorUnitario), valorTotal: Number(l.valorTotal),
  }));
}
