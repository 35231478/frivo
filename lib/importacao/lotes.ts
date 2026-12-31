/**
 * Lotes de importação (Implantação, leva 5) — servidor: listar, prévia do desfazer e desfazer.
 *
 * O "em uso" vem do PRÓPRIO schema (Prisma DMMF): toda relação que aponta para o registro (OS, orçamento, contrato,
 * movimentação, QR, foto, documento…) conta. Nada é apagado se tiver vínculo fora do que o próprio desfazer apaga —
 * e várias dessas relações apagam em cascata, por isso a conta é feita antes e de novo na hora de apagar.
 */
import { Prisma } from "@prisma/client";
import { ENTIDADE_ETIQUETAS } from "@/lib/importacao/etiquetas-equipamentos-regras";
import { desfazerLoteEtiquetas, previaDesfazerEtiquetas } from "@/lib/importacao/etiquetas-equipamentos-server";
import { prisma } from "@/lib/prisma";
import type { Acao } from "@/lib/permissoes";
import {
  CADASTROS_DO_LOTE, CUSTOS_INICIAIS, LOTE_LANCAMENTOS, motivoVinculo, OBS_CUSTO_DESFEITO, ordemDeApagar, podeDesfazerCadastro, pontoFixo, semPermissao, TOLERANCIA_ALTERADO_MS,
} from "@/lib/importacao/lotes-regras";
import { ENTIDADE_FOTOS } from "@/lib/importacao/fotos-equipamentos-regras";
import { desfazerLoteFotos, previaDesfazerFotos } from "@/lib/importacao/fotos-equipamentos-server";
import { motivosDaReceitaImportada, NOTA_DESFAZER_RECEITAS } from "@/lib/importacao/receitas";
import { NOTA_DESFAZER_LANCAMENTOS } from "@/lib/importacao/lancamentos";
import { excluirReceitaImportada, recebimentoDaImportacao } from "@/lib/importacao/receitas-server";
import { motivosDaDespesaImportada, NOTA_DESFAZER_DESPESAS } from "@/lib/importacao/despesas";
import { excluirDespesaImportada, pagamentoDaImportacao } from "@/lib/importacao/despesas-server";
import { PREFIXO_SALDO_INICIAL } from "@/lib/estoque/regras";
import { contasConciliadas } from "@/lib/financeiro/conciliacao-guarda";

type Db = Prisma.TransactionClient | typeof prisma;
type Delegate = {
  findMany: (a: unknown) => Promise<Record<string, unknown>[]>;
  deleteMany: (a: unknown) => Promise<{ count: number }>;
};
const delegate = (db: Db, entidade: string) => (db as unknown as Record<string, Delegate>)[CADASTROS_DO_LOTE[entidade].delegate];

/* ───────── Relações de uso, lidas do schema ───────── */
type Relacao = { campo: string; tipo: string; lista: boolean };
const cacheRelacoes = new Map<string, { relacoes: Relacao[]; temAtualizadoEm: boolean }>();
/** As relações que APONTAM para o model (o lado sem a chave estrangeira) e se ele tem `atualizadoEm` */
export function relacoesDeUso(model: string) {
  let r = cacheRelacoes.get(model);
  if (!r) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
    if (!m) throw new Error(`Model ${model} não existe no schema`);
    r = {
      relacoes: m.fields.filter((f) => f.kind === "object" && !f.relationFromFields?.length).map((f) => ({ campo: f.name, tipo: f.type, lista: f.isList })),
      temAtualizadoEm: m.fields.some((f) => f.name === "atualizadoEm"),
    };
    cacheRelacoes.set(model, r);
  }
  return r;
}
const ENTIDADE_DO_MODEL: Record<string, string> = Object.fromEntries(Object.entries(CADASTROS_DO_LOTE).map(([k, v]) => [v.model, k]));

/**
 * As contas em atraso que ninguém mexeu depois da importação. Marcar a conta como vencida (abrir a lista ou o Painel já
 * marca) muda o `atualizadoEm` sem ser alteração de ninguém: na conta vencida, o que diz se ela foi alterada é a linha
 * do tempo, onde toda edição fica registrada. A cobrança que a régua mandou não é alteração da conta.
 */
async function soVenceram(db: Db, entidade: string, linhas: Record<string, unknown>[], empresaId: string, depoisDe: Date): Promise<Set<string>> {
  const ids = linhas.filter((l) => l.status === "ATRASADO" || l.status === "VENCIDO").map((l) => String(l.id));
  if (!ids.length) return new Set();
  const onde = { empresaId, criadoEm: { gt: depoisDe }, tipo: { not: "COBRANCA_ENVIADA" } };
  const mexidas = entidade === "receitas"
    ? (await db.contaReceberEvento.findMany({ where: { ...onde, contaReceberId: { in: ids } }, select: { contaReceberId: true } })).map((e) => e.contaReceberId)
    : (await db.contaPagarEvento.findMany({ where: { ...onde, contaPagarId: { in: ids } }, select: { contaPagarId: true } })).map((e) => e.contaPagarId);
  const m = new Set(mexidas);
  return new Set(ids.filter((id) => !m.has(id)));
}

/**
 * Motivos para NÃO apagar cada registro: vínculos fora de `apagando` (as chaves "entidade:id" que o desfazer vai
 * apagar junto) e alteração depois da importação.
 */
async function motivosDeUso(db: Db, entidade: string, ids: string[], empresaId: string, apagando: Set<string>, loteEm: Date | null) {
  const { relacoes: todas, temAtualizadoEm } = relacoesDeUso(CADASTROS_DO_LOTE[entidade].model);
  const ignorar = CADASTROS_DO_LOTE[entidade].ignorar ?? [];
  const relacoes = todas.filter((r) => !ignorar.includes(r.campo));
  const excluidos = (tipo: string) => {
    const ent = ENTIDADE_DO_MODEL[tipo];
    return ent ? [...apagando].filter((k) => k.startsWith(`${ent}:`)).map((k) => k.slice(ent.length + 1)) : [];
  };
  const listas = relacoes.filter((r) => r.lista);
  // Receita importada (Contas a receber, PR 9): o que mora na própria conta (boleto, perda, renegociação, situação) e
  // os recebimentos que NÃO foram o da importação
  const receita = entidade === "receitas";
  // Despesa importada: o mesmo, com o pagamento (agendamento, boleto informado, situação)
  const despesa = entidade === "despesas";
  const select: Record<string, unknown> = {
    id: true, ...(temAtualizadoEm && { atualizadoEm: true }), ...(entidade === "unidades" && { principal: true, clienteId: true }),
    ...(receita && { status: true, boletoId: true, boletoStatus: true, perdaEm: true, renegociadaEmId: true }),
    ...(despesa && { status: true, agendadoEm: true, linhaDigitavel: true, codigoBarrasBoleto: true }),
  };
  if (listas.length || receita || despesa)
    select._count = { select: {
      ...Object.fromEntries(listas.map((r) => { const ex = excluidos(r.tipo); return [r.campo, ex.length ? { where: { id: { notIn: ex } } } : true]; })),
      ...(receita && { recebimentos: { where: { NOT: recebimentoDaImportacao(loteEm ?? new Date(0)) } } }),
      ...(despesa && { pagamentos: { where: { NOT: pagamentoDaImportacao(loteEm ?? new Date(0)) } } }),
    } };
  for (const r of relacoes.filter((x) => !x.lista)) select[r.campo] = true;
  const linhas = await delegate(db, entidade).findMany({ where: { id: { in: ids }, empresaId }, select });
  // O local com anexo fica. A tabela é nova: sem o SQL dela no banco, não há o que contar (e a transação segue)
  const anexosDoLocal = new Map<string, number>();
  if (entidade === "unidades") {
    const [tabela] = await db.$queryRaw<{ existe: boolean }[]>`SELECT to_regclass('unidade_anexos') IS NOT NULL AS existe`;
    if (tabela?.existe)
      for (const a of await db.unidadeAnexo.groupBy({ by: ["unidadeId"], where: { empresaId, unidadeId: { in: ids } }, _count: { _all: true } })) anexosDoLocal.set(a.unidadeId, a._count._all);
  }
  const depoisDoLote = loteEm && new Date(loteEm.getTime() + TOLERANCIA_ALTERADO_MS);
  const vencidasSemEdicao = depoisDoLote && (receita || despesa) ? await soVenceram(db, entidade, linhas, empresaId, depoisDoLote) : new Set<string>();
  const saida = new Map<string, string[]>();
  for (const l of linhas) {
    const motivos: string[] = [];
    const cont = (l._count ?? {}) as Record<string, number>;
    for (const r of listas) if (cont[r.campo] > 0) motivos.push(motivoVinculo(r.campo, cont[r.campo]));
    for (const r of relacoes.filter((x) => !x.lista)) if (l[r.campo]) motivos.push(motivoVinculo(r.campo, null));
    const anexos = anexosDoLocal.get(String(l.id));
    if (anexos) motivos.push(motivoVinculo("anexos", anexos));
    const alterado = l.atualizadoEm as Date | undefined;
    if (alterado && depoisDoLote && alterado > depoisDoLote && !vencidasSemEdicao.has(String(l.id)))
      motivos.push("alterado depois desta importação (pela tela ou por outra planilha)");
    if (receita) motivos.push(...motivosDaReceitaImportada({ ...(l as { status: string }), recebimentosDeFora: cont.recebimentos ?? 0 }));
    if (despesa) motivos.push(...motivosDaDespesaImportada({ ...(l as { status: string }), pagamentosDeFora: cont.pagamentos ?? 0 }));
    // A unidade principal é o endereço do cliente: só sai junto com ele
    if (entidade === "unidades" && l.principal && !apagando.has(`clientes:${l.clienteId}`))
      motivos.push("é o local principal de um cliente que fica");
    saida.set(String(l.id), motivos);
  }
  return saida;
}

/* ───────── Rótulos ───────── */
/** `onde`: o que ainda conta como existente (a receita excluída "já não existe" para o lote) */
const ROTULOS: Record<string, { select: Record<string, unknown>; texto: (r: Record<string, any>) => string; onde?: Record<string, unknown> }> = {
  clientes: { select: { nome: true }, texto: (r) => r.nome },
  unidades: { select: { nome: true, cliente: { select: { nome: true } } }, texto: (r) => `${r.nome} — ${r.cliente?.nome ?? ""}` },
  contatos: { select: { nome: true, cliente: { select: { nome: true } } }, texto: (r) => `${r.nome} — ${r.cliente?.nome ?? ""}` },
  equipamentos: { select: { marca: true, modelo: true, localizacao: true }, texto: (r) => [r.marca, r.modelo].filter(Boolean).join(" ") + (r.localizacao ? ` — ${r.localizacao}` : "") },
  fornecedores: { select: { nome: true }, texto: (r) => r.nome },
  servicos: { select: { nome: true }, texto: (r) => r.nome },
  produtos: { select: { nome: true }, texto: (r) => r.nome },
  colaboradores: { select: { nome: true }, texto: (r) => r.nome },
  veiculos: { select: { placa: true, modelo: true }, texto: (r) => `${r.placa} — ${r.modelo}` },
  cargos: { select: { nome: true }, texto: (r) => r.nome },
  categoriasProduto: { select: { nome: true }, texto: (r) => r.nome },
  [CUSTOS_INICIAIS]: { select: { produto: { select: { nome: true } } }, texto: (r) => r.produto.nome, onde: { refId: { startsWith: PREFIXO_SALDO_INICIAL } } },
  tiposEquipamento: { select: { nome: true }, texto: (r) => r.nome },
  contratos: { select: { numero: true, cliente: { select: { nome: true } } }, texto: (r) => `${r.numero} — ${r.cliente?.nome ?? ""}` },
  pmocs: { select: { nome: true, cliente: { select: { nome: true } } }, texto: (r) => `${r.nome} — ${r.cliente?.nome ?? ""}` },
  receitas: { select: { numero: true, descricao: true, cliente: { select: { nome: true } } }, texto: (r) => `${r.numero} — ${r.descricao} — ${r.cliente?.nome ?? ""}`, onde: { excluidaEm: null } },
  despesas: { select: { numero: true, descricao: true, fornecedor: true }, texto: (r) => [r.numero, r.descricao, r.fornecedor].filter(Boolean).join(" — "), onde: { status: { not: "CANCELADO" } } },
  "categorias-financeiras": { select: { nome: true, tipo: true }, texto: (r) => `${r.nome} (${r.tipo === "RECEITA" ? "receita" : r.tipo === "DESPESA" ? "despesa" : "a classificar"})` },
  "centros-custo": { select: { nome: true }, texto: (r) => r.nome },
  "contas-bancarias": { select: { nome: true }, texto: (r) => r.nome },
};

export interface ItemDesfazer { entidade: string; id: string; rotulo: string; linha: number | null }
export interface PreviaDesfazer {
  lote: { id: string; entidade: string; arquivo: string; criadoEm: string; criados: number; atualizados: number; desfeitoEm: string | null };
  /** O que o desfazer APAGA (criado pelo lote, sem uso) */
  apagar: ItemDesfazer[];
  /** O que o lote criou e FICA, com o motivo */
  ficam: (ItemDesfazer & { motivos: string[] })[];
  /** O que o lote só ATUALIZOU: nunca é desfeito */
  atualizados: ItemDesfazer[];
  /** Criados que já não existem (apagados antes, por outro desfazer ou pela tela) */
  naoExistem: ItemDesfazer[];
  /** Um aviso do tipo de planilha (ex.: estoque não se desfaz por aqui) */
  nota?: string;
  /** Por que o desfazer está recusado inteiro (conta da importação com baixa conciliada com o extrato do banco) */
  bloqueio?: string;
}

/**
 * Desfazer a importação com conta conciliada: recusado inteiro (como no Conta Azul, o conciliado só muda depois de
 * desfazer a conciliação). Sem isto, o desfazer estornaria a baixa e a linha do banco ficaria ligada a nada.
 */
export class ErroDesfazerConciliado extends Error {}
export const msgDesfazerConciliado = (numeros: string[]) => {
  const lista = numeros.slice(0, 5).join(", ") + (numeros.length > 5 ? ` e mais ${numeros.length - 5}` : "");
  return `A importação não pode ser desfeita: ${numeros.length === 1 ? "a conta" : "as contas"} ${lista} ${numeros.length === 1 ? "tem baixa conciliada" : "têm baixa conciliada"} com o extrato do banco. Desfaça a conciliação antes, na conta financeira (Conciliação bancária), e desfaça a importação depois.`;
};

/** As contas (receitas ou despesas) do lote, ainda vivas, com baixa conciliada: os números, para a mensagem */
async function contasConciliadasDoLote(db: Db, empresaId: string, entidade: "receitas" | "despesas", ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const receber = entidade === "receitas";
  const conc = [...(await contasConciliadas(db, empresaId, receber ? "receber" : "pagar", ids))];
  if (!conc.length) return [];
  const contas = receber
    ? await db.contaReceber.findMany({ where: { id: { in: conc }, empresaId }, select: { numero: true }, orderBy: { numero: "asc" } })
    : await db.contaPagar.findMany({ where: { id: { in: conc }, empresaId }, select: { numero: true }, orderBy: { numero: "asc" } });
  return contas.map((c) => c.numero);
}

const NOTA_ESTOQUE = "Desfazer tira o custo que entrou como Saldo inicial. A quantidade fica: para corrigir um saldo, importe a planilha de novo com o saldo certo.";

type Ctx = { empresaId: string; pode: (m: string, a: Acao) => boolean; temModulo: (m: string) => boolean };

async function rotulos(entidade: string, ids: string[], empresaId: string, db: Db = prisma) {
  const r = ROTULOS[entidade];
  if (!r || !ids.length) return new Map<string, string>();
  const linhas = await delegate(db, entidade).findMany({ where: { id: { in: ids }, empresaId, ...r.onde }, select: { id: true, ...r.select } });
  return new Map(linhas.map((l) => [String(l.id), r.texto(l as Record<string, any>)]));
}

/** A prévia do desfazer: o que apaga, o que fica (e por quê), o que o lote só atualizou. Nada é gravado. */
export async function previaDesfazer(loteId: string, ctx: Ctx, db: Db = prisma): Promise<PreviaDesfazer | null> {
  const lote = await db.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId }, include: { itens: true } });
  if (!lote) return null;
  // "Fotos dos equipamentos": o lote não criou cadastros, pôs fotos — o desfazer tira só essas fotos
  if (lote.entidade === ENTIDADE_FOTOS) return previaDesfazerFotos(loteId, ctx, db);
  if (lote.entidade === ENTIDADE_ETIQUETAS) return previaDesfazerEtiquetas(loteId, ctx, db);
  const porEntidade = new Map<string, string[]>();
  for (const it of lote.itens) porEntidade.set(it.entidade, [...(porEntidade.get(it.entidade) ?? []), it.registroId]);
  const nomes = new Map<string, string>();
  for (const [ent, ids] of porEntidade) for (const [id, t] of await rotulos(ent, ids, ctx.empresaId, db)) nomes.set(`${ent}:${id}`, t);
  const item = (it: { entidade: string; registroId: string; linha: number | null }): ItemDesfazer =>
    ({ entidade: it.entidade, id: it.registroId, rotulo: nomes.get(`${it.entidade}:${it.registroId}`) ?? "(não existe mais)", linha: it.linha });

  const atualizados = lote.itens.filter((i) => i.acao === "ATUALIZADO").map(item);
  const criados = lote.itens.filter((i) => i.acao === "CRIADO" && !i.desfeitoEm);
  const naoExistem = criados.filter((i) => !nomes.has(`${i.entidade}:${i.registroId}`)).map(item);
  const ficam: (ItemDesfazer & { motivos: string[] })[] = [];
  const candidatos: string[] = [];
  for (const it of criados) {
    if (!nomes.has(`${it.entidade}:${it.registroId}`)) continue;
    const cad = CADASTROS_DO_LOTE[it.entidade];
    if (!cad) { ficam.push({ ...item(it), motivos: ["cadastro que o desfazer não apaga"] }); continue; }
    if (cad.modulo && !ctx.temModulo(cad.modulo)) { ficam.push({ ...item(it), motivos: [`o módulo de ${cad.plural} está desligado`] }); continue; }
    if (!podeDesfazerCadastro(it.entidade, ctx.pode)) { ficam.push({ ...item(it), motivos: [semPermissao(it.entidade)] }); continue; }
    candidatos.push(`${it.entidade}:${it.registroId}`);
  }
  const { apagar, ficam: emUso } = await pontoFixo(candidatos, async (restantes) => {
    const m = new Map<string, string[]>();
    const grupos = new Map<string, string[]>();
    for (const k of restantes) { const [ent, id] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]; grupos.set(ent, [...(grupos.get(ent) ?? []), id]); }
    for (const [ent, ids] of grupos)
      for (const [id, ms] of await motivosDeUso(db, ent, ids, ctx.empresaId, restantes, lote.criadoEm)) m.set(`${ent}:${id}`, ms);
    return m;
  });
  const porChave = new Map(criados.map((i) => [`${i.entidade}:${i.registroId}`, i]));
  for (const [k, ms] of emUso) ficam.push({ ...item(porChave.get(k)!), motivos: ms });
  const porLinha = (a: ItemDesfazer, b: ItemDesfazer) => (a.linha ?? 0) - (b.linha ?? 0);
  const vivos = criados.filter((i) => nomes.has(`${i.entidade}:${i.registroId}`));
  // Pelo item, e não pela planilha: a única traz receitas e despesas no mesmo lote
  const conciliadas: string[] = [];
  for (const e of ["receitas", "despesas"] as const)
    conciliadas.push(...await contasConciliadasDoLote(db, ctx.empresaId, e, vivos.filter((i) => i.entidade === e).map((i) => i.registroId)));
  return {
    lote: {
      id: lote.id, entidade: lote.entidade, arquivo: lote.arquivo, criadoEm: lote.criadoEm.toISOString(), criados: lote.criados,
      atualizados: lote.atualizados, desfeitoEm: lote.desfeitoEm?.toISOString() ?? null,
    },
    apagar: ordemDeApagar([...apagar].map((k) => item(porChave.get(k)!))),
    ficam: ficam.sort(porLinha),
    atualizados: atualizados.sort(porLinha),
    naoExistem,
    ...(lote.entidade === "estoque" && { nota: NOTA_ESTOQUE }),
    ...(lote.entidade === "receitas" && { nota: NOTA_DESFAZER_RECEITAS }),
    ...(lote.entidade === "despesas" && { nota: NOTA_DESFAZER_DESPESAS }),
    ...(lote.entidade === LOTE_LANCAMENTOS && { nota: NOTA_DESFAZER_LANCAMENTOS }),
    ...(conciliadas.length && { bloqueio: msgDesfazerConciliado(conciliadas) }),
  };
}

export interface ResultadoDesfazer {
  apagados: number; ficam: (ItemDesfazer & { motivos: string[] })[]; atualizados: number;
  /** O que ainda falta apagar (a importação grande se desfaz em partes): chamar o desfazer de novo continua */
  restantes: number;
}

/**
 * Quanto tempo cada chamada do desfazer apaga antes de parar e gravar o que fez (a rota tem 60 s). Desfazer 3.000
 * receitas (cada uma estornada e excluída como na tela) não cabe numa ida: a parte feita fica desfeita, o lote só é
 * marcado desfeito quando não falta nada, e a tela chama de novo até terminar.
 */
export const ORCAMENTO_DESFAZER_MS = 30_000;

/** Tabela de cada cadastro (para travar as linhas) */
const tabelaDo = (entidade: string) => Prisma.dmmf.datamodel.models.find((m) => m.name === CADASTROS_DO_LOTE[entidade].model)?.dbName;

/**
 * Desfaz o lote numa transação só, tudo ou nada:
 *  1. trava (FOR UPDATE) as linhas que o lote criou e ainda existem — enquanto isso, nada novo consegue se ligar a
 *     elas (uma OS, uma interação…), nem mesmo as relações que apagariam em cascata;
 *  2. recalcula a prévia DENTRO da transação (o que passou a ser usado depois da prévia que a pessoa viu, fica);
 *  3. apaga filhos antes dos pais. O que o lote só atualizou nunca é tocado.
 */
export async function desfazerLote(loteId: string, ctx: Ctx & { usuarioId: string | null; orcamentoMs?: number }): Promise<ResultadoDesfazer | null> {
  const existe = await prisma.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId }, select: { id: true, entidade: true } });
  if (!existe) return null;
  if (existe.entidade === ENTIDADE_FOTOS) return desfazerLoteFotos(loteId, ctx);
  if (existe.entidade === ENTIDADE_ETIQUETAS) return desfazerLoteEtiquetas(loteId, ctx);
  const usuarioId = ctx.usuarioId && (await prisma.usuario.count({ where: { id: ctx.usuarioId } })) ? ctx.usuarioId : null;
  return prisma.$transaction(async (tx) => {
    const inicio = Date.now();
    const pendentes = await tx.importacaoLoteItem.findMany({ where: { loteId, empresaId: ctx.empresaId, acao: "CRIADO", desfeitoEm: null }, select: { entidade: true, registroId: true } });
    const grupos = new Map<string, string[]>();
    for (const it of pendentes) if (CADASTROS_DO_LOTE[it.entidade]) grupos.set(it.entidade, [...(grupos.get(it.entidade) ?? []), it.registroId]);
    for (const [ent, ids] of grupos) {
      const tabela = tabelaDo(ent);
      if (tabela) await tx.$queryRawUnsafe(`SELECT "id" FROM "${tabela}" WHERE "id" = ANY($1::text[]) AND "empresa_id" = $2 FOR UPDATE`, ids, ctx.empresaId);
    }
    const p = (await previaDesfazer(loteId, ctx, tx))!;
    // Conta da importação com baixa conciliada: nada é desfeito (a transação volta atrás inteira)
    if (p.bloqueio) throw new ErroDesfazerConciliado(p.bloqueio);
    const agora = new Date();
    const feitos: ItemDesfazer[] = [];
    for (const it of p.apagar) {
      // Sem tempo para mais: grava o que fez; o resto sai na próxima chamada (filhos antes dos pais, a ordem continua)
      if (feitos.length && Date.now() - inicio > (ctx.orcamentoMs ?? ORCAMENTO_DESFAZER_MS)) break;
      feitos.push(it);
      // Conta lançada não se apaga: a receita e a despesa saem como no Excluir da linha (lib/importacao/*-server)
      if (CADASTROS_DO_LOTE[it.entidade].exclusaoLogica) {
        const excluir = it.entidade === "despesas" ? excluirDespesaImportada : excluirReceitaImportada;
        await excluir(tx, { empresaId: ctx.empresaId, contaId: it.id, loteEm: new Date(p.lote.criadoEm), usuarioId });
        continue;
      }
      // A entrada tem quantidade: perde o custo e a marca, e fica. O ajuste de custo médio só tem o custo: sai inteiro
      if (it.entidade === CUSTOS_INICIAIS) {
        const onde = { id: it.id, empresaId: ctx.empresaId, refId: { startsWith: PREFIXO_SALDO_INICIAL } };
        if ((await tx.movimentacaoEstoque.updateMany({ where: { ...onde, quantidade: { not: 0 } }, data: { custoUnitario: null, refId: null, observacao: OBS_CUSTO_DESFEITO } })).count) continue;
        if ((await tx.movimentacaoEstoque.deleteMany({ where: { ...onde, quantidade: 0 } })).count) continue;
        throw new Error(`O registro ${it.rotulo} mudou durante o desfazer. Tente de novo.`);
      }
      const n = await delegate(tx, it.entidade).deleteMany({ where: { id: it.id, empresaId: ctx.empresaId } });
      if (n.count !== 1) throw new Error(`O registro ${it.rotulo} mudou durante o desfazer. Tente de novo.`);
    }
    if (feitos.length)
      await tx.importacaoLoteItem.updateMany({
        where: { loteId, OR: feitos.map((it) => ({ entidade: it.entidade, registroId: it.id })) }, data: { desfeitoEm: agora },
      });
    const restantes = p.apagar.length - feitos.length;
    await tx.importacaoLote.update({
      where: { id: loteId }, data: { ...(!restantes && { desfeitoEm: agora, desfeitoPorId: usuarioId }), apagados: { increment: feitos.length } },
    });
    return { apagados: feitos.length, ficam: p.ficam, atualizados: p.atualizados.length, restantes };
  }, { timeout: 60_000, maxWait: 10_000 });
}

export interface LoteLista {
  id: string; entidade: string; arquivo: string; criadoEm: string; quem: string | null;
  criados: number; atualizados: number; comErro: number; avisos: number;
  desfeitoEm: string | null; desfeitoPor: string | null; apagados: number;
  /** Criados que ainda existem pelo lote (não desfeitos) */
  pendentes: number;
}

/** As importações da empresa, da mais nova para a mais antiga */
export async function listarLotes(empresaId: string, limite = 30, entidades?: string[]): Promise<LoteLista[]> {
  const ls = await prisma.importacaoLote.findMany({
    where: { empresaId, ...(entidades && { entidade: { in: entidades } }) }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite,
    select: {
      id: true, entidade: true, arquivo: true, criadoEm: true, criados: true, atualizados: true, comErro: true, avisos: true,
      desfeitoEm: true, apagados: true, usuario: { select: { nome: true } }, desfeitoPor: { select: { nome: true } },
      _count: { select: { itens: { where: { acao: "CRIADO", desfeitoEm: null } } } },
    },
  });
  return ls.map((l) => ({
    id: l.id, entidade: l.entidade, arquivo: l.arquivo, criadoEm: l.criadoEm.toISOString(), quem: l.usuario?.nome ?? null,
    criados: l.criados, atualizados: l.atualizados, comErro: l.comErro, avisos: l.avisos,
    desfeitoEm: l.desfeitoEm?.toISOString() ?? null, desfeitoPor: l.desfeitoPor?.nome ?? null, apagados: l.apagados, pendentes: l._count.itens,
  }));
}
