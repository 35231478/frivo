import { Prisma } from "@prisma/client";
import { JANELA_ESTOQUE_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { deLocalBR } from "@/lib/fuso";
import { formatarDataHora } from "@/lib/utils";
import { arred, formatarQtd } from "@/lib/estoque/regras";
import { ErroEstoque, ErroEstoqueRepetido, movimentar } from "@/lib/estoque/servidor";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { ORIGEM_MANUAL, outrasPontas } from "@/lib/estoque/transferencia-par";
import { localPadrao, type LocalDaEmpresa } from "@/lib/estoque/locais";
import { locaisDaEmpresa, nomesDosLocais, saldoNoLocal } from "@/lib/estoque/locais-server";
import {
  instanteManual, LABEL_TIPO_MANUAL, lerIdDaTela, PREFIXO_CUSTO, tipoDoLancamento,
  type EdicaoManual, type MovimentacaoManual,
} from "@/lib/estoque/movimentacao-manual";

/**
 * A movimentação manual no banco (regras em lib/estoque/movimentacao-manual). Tudo numa transação só: ou todos os produtos,
 * ou nenhum. Empresa e pessoa sempre da sessão; o produto e o local são conferidos na empresa.
 */
type Tx = Prisma.TransactionClient;
export interface AtorManual { id: string; empresaId: string }

/** Uma movimentação do razão feita à mão: a entrada manual (antes gravada como Compra), a saída avulsa e os ajustes */
export const MANUAL_NO_RAZAO = { refId: null, origem: { in: ["ENTRADA_MANUAL", "AJUSTE", "COMPRA"] } } satisfies Prisma.MovimentacaoEstoqueWhereInput;

/** Trava a linha do produto (os lançamentos do mesmo produto entram em fila) e confere que ele é da empresa */
export async function travarProduto(tx: Tx, empresaId: string, produtoId: string) {
  return tx.produto.update({
    where: { id: produtoId, empresaId }, data: { saldo: { increment: 0 } },
    select: { id: true, nome: true, unidade: true, saldo: true, ativo: true, controlaEstoque: true },
  }).catch((e: { code?: string }) => { throw e?.code === "P2025" ? new ErroEstoque("Produto não encontrado. Escolha de novo.") : e; });
}

/** O saldo já foi conferido depois da data (contagem ou ajuste de saldo): mexer antes dela desfaria o que foi conferido */
async function recusarAntesDaConferencia(tx: Tx, empresaId: string, p: { id: string; nome: string }, data: Date, exceto?: string) {
  const [ajuste, contado] = await Promise.all([
    tx.movimentacaoEstoque.findFirst({
      where: {
        empresaId, produtoId: p.id, data: { gt: data }, ...(exceto && { id: { not: exceto } }),
        OR: [{ origem: "INVENTARIO" }, { tipo: "AJUSTE", origem: "AJUSTE", quantidade: { not: 0 } }],
      },
      orderBy: { data: "desc" }, select: { data: true },
    }),
    tx.contagemEstoqueItem.findFirst({
      where: { empresaId, produtoId: p.id, situacao: "APROVADO", contadoEm: { gt: data } }, orderBy: { contadoEm: "desc" }, select: { contadoEm: true },
    }),
  ]);
  const em = [ajuste?.data, contado?.contadoEm].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  if (em) throw new ErroEstoque(`${p.nome}: o saldo foi conferido em ${formatarDataHora(em)}. A movimentação precisa ser depois disso.`);
}

export function acharLocal(locais: readonly LocalDaEmpresa[], id: string | null | undefined): LocalDaEmpresa {
  const l = id ? locais.find((x) => x.id === id) : localPadrao(locais);
  if (!l) throw new ErroEstoque("Local não encontrado. Escolha de novo.");
  return l;
}
/** O local como o razão grava: o principal é vazio */
export const localGravado = (l: LocalDaEmpresa) => (l.principal ? null : l.id);

/** Quem tem a quantidade no local? Veículo sem contagem tem saldo desconhecido: passa */
async function exigirSaldo(tx: Tx, empresaId: string, p: { id: string; nome: string; unidade: string }, l: LocalDaEmpresa, quantidade: number) {
  const ha = await saldoNoLocal(empresaId, p.id, l.id, tx);
  if (ha != null && quantidade > ha + 1e-9) throw new ErroEstoque(`${p.nome}: ${l.nome} tem ${formatarQtd(ha)} ${p.unidade} e a saída é de ${formatarQtd(quantidade)} ${p.unidade}.`);
}

async function transferir(tx: Tx, ator: AtorManual, o: { produtoId: string; de: LocalDaEmpresa; para: LocalDaEmpresa; quantidade: number; data: Date; observacao: string | null }) {
  const comum = { empresaId: ator.empresaId, produtoId: o.produtoId, observacao: o.observacao, criadoPorId: ator.id };
  if (o.de.tipo === "LOCAL" && o.para.tipo === "LOCAL") {
    await tx.estoqueTransferenciaLocal.create({ data: { ...comum, deLocalId: o.de.id, paraLocalId: o.para.id, quantidade: o.quantidade, data: o.data } });
    return;
  }
  const noVeiculo = { ...comum, origem: ORIGEM_MANUAL, criadoEm: o.data };
  // De um veículo para outro: sai de um e entra no outro (as duas pontas são uma transferência só: lib/estoque/transferencia-par)
  if (o.de.tipo === "VEICULO") await tx.estoqueTransferencia.create({ data: { ...noVeiculo, veiculoId: o.de.id, quantidade: -o.quantidade, localId: o.para.tipo === "LOCAL" ? localGravado(o.para) : null } });
  if (o.para.tipo === "VEICULO") await tx.estoqueTransferencia.create({ data: { ...noVeiculo, veiculoId: o.para.id, quantidade: o.quantidade, localId: o.de.tipo === "LOCAL" ? localGravado(o.de) : null } });
}

/** A mesma transferência chegando quase junto (clique duplo, duas abas): recusa com quem lançou e a hora */
async function recusarTransferenciaRepetida(tx: Tx, empresaId: string, p: { id: string; unidade: string }, o: { de: LocalDaEmpresa; para: LocalDaEmpresa; quantidade: number; data: Date | null }) {
  const desde = { gte: new Date(Date.now() - JANELA_ESTOQUE_MS) };
  const busca = { orderBy: { criadoEm: "desc" }, select: { criadoEm: true, criadoPorId: true } } as const;
  const veiculo = o.para.tipo === "VEICULO" ? o.para : o.de.tipo === "VEICULO" ? o.de : null;
  const outro = veiculo === o.para ? o.de : o.para;
  const igual = !veiculo
    ? await tx.estoqueTransferenciaLocal.findFirst({ where: { empresaId, produtoId: p.id, deLocalId: o.de.id, paraLocalId: o.para.id, quantidade: o.quantidade, criadoEm: desde }, ...busca })
    // No veículo, o dia da transferência é o próprio registro: com data passada, compara a mesma data e hora
    : await tx.estoqueTransferencia.findFirst({
      where: {
        empresaId, produtoId: p.id, veiculoId: veiculo.id, origem: ORIGEM_MANUAL, quantidade: veiculo === o.para ? o.quantidade : -o.quantidade,
        localId: outro.tipo === "LOCAL" ? localGravado(outro) : null, criadoEm: o.data ?? desde,
      },
      ...busca,
    });
  if (!igual) return;
  const quem = igual.criadoPorId ? await tx.usuario.findUnique({ where: { id: igual.criadoPorId }, select: { nome: true } }) : null;
  throw new ErroEstoqueRepetido(msgRepetida(`Transferência de ${formatarQtd(o.quantidade)} ${p.unidade}`, quem?.nome, igual.criadoEm));
}

/** Lança a movimentação com todos os produtos dela. `conferirRepetida`: a que chega quase junto de outra igual é recusada. Devolve os avisos (saldo que ficou negativo) */
export async function lancarManual(ator: AtorManual, d: MovimentacaoManual, agora = new Date(), conferirRepetida = false): Promise<{ produtos: number; avisos: string[] }> {
  const quando = instanteManual(d.data, d.hora, agora);
  if (quando.erro) throw new ErroEstoque(quando.erro);
  if (d.tipo === "AJUSTE" && quando.data) throw new ErroEstoque("O ajuste de saldo vale para agora. Deixe a data de hoje.");
  const [locais, bloqueia] = await Promise.all([locaisDaEmpresa(ator.empresaId), bloqueiaSaidaSemEstoque(ator.empresaId)]);
  const local = acharLocal(locais, d.localId);
  const para = d.tipo === "TRANSFERENCIA" ? acharLocal(locais, d.paraLocalId) : null;
  const observacao = d.observacao?.trim() || null;
  const avisos: string[] = [];

  await prisma.$transaction(async (tx) => {
    // Sempre na mesma ordem: duas movimentações com os mesmos produtos não se travam uma na outra
    for (const i of [...d.itens].sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1))) {
      const p = await travarProduto(tx, ator.empresaId, i.produtoId);
      if (!p.controlaEstoque) throw new ErroEstoque(`${p.nome} não controla estoque.`);
      if (quando.data) await recusarAntesDaConferencia(tx, ator.empresaId, p, quando.data);
      const comum = { empresaId: ator.empresaId, produtoId: p.id, usuarioId: ator.id, localId: localGravado(local), data: quando.data };
      try {
        if (d.tipo === "TRANSFERENCIA") {
          if (conferirRepetida) await recusarTransferenciaRepetida(tx, ator.empresaId, p, { de: local, para: para!, quantidade: arred(i.quantidade!), data: quando.data ?? null });
          await exigirSaldo(tx, ator.empresaId, p, local, i.quantidade!);
          await transferir(tx, ator, { produtoId: p.id, de: local, para: para!, quantidade: arred(i.quantidade!), data: quando.data ?? agora, observacao });
          continue;
        }
        if (d.tipo === "CUSTO_MEDIO") {
          await movimentar({ ...comum, localId: null, operacao: "CUSTO_MEDIO", valor: 0, custoUnitario: i.custo!, observacao: `${PREFIXO_CUSTO}${observacao}` }, tx);
          continue;
        }
        if (d.tipo === "AJUSTE") {
          const ha = await saldoNoLocal(ator.empresaId, p.id, local.id, tx);
          if (ha == null) throw new ErroEstoque(`${local.nome} ainda não tem contagem deste produto. Contar o veículo em Inventários.`);
          const delta = arred(i.quantidade! - ha);
          if (delta === 0) throw new ErroEstoque("o saldo já é esse. Tire o produto da lista.");
          const r = await movimentar({ ...comum, operacao: "DIFERENCA_CONTAGEM", origem: "AJUSTE", valor: delta, observacao }, tx);
          if (r.aviso) avisos.push(`${p.nome}: ${r.aviso}`);
          continue;
        }
        if (d.tipo === "SAIDA" && bloqueia) await exigirSaldo(tx, ator.empresaId, p, local, i.quantidade!);
        const r = await movimentar({
          ...comum, operacao: d.tipo, valor: i.quantidade!, origem: d.tipo === "ENTRADA" ? "ENTRADA_MANUAL" : "AJUSTE",
          custoUnitario: d.tipo === "ENTRADA" ? i.custo ?? null : null, observacao, conferirRepetida, bloquearNegativo: d.tipo === "SAIDA" && bloqueia,
        }, tx);
        if (r.aviso) avisos.push(`${p.nome}: ${r.aviso}`);
      } catch (e) {
        // A recusa diz de qual produto é
        if (e instanceof ErroEstoque && !e.message.startsWith(p.nome)) throw new (e instanceof ErroEstoqueRepetido ? ErroEstoqueRepetido : ErroEstoque)(`${p.nome}: ${e.message}`);
        throw e;
      }
    }
  }, { timeout: 30_000, maxWait: 10_000 });
  return { produtos: d.itens.length, avisos };
}

/* ───────── Editar e excluir ───────── */
const SELECT_MOV = { id: true, produtoId: true, tipo: true, origem: true, quantidade: true, custoUnitario: true, observacao: true, data: true, localId: true, criadoEm: true } as const;

/** Refaz o "saldo depois" dos lançamentos do produto a partir de uma data (a linha do produto já está travada) */
async function refazerSaldos(tx: Tx, empresaId: string, produtoId: string, desde: Date) {
  await tx.$executeRaw`
    UPDATE "movimentacoes_estoque" m SET "saldo_apos" = s.saldo
    FROM (
      SELECT "id", SUM("quantidade") OVER (ORDER BY "data", "criado_em", "id" ROWS UNBOUNDED PRECEDING) AS saldo
      FROM "movimentacoes_estoque" WHERE "empresa_id" = ${empresaId} AND "produto_id" = ${produtoId}
    ) s
    WHERE m."id" = s."id" AND m."empresa_id" = ${empresaId} AND m."produto_id" = ${produtoId} AND m."data" >= ${desde} AND m."saldo_apos" <> s.saldo`;
}

export class NaoEncontrada extends Error {}

/** A movimentação como a tela vê (para Detalhes e Editar); null = não é da empresa ou não é manual */
export async function movimentacaoManual(empresaId: string, idTela: string, db: Tx | typeof prisma = prisma) {
  const ref = lerIdDaTela(idTela);
  if (!ref) return null;
  const produto = { select: { nome: true, unidade: true, codigo: true } } as const;
  if (ref.fonte === "mov") {
    const m = await db.movimentacaoEstoque.findFirst({ where: { id: ref.id, empresaId, ...MANUAL_NO_RAZAO }, select: { ...SELECT_MOV, saldoApos: true, produto, usuario: { select: { nome: true } } } });
    if (!m) return null;
    const quantidade = Number(m.quantidade);
    return { fonte: "mov" as const, id: m.id, tipo: tipoDoLancamento({ tipo: m.tipo, quantidade }), produtoId: m.produtoId, produto: m.produto, quantidade, custo: m.custoUnitario == null ? null : Number(m.custoUnitario), observacao: m.observacao, data: m.data, localId: m.localId, paraLocalId: null as string | null, criadoEm: m.criadoEm, porId: null as string | null, por: m.usuario?.nome ?? null };
  }
  if (ref.fonte === "loc") {
    const t = await db.estoqueTransferenciaLocal.findFirst({ where: { id: ref.id, empresaId }, include: { produto, de: { select: { principal: true } }, para: { select: { principal: true } } } });
    if (!t) return null;
    return { fonte: "loc" as const, id: t.id, tipo: "TRANSFERENCIA" as const, produtoId: t.produtoId, produto: t.produto, quantidade: Number(t.quantidade), custo: null, observacao: t.observacao, data: t.data, localId: t.de.principal ? null : t.deLocalId, paraLocalId: t.para.principal ? null : t.paraLocalId, criadoEm: t.criadoEm, porId: t.criadoPorId, por: null };
  }
  const t = await db.estoqueTransferencia.findFirst({ where: { id: ref.id, empresaId, origem: ORIGEM_MANUAL }, include: { produto } });
  if (!t) return null;
  const q = Number(t.quantidade), par = (await outrasPontas(empresaId, [t], db)).get(t.id);
  return { fonte: "vei" as const, id: t.id, tipo: "TRANSFERENCIA" as const, produtoId: t.produtoId, produto: t.produto, quantidade: Math.abs(q), custo: null, observacao: t.observacao, data: t.criadoEm, localId: q > 0 ? par?.veiculoId ?? t.localId : t.veiculoId, paraLocalId: q > 0 ? t.veiculoId : par?.veiculoId ?? t.localId, parId: par?.id ?? null, criadoEm: t.criadoEm, porId: t.criadoPorId, por: null };
}

type Achada = NonNullable<Awaited<ReturnType<typeof movimentacaoManual>>>;
const descrever = (m: { quantidade: number; custo: number | null; data: Date }, unidade: string) =>
  [`${formatarQtd(Math.abs(m.quantidade))} ${unidade}`, m.custo != null ? `custo R$ ${m.custo.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : "", formatarDataHora(m.data)].filter(Boolean).join(", ");

/** Desfaz o efeito e apaga a linha */
async function apagar(tx: Tx, empresaId: string, m: Achada) {
  if (m.fonte === "loc") { await tx.estoqueTransferenciaLocal.delete({ where: { id: m.id } }); return; }
  // De um veículo para outro, as duas pontas saem juntas: uma só deixaria o material no local principal
  if (m.fonte === "vei") { await tx.estoqueTransferencia.deleteMany({ where: { empresaId, id: { in: [m.id, ...(m.parId ? [m.parId] : [])] } } }); return; }
  await tx.movimentacaoEstoque.delete({ where: { id: m.id } });
  await tx.produto.update({ where: { id: m.produtoId, empresaId }, data: { saldo: { increment: -m.quantidade } } });
  await refazerSaldos(tx, empresaId, m.produtoId, m.data);
}

async function abrirParaMexer(tx: Tx, empresaId: string, idTela: string) {
  const antes = await movimentacaoManual(empresaId, idTela, tx);
  if (!antes) throw new NaoEncontrada();
  const p = await travarProduto(tx, empresaId, antes.produtoId);
  // De novo, com o produto travado: outra pessoa pode ter mudado ou excluído enquanto a fila andava
  const m = await movimentacaoManual(empresaId, idTela, tx);
  if (!m) throw new NaoEncontrada();
  await recusarAntesDaConferencia(tx, empresaId, p, m.data, m.fonte === "mov" ? m.id : undefined);
  return { m, p };
}

/** Quem recebeu numa entrada ou transferência já pode ter gastado: o local não fica devendo o que não tem */
async function conferirDestinoDepois(tx: Tx, empresaId: string, p: { id: string; nome: string; unidade: string }, locais: readonly LocalDaEmpresa[], ids: readonly (string | null)[]) {
  for (const id of new Set(ids)) {
    const l = id ? locais.find((x) => x.id === id) : locais.find((x) => x.principal);
    if (!l) continue;
    const ha = await saldoNoLocal(empresaId, p.id, l.id, tx);
    if (ha != null && ha < -1e-9) throw new ErroEstoque(`${p.nome}: ${l.nome} ficaria com saldo negativo (${formatarQtd(ha)} ${p.unidade}).`);
  }
}

export async function excluirManual(ator: AtorManual, idTela: string): Promise<void> {
  const [locais, bloqueia] = await Promise.all([locaisDaEmpresa(ator.empresaId, prisma, { inativos: true }), bloqueiaSaidaSemEstoque(ator.empresaId)]);
  await prisma.$transaction(async (tx) => {
    const { m, p } = await abrirParaMexer(tx, ator.empresaId, idTela);
    await apagar(tx, ator.empresaId, m);
    // Tirar uma entrada ou uma transferência pode deixar o local devendo
    if (m.tipo === "TRANSFERENCIA") await conferirDestinoDepois(tx, ator.empresaId, p, locais, [m.paraLocalId]);
    else if (bloqueia && m.quantidade > 0) await conferirDestinoDepois(tx, ator.empresaId, p, locais, [m.localId]);
    await registrarTrilha({ empresaId: ator.empresaId, usuarioId: ator.id, grupo: "ESTOQUE", acao: `Excluiu a movimentação de estoque (${LABEL_TIPO_MANUAL[m.tipo].toLowerCase()})`, nome: p.nome, mudancas: [descrever(m, p.unidade)] }, tx);
  }, { timeout: 20_000, maxWait: 10_000 });
}

export async function editarManual(ator: AtorManual, idTela: string, d: EdicaoManual, agora = new Date()): Promise<void> {
  const [locais, bloqueia] = await Promise.all([locaisDaEmpresa(ator.empresaId, prisma, { inativos: true }), bloqueiaSaidaSemEstoque(ator.empresaId)]);
  await prisma.$transaction(async (tx) => {
    const { m, p } = await abrirParaMexer(tx, ator.empresaId, idTela);
    if (m.tipo !== d.tipo) throw new ErroEstoque("O tipo da movimentação não muda. Exclua e lance outra.");
    if (m.tipo === "AJUSTE") throw new ErroEstoque("O ajuste de saldo não pode ser editado. Exclua e lance outro.");
    const quando = instanteManual(d.data, d.hora, agora);
    // A data que já estava gravada pode ter mais de 90 dias: sem mudar, ela fica
    const mesma = !d.data || (Math.floor(m.data.getTime() / 60_000) === Math.floor((deLocalBR(`${d.data}T${d.hora || "12:00"}`) ?? m.data).getTime() / 60_000));
    if (!mesma && quando.erro) throw new ErroEstoque(quando.erro);
    const data = mesma ? m.data : quando.data ?? agora;
    if (data < m.data) await recusarAntesDaConferencia(tx, ator.empresaId, p, data, m.fonte === "mov" ? m.id : undefined);
    // Sem o campo na tela (empresa com um local só), o local gravado continua
    const atual = (id: string | null) => locais.find((l) => (id ? l.id === id : l.principal));
    const de = d.localId ? acharLocal(locais, d.localId) : atual(m.localId) ?? acharLocal(locais, null);
    const inativoNovo = (l: LocalDaEmpresa, antes: string | null) => !l.ativo && l.id !== antes;
    if (inativoNovo(de, m.localId)) throw new ErroEstoque("Este local está inativo.");
    const observacao = d.observacao?.trim() || null;

    if (m.tipo === "TRANSFERENCIA") {
      const para = acharLocal(locais, d.paraLocalId);
      if (inativoNovo(para, m.paraLocalId)) throw new ErroEstoque("Este local está inativo.");
      await apagar(tx, ator.empresaId, m);
      await exigirSaldo(tx, ator.empresaId, p, de, d.quantidade!);
      await transferir(tx, ator, { produtoId: p.id, de, para, quantidade: arred(d.quantidade!), data, observacao });
      await conferirDestinoDepois(tx, ator.empresaId, p, locais, [m.paraLocalId]);
    } else {
      const quantidade = m.tipo === "CUSTO_MEDIO" ? 0 : arred(d.quantidade!) * (m.tipo === "SAIDA" ? -1 : 1);
      await tx.movimentacaoEstoque.update({
        where: { id: m.id },
        data: {
          quantidade, data, localId: m.tipo === "CUSTO_MEDIO" ? m.localId : localGravado(de),
          ...(m.tipo !== "SAIDA" && d.custo !== undefined && { custoUnitario: d.custo }),
          observacao: m.tipo === "CUSTO_MEDIO" ? `${PREFIXO_CUSTO}${observacao}` : observacao,
        },
      });
      await tx.produto.update({ where: { id: p.id, empresaId: ator.empresaId }, data: { saldo: { increment: arred(quantidade - m.quantidade) } } });
      await refazerSaldos(tx, ator.empresaId, p.id, data < m.data ? data : m.data);
      if (bloqueia && m.tipo !== "CUSTO_MEDIO") await conferirDestinoDepois(tx, ator.empresaId, p, locais, [m.localId, localGravado(de)]);
    }
    const nomes = await nomesDosLocais(ator.empresaId, tx);
    const depois = { quantidade: d.quantidade ?? m.quantidade, custo: d.custo === undefined ? m.custo : d.custo, data };
    await registrarTrilha({
      empresaId: ator.empresaId, usuarioId: ator.id, grupo: "ESTOQUE", acao: `Editou a movimentação de estoque (${LABEL_TIPO_MANUAL[m.tipo].toLowerCase()})`, nome: p.nome,
      mudancas: [`De: ${descrever(m, p.unidade)}, ${nomes.de(m.localId)}`, `Para: ${descrever(depois, p.unidade)}, ${de.nome}`],
    }, tx);
  }, { timeout: 20_000, maxWait: 10_000 });
}
