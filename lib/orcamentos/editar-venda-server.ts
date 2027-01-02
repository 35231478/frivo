/**
 * Editar a venda já aprovada — servidor. Sem nota e sem recebimento, a venda muda e a cobrança é refeita: a fatura de
 * antes é cancelada pelos mesmos passos do Cancelar fatura e sai outra com o que a venda diz agora. Os itens só são
 * regravados quando mudam; a OS que ainda não começou recebe os novos, e a comissão acompanha o valor.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroMudouAgora } from "@/lib/ao-mesmo-tempo/edicao";
import { faturamentoDaOrigem } from "@/lib/faturamento-os";
import { cobrancasQueTravamMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { ErroMesFechado, comMesAberto, exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { apagarItensOrcamento, gravarItensOrcamento } from "@/lib/orcamentos/materiais-server";
import { comissoesDaVendaEditada, travarComissaoDaVenda } from "@/lib/comissoes/servidor";
import { copiarItensParaOs } from "@/lib/orcamentos/gerar-os-server";
import { itensParaOs } from "@/lib/orcamentos/gerar-os";
import { previstoDoOrcamento } from "@/lib/os/previsto-executado";
import { equipamentosDasLinhas } from "@/lib/orcamentos/equipamentos-do-item";
import { registrarEvento, registrarMudancaDeTotal } from "@/lib/orcamentos/ciclo-server";
import { registrarCampos, retratoDoOrcamento } from "@/lib/orcamentos/historico-campos-server";
import { faturarOrcamento } from "@/lib/faturamento/faturar-server";
import { temModulo } from "@/lib/modulos/servidor";
import { classificacaoDaConta } from "@/lib/orcamentos/venda-server";
import { lerPlano } from "@/lib/orcamentos/venda";
import { formatarMoeda } from "@/lib/utils";
import { motivoNaoEditarVenda, motivoNaoMudar, retratoDosItens, type FatosDaVenda } from "@/lib/orcamentos/editar-venda";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** Nota a caminho ou autorizada (NFS-e e NF-e) */
const NOTA_VIVA = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"];
/** A OS que ainda não começou: os itens dela podem ser refeitos */
const OS_POR_COMECAR = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"];

const ITENS = {
  servicos: { orderBy: { ordem: "asc" }, include: { materiais: { orderBy: { ordem: "asc" } } } },
  produtos: { orderBy: { ordem: "asc" } },
} satisfies Prisma.OrcamentoInclude;

/** Por que os itens da OS não podem ser refeitos (null = podem): começou, material separado ou usado, linha mexida nela */
async function travaDosItensDaOs(db: Db, os: { id: string; numero: string; status: string }, orc: Prisma.OrcamentoGetPayload<{ include: typeof ITENS }>): Promise<string | null> {
  if (!OS_POR_COMECAR.includes(os.status)) return `A OS ${os.numero} já começou: os itens não mudam. Data, categoria e pagamento continuam editáveis.`;
  const [materiais, itens] = await Promise.all([
    db.osMaterial.count({ where: { ordemServicoId: os.id, OR: [{ quantidadeSeparada: { gt: 0 } }, { quantidadeConsumida: { gt: 0 } }, { usosCampo: { some: {} } }] } }),
    db.osItemOrcamento.findMany({ where: { ordemServicoId: os.id }, orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorTotal: true, executado: true, materialCampoId: true } }),
  ]);
  if (materiais) return `A OS ${os.numero} já tem material separado: os itens não mudam.`;
  const retrato = (ls: { descricao: string; quantidade: unknown; valorTotal: unknown }[]) => JSON.stringify(ls.map((l) => [l.descricao, Number(l.quantidade), Number(l.valorTotal)]));
  // A OS gerada antes de a observação ir junto tem só o nome
  const semObservacao = <T extends { observacao: string | null }>(ls: T[]) => ls.map((l) => ({ ...l, observacao: null }));
  const daVenda = [itensParaOs(orc.servicos, orc.produtos), itensParaOs(semObservacao(orc.servicos), semObservacao(orc.produtos))].map(retrato);
  if (itens.some((i) => i.executado || i.materialCampoId) || !daVenda.includes(retrato(itens))) return `Os itens da OS ${os.numero} foram alterados nela: mude os itens pela OS.`;
  return null;
}

async function lerFatos(db: Db, empresaId: string, id: string) {
  const orc = await db.orcamento.findFirst({ where: { id, empresaId }, include: ITENS });
  if (!orc) return null;
  const fat = await faturamentoDaOrigem(db, { orcamentoId: id }, Number(orc.totalGeral));
  const ids = fat.faturas.map((f) => f.id);
  const [nfse, nfe, cobrancas, deOutros, os] = await Promise.all([
    ids.length ? db.notaFiscal.findMany({ where: { medicaoId: { in: ids } }, select: { numero: true, status: true } }) : [],
    db.notaFiscalProduto.findMany({ where: { empresaId, status: { in: NOTA_VIVA as never[] }, OR: [{ orcamentoId: id }, { contaReceber: { medicaoId: { in: ids } } }] }, select: { numero: true } }),
    Promise.all(ids.map((m) => cobrancasQueTravamMedicao(m, db))),
    ids.length ? db.medicaoItem.count({ where: { medicaoId: { in: ids }, orcamentoId: { not: id }, NOT: { orcamentoId: null } } }) : 0,
    db.ordemServico.findFirst({ where: { empresaId, orcamentoOrigemId: id, status: { not: "CANCELADA" } }, select: { id: true, numero: true, status: true } }),
  ]);
  // O número digitado na fatura, sem nota do Frivo por trás, é de uma nota emitida fora: também conta
  const daPrefeitura = new Set([...nfse, ...nfe].map((x) => String(x.numero ?? "")));
  const notas = [
    ...[...nfse.filter((x) => NOTA_VIVA.includes(x.status)), ...nfe].map((x) => (x.numero == null ? "sem número" : String(x.numero))),
    ...fat.faturas.flatMap((f) => (f.nfNumero && !daPrefeitura.has(f.nfNumero) ? [f.nfNumero] : [])),
  ];
  const fatos: FatosDaVenda = {
    status: orc.status, tipo: orc.tipo, notas, cobrancas: cobrancas.flat().map((c) => c.numero),
    faturaTravada: fat.outra ? `Já está na fatura ${numeroFatura(fat.outra.numero)}: a venda não muda mais.`
      : fat.faturas.some((f) => f.status === "PAGO") ? "Fatura paga: estorne o recebimento antes de editar."
      : fat.faturas.length > 1 || fat.faturas.some((f) => f.parcial) ? "Faturada em partes: cancele as faturas antes de editar."
      : deOutros ? "A fatura desta venda tem itens de outra origem: cancele a fatura antes de editar." : null,
    assinadaNoLink: !!orc.aprovadoIp || !!orc.assinaturaUrl,
    os: os ? { numero: os.numero, travaItens: await travaDosItensDaOs(db, os, orc) } : null,
  };
  return { orc, fatos, faturas: fat.faturas, os };
}

/** A tela pergunta antes de abrir: por que esta venda aprovada não se edita (null = pode) */
export async function conferirEdicaoDaVenda(empresaId: string, id: string): Promise<{ motivo: string | null; travaItens: string | null }> {
  const l = await lerFatos(prisma, empresaId, id);
  if (!l) return { motivo: "Venda não encontrada. Atualize a página.", travaItens: null };
  return { motivo: motivoNaoEditarVenda(l.fatos), travaItens: motivoNaoMudar(l.fatos, { itens: true, valor: true, cliente: false }) };
}

class RecusaVenda extends Error {}
/** `mudou`: outra pessoa editou a venda depois que a tela abriu */
export type ResultadoEdicao = { ok: false; status: number; erro: string; mudou?: true } | { ok: true; aviso: string | null; fatura: { id: string; numero: string } | null };

/** O que a cobrança leva da venda: mudou, a cobrança é refeita */
const chaveDaCobranca = (o: Prisma.OrcamentoGetPayload<object>) => JSON.stringify([
  Number(o.totalGeral), o.clienteId, o.nome, classificacaoDaConta(o), lerPlano(o.parcelasPlano), o.formaPagamento, o.parcelas,
]);

export async function editarVendaAprovada(p: {
  empresaId: string; usuarioId: string; id: string;
  /** A versão que a tela abriu */
  versao: string | null;
  dados: Prisma.OrcamentoUncheckedUpdateInput;
  valores: Parameters<typeof gravarItensOrcamento>[2];
  clienteId: string; unidadeId: string | null;
  /** Registros a mais na mesma transação (preço de tabela alterado) */
  registrar?: (tx: Tx) => Promise<unknown>;
}): Promise<ResultadoEdicao> {
  const { empresaId, usuarioId, id } = p;
  const quem = { empresaId, usuarioId };
  let refaturar = false;
  try {
    refaturar = await prisma.$transaction(async (tx) => {
      // A mesma ordem de travas da troca de vendedor: a comissão da empresa, depois o orçamento
      const comissaoPaga = await travarComissaoDaVenda(tx, empresaId, id);
      await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${id} FOR UPDATE`;
      // Com a venda trancada, as faturas também: a baixa, o boleto ou a nota que chega no mesmo instante espera
      const vivas = (await faturamentoDaOrigem(tx, { orcamentoId: id }, 0)).faturas;
      for (const f of vivas) await travarMedicaoComCobrancas(tx, f.id);
      const lido = await lerFatos(tx, empresaId, id);
      if (!lido) throw new RecusaVenda("Venda não encontrada. Atualize a página.");
      const { orc: antes, fatos, faturas, os } = lido;
      const naoEdita = motivoNaoEditarVenda(fatos);
      if (naoEdita) throw new RecusaVenda(naoEdita);
      if (p.versao && p.versao !== antes.atualizadoEm.toISOString()) throw new ErroMudouAgora();

      const novos = { servicos: p.valores.servicos, produtos: [...p.valores.produtos, ...p.valores.pecas] } as unknown as Parameters<typeof retratoDosItens>[0];
      const mudou = {
        itens: retratoDosItens(antes) !== retratoDosItens(novos),
        valor: Math.abs(Number(antes.totalGeral) - Number(p.dados.totalGeral)) >= 0.005,
        cliente: antes.clienteId !== p.clienteId || antes.unidadeId !== p.unidadeId,
      };
      const recusa = motivoNaoMudar(fatos, mudou) ?? (mudou.itens || mudou.valor ? comissaoPaga : null);
      if (recusa) throw new RecusaVenda(recusa);

      const retrato = await retratoDoOrcamento(tx, id);
      if (mudou.itens) await apagarItensOrcamento(tx, id);
      const depois = await tx.orcamento.update({ where: { id }, data: { ...p.dados, clienteId: p.clienteId, unidadeId: p.unidadeId } });
      if (mudou.itens) {
        await gravarItensOrcamento(tx, id, p.valores);
        if (os) await refazerItensDaOs(tx, os.id, id, usuarioId, empresaId, depois.codigo);
      }
      await p.registrar?.(tx);
      await registrarMudancaDeTotal({ empresaId, orcamentoId: id, usuarioId, antes, depois }, tx);
      await registrarCampos(tx, { empresaId, orcamentoId: id, usuarioId, antes: retrato });
      if (mudou.itens || mudou.valor) await comissoesDaVendaEditada(tx, empresaId, id);

      const refazer = chaveDaCobranca(antes) !== chaveDaCobranca(depois) || mudou.itens;
      const virouVenda = !antes.dataVenda && !!depois.dataVenda;
      // A cobrança nova nasce na data da venda: num mês fechado ela não sairia, e a venda ficaria sem cobrança
      if ((refazer && faturas.length) || virouVenda) await exigirMesAberto(tx, empresaId, [depois.dataVenda]);
      if (refazer) {
        for (const f of faturas) {
          await tx.medicao.update({ where: { id: f.id }, data: { status: "CANCELADA" } });
          await desfazerContasDaMedicao({ id: f.id, numero: f.numero, empresaId }, usuarioId, tx);
          await acertarVendaDaFatura(tx, quem, f.id);
        }
        await comMesAberto(tx, empresaId, { receber: { orcamentoId: id } }, () => limparClassificacaoAnterior(tx, id, antes));
      }
      await registrarEvento({
        empresaId, orcamentoId: id, usuarioId, tipo: virouVenda ? "VENDA_CRIADA" : "VENDA_EDITADA",
        detalhe: refazer && faturas.length ? `Cobrança refeita: a fatura ${faturas.map((f) => numeroFatura(f.numero)).join(", ")} foi cancelada` : virouVenda ? `Venda de ${formatarMoeda(Number(depois.totalGeral))}` : "Sem mudança na cobrança",
      }, tx);
      return refazer && faturas.length > 0 || virouVenda;
    }, { timeout: 30_000 });
  } catch (e) {
    if (e instanceof ErroMudouAgora) return { ok: false, status: 409, erro: "A venda mudou enquanto era editada. Atualize a tela.", mudou: true };
    if (e instanceof RecusaVenda || e instanceof ErroMesFechado) return { ok: false, status: 409, erro: e.message };
    throw e;
  }
  if (!refaturar || !(await temModulo(empresaId, "financeiro"))) return { ok: true, aviso: null, fatura: null };
  // A cobrança nova, pelo mesmo caminho da aprovação (fora da transação: a venda já está salva se ela não sair)
  try {
    const orc = await prisma.orcamento.findUniqueOrThrow({ where: { id }, select: { parcelas: true } });
    const r = await faturarOrcamento({ empresaId, usuarioId, orcamentoId: id, parcelamento: orc.parcelas && orc.parcelas > 1 ? { quantidade: orc.parcelas } : null, usarPlano: true });
    if (r.tipo === "criada" || r.tipo === "existente") return { ok: true, aviso: (r.tipo === "criada" && r.avisoParcelas) || null, fatura: r.fatura };
    return { ok: true, fatura: null, aviso: `Cobrança não gerada: ${r.tipo === "nao-encontrado" ? "venda não encontrada." : r.erro}` };
  } catch (e) {
    console.error("[venda editada] cobrança", id, e);
    return { ok: true, fatura: null, aviso: "Cobrança não gerada. Use Faturar na aba Cobrança." };
  }
}

/** O equipamento marcado agora numa linha entra na primeira atividade, se é do local e ainda não está na OS. Nenhum sai */
async function levarEquipamentosParaOs(tx: Tx, empresaId: string, osId: string, ids: string[]) {
  if (!ids.length) return;
  const os = await tx.ordemServico.findFirstOrThrow({ where: { id: osId, empresaId }, select: { clienteId: true, unidadeId: true, atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" }, select: { id: true } } } });
  if (!os.atividades.length) return;
  const novos = await tx.equipamento.findMany({
    where: { empresaId, ativo: true, id: { in: ids }, unidade: { clienteId: os.clienteId }, ...(os.unidadeId && { unidadeId: os.unidadeId }), atividades: { none: { atividadeId: { in: os.atividades.map((a) => a.id) } } } },
    select: { id: true },
  });
  if (novos.length) await tx.atividadeEquipamento.createMany({ data: novos.map((e) => ({ atividadeId: os.atividades[0].id, equipamentoId: e.id })), skipDuplicates: true });
}

/** A OS que ainda não começou fica com os itens novos da venda */
async function refazerItensDaOs(tx: Tx, osId: string, orcamentoId: string, usuarioId: string, empresaId: string, codigo: string) {
  const orc = await tx.orcamento.findUniqueOrThrow({ where: { id: orcamentoId }, include: ITENS });
  const cfg = await tx.configuracao.findUnique({ where: { empresaId }, select: { osPrevistoDoOrcamento: true } });
  await tx.osItemOrcamento.deleteMany({ where: { ordemServicoId: osId } });
  const itens = itensParaOs(orc.servicos, orc.produtos);
  await copiarItensParaOs(tx, empresaId, osId, itens);
  await levarEquipamentosParaOs(tx, empresaId, osId, equipamentosDasLinhas(itens));
  if (cfg?.osPrevistoDoOrcamento ?? true) await tx.ordemServico.update({ where: { id: osId }, data: { quantidadePrevista: previstoDoOrcamento(orc) } });
  await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: "Itens atualizados", detalhes: `Itens refeitos: a venda ${codigo} foi editada.` } });
}

/** A previsão que volta depois do cancelamento não fica com o centro, a conta, a forma e a observação de antes */
async function limparClassificacaoAnterior(tx: Tx, orcamentoId: string, antes: Parameters<typeof classificacaoDaConta>[0]) {
  const c = classificacaoDaConta(antes);
  for (const campo of ["centroCustoId", "contaBancariaId", "formaPagamento", "observacao"] as const) {
    if (c[campo]) await tx.contaReceber.updateMany({ where: { orcamentoId, medicaoId: null, status: "PREVISTO", [campo]: c[campo] }, data: { [campo]: null } });
  }
}
