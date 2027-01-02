/**
 * FRIVO IA, FASE 3 (item 6) — o ajuste pela conversa no servidor:
 *  - pedir: lê o orçamento (o retrato), escolhe no cadastro o que pode entrar no lugar, pergunta à IA O QUE mudar
 *    (formato fixo) e calcula a prévia com a mesma conta do salvar do formulário. Grava o ajuste como PROPOSTO: o
 *    orçamento não muda;
 *  - aplicar: só em rascunho e só se o orçamento não mudou desde a prévia. Guarda antes a versão de agora (é o desfazer)
 *    e grava as linhas novas pela mesma regra do PUT do orçamento (totais, ISS, materiais, preço de tabela travado);
 *  - desfazer: volta para a versão guardada, se ninguém mexeu no orçamento depois;
 *  - versões: guardar a de agora e restaurar qualquer uma (restaurar guarda antes a de agora).
 *
 * Nada disso envia o orçamento ao cliente: ele continua em rascunho até a pessoa enviar pelo caminho de sempre.
 * Empresa, usuário e orçamento vêm da rota (portaIaOrcamento); toda leitura e escrita é filtrada pela empresa.
 */
import { lerDescontosPorPavimento } from "@/lib/orcamentos/desconto-pavimento";
import { temGrupos } from "@/lib/orcamentos/grupos";
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MODELO_IA, custoUsd, type Uso } from "@/lib/ia/assistente";
import { ErroConversa, MSG_INDISPONIVEL, erroDaApi, type ClienteIAOrcamento } from "@/lib/ia/orcamento/conversa-server";
import {
  INSTRUCOES_AJUSTE, SCHEMA_AJUSTE, aplicarAjuste, conferirResposta, montarMensagensAjuste, previaParaTela, refsDoRetrato,
  round2, textoDoCadastro, textoDoOrcamento, textoLimpo,
  type Candidato, type MaterialRetrato, type PreviaAjuste, type RetratoOrcamento,
} from "@/lib/ia/orcamento/ajuste";
import { margemSugerida } from "@/lib/ia/orcamento/margem-que-fecha";
import { margemQueFechaDoOrcamento } from "@/lib/ia/orcamento/margem-que-fecha-server";
import { montarValoresOrcamento } from "@/lib/orcamento-helpers";
import type { OrcamentoInput } from "@/lib/validations";
import { custosMedios } from "@/lib/estoque/custo";
import { materiaisPadraoDoServico, precosDeVendaParaCliente, apagarItensOrcamento, gravarItensOrcamento, validarMateriaisDoOrcamento } from "@/lib/orcamentos/materiais-server";
import { itensDoOrcamentoParaTrava, precosAnterioresDoOrcamento, precosDaTabelaDoCliente, verificarPrecoDeTabela } from "@/lib/precos/trava-tabela-server";
import { textoDaTrilha } from "@/lib/precos/trava-tabela";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { ErroRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { registrarEvento, registrarMudancaDeTotal } from "@/lib/orcamentos/ciclo-server";
import { registrarCampos, retratoDoOrcamento } from "@/lib/orcamentos/historico-campos-server";
import { reavaliarDesconto, retratoDoDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { ErroIA } from "@/lib/ia/assistente";

const TIMEOUT_MS = 120_000;
const MAX_TOKENS = 4000;
/** Itens do cadastro que vão à IA como opções de troca */
const CANDIDATOS_PRODUTO = 80;
const CANDIDATOS_SERVICO = 30;

export const MSG_SO_RASCUNHO = "Só orçamento em rascunho recebe ajuste. Volte para rascunho para ajustar.";
export const MSG_MUDOU_DESDE_PREVIA = "O orçamento mudou depois desta prévia. Peça o ajuste de novo.";
export const MSG_MUDOU_DESDE_AJUSTE = "O orçamento mudou depois do ajuste. Use Restaurar na lista de versões.";
export const MSG_AJUSTE_NAO_ENCONTRADO = "Ajuste não encontrado.";
export const MSG_VERSAO_NAO_ENCONTRADA = "Versão não encontrada.";
export const MSG_JA_DECIDIDO = "Este ajuste já foi aplicado ou descartado.";

/** Quem aplica (para a trava do preço de tabela e a trilha) */
export interface QuemAjusta { id: string; permissoes?: unknown; role?: string }

const n = (v: unknown) => Number(v ?? 0) || 0;
const nOuNulo = (v: unknown) => (v == null ? null : Number(v));

/* ───────── o retrato ───────── */

const INCLUDE_ORCAMENTO = {
  servicos: { orderBy: { ordem: "asc" }, include: { materiais: { orderBy: { ordem: "asc" } } } },
  produtos: { orderBy: { ordem: "asc" } },
  despesas: { orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, observacao: true, ordem: true, frete: true } },
} as const satisfies Prisma.OrcamentoInclude;

type OrcamentoLido = Prisma.OrcamentoGetPayload<{ include: typeof INCLUDE_ORCAMENTO }>;

export async function lerOrcamento(empresaId: string, orcamentoId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<OrcamentoLido | null> {
  return db.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, include: INCLUDE_ORCAMENTO });
}

/** As linhas gravadas como o formulário as mandaria (o mesmo do "Editar este item": lib/orcamentos/editar-linha-server) */
export function retratoDe(o: OrcamentoLido): RetratoOrcamento {
  const agrupado = temGrupos([...o.servicos, ...o.produtos]), descontosPavimento = lerDescontosPorPavimento(o.descontosPavimento);
  const grupo = (l: { pavimento: string | null; ambiente: string | null; ordem: number; equipamentoIds: string[] }) => ({
    ...(agrupado && { pavimento: l.pavimento, ambiente: l.ambiente, ordem: l.ordem }), ...(l.equipamentoIds.length > 0 && { equipamentoIds: l.equipamentoIds }),
  });
  return {
    ...(descontosPavimento && { descontosPavimento }),
    servicos: o.servicos.map((s) => {
      const comMateriais = s.materiais.length > 0;
      return {
        catalogoId: s.servicoId, descricao: s.descricao, quantidade: n(s.quantidade),
        // Com materiais, o unitário é o BASE (antes do ajuste dos inclusos): a conta refaz o ajuste
        valorUnitario: comMateriais && s.valorBase != null ? round2(n(s.valorBase) / (n(s.quantidade) || 1)) : n(s.valorUnitario),
        ...(s.valorManual ? { valorTotal: n(s.valorTotal) } : {}),
        observacao: s.observacao, valorManual: s.valorManual, ...grupo(s),
        metrosLinha: nOuNulo(s.metrosLinha), metrosPadrao: nOuNulo(s.metrosPadrao), valorMetroAdicional: nOuNulo(s.valorMetroAdicional),
        ...(comMateriais ? {
          materiais: s.materiais.map((x): MaterialRetrato => ({
            produtoId: x.produtoId, descricao: x.descricao, unidade: x.unidade, comportamento: x.comportamento, quantidade: n(x.quantidade),
            quantidadePadrao: n(x.quantidadePadrao), valorVendaUnit: n(x.valorVendaUnit), custoUnit: nOuNulo(x.custoUnit),
            origem: x.origem, kitNome: x.kitNome, ordem: x.ordem,
            escalaComprimento: x.escalaComprimento, arredondaCima: x.arredondaCima, quantidadePorMetro: nOuNulo(x.quantidadePorMetro), alteradoMao: x.alteradoMao,
            quantidadePorUnidade: nOuNulo(x.quantidadePorUnidade),
          })),
        } : {}),
      };
    }),
    produtos: o.produtos.filter((p) => !p.materialId).map((p) => ({
      catalogoId: p.produtoId, descricao: p.descricao, quantidade: n(p.quantidade), valorUnitario: n(p.valorUnitario), observacao: p.observacao, ...grupo(p),
    })),
    descontoServicos: n(o.descontoServicos), tipoDescontoServicos: o.tipoDescontoServicos,
    descontoProdutos: n(o.descontoProdutos), tipoDescontoProdutos: o.tipoDescontoProdutos,
    despesas: o.despesas.map((d) => ({ ...d, quantidade: n(d.quantidade), valorUnitario: n(d.valorUnitario), valorTotal: n(d.valorTotal) })),
  };
}

/** A conta do salvar (lib/orcamento-helpers) sobre um retrato, com o ISS e a regra dos materiais congelados no orçamento */
export function valoresDe(r: RetratoOrcamento, o: OrcamentoLido) {
  return montarValoresOrcamento({
    ...r, desconto: 0, tipoDesconto: "VALOR",
    servicos: r.servicos.map((s) => ({ ...s, valorManual: !!s.valorManual })),
  } as unknown as OrcamentoInput, n(o.issAliquota), o.cobrancaMateriais, r.despesas ?? o.despesas);
}
export const totalDoRetrato = (r: RetratoOrcamento, o: OrcamentoLido) => valoresDe(r, o).totais.totalGeral;

/* ───────── o que pode entrar no lugar ───────── */

const PALAVRAS_FRACAS = new Set(["para", "com", "sem", "de", "da", "do", "das", "dos", "uma", "um", "unidade", "instalacao", "servico", "material"]);
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function palavrasDe(textos: string[], max = 10): string[] {
  const conta = new Map<string, number>();
  for (const t of textos) for (const w of semAcento(t).split(/[^a-z0-9]+/)) if (w.length >= 4 && !PALAVRAS_FRACAS.has(w)) conta.set(w, (conta.get(w) ?? 0) + 1);
  return [...conta.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}

interface Cadastro {
  candidatos: (Candidato & { materiais?: MaterialRetrato[] | null })[];
  fabricante: Map<string, string | null>;
  categoriaProduto: Map<string, string | null>;
  categoriaServico: Map<string, string | null>;
}

/** Os produtos e serviços da empresa parecidos com os do orçamento (mesma categoria ou palavras em comum) */
async function cadastroParaAjuste(empresaId: string, clienteId: string | null, r: RetratoOrcamento): Promise<Cadastro> {
  const produtoIds = [...new Set([...r.produtos.map((p) => p.catalogoId), ...r.servicos.flatMap((s) => (s.materiais ?? []).map((m) => m.produtoId))].filter((x): x is string => !!x))];
  const servicoIds = [...new Set(r.servicos.map((s) => s.catalogoId).filter((x): x is string => !!x))];
  const [doOrcamento, servicosDoOrcamento] = await Promise.all([
    produtoIds.length ? prisma.produto.findMany({ where: { id: { in: produtoIds }, empresaId }, select: { id: true, fabricante: true, categoriaProdutoId: true, categoriaProduto: { select: { nome: true } } } }) : [],
    servicoIds.length ? prisma.servico.findMany({ where: { id: { in: servicoIds }, empresaId }, select: { id: true, categoria: true } }) : [],
  ]);
  const categorias = [...new Set(doOrcamento.map((p) => p.categoriaProdutoId).filter((x): x is string => !!x))];
  const palavrasProduto = palavrasDe([...r.produtos.map((p) => p.descricao), ...r.servicos.flatMap((s) => (s.materiais ?? []).map((m) => m.descricao))]);
  const palavrasServico = palavrasDe(r.servicos.map((s) => s.descricao), 6);
  const tabelaId = clienteId ? (await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { tabelaPrecoId: true } }))?.tabelaPrecoId ?? null : null;
  // Item exclusivo da tabela de outro cliente não entra (lib/precos/catalogo-cliente)
  const exclusivo = { OR: [{ tabelaExclusivaId: null }, ...(tabelaId ? [{ tabelaExclusivaId: tabelaId }] : [])] };
  const categoriasServico = [...new Set(servicosDoOrcamento.map((s) => s.categoria).filter((x): x is string => !!x))];

  const [produtos, servicos] = await Promise.all([
    (categorias.length || palavrasProduto.length) ? prisma.produto.findMany({
      where: { empresaId, ativo: true, ...exclusivo, AND: [{ OR: [
        ...(categorias.length ? [{ categoriaProdutoId: { in: categorias } }] : []),
        ...palavrasProduto.map((w) => ({ nome: { contains: w, mode: "insensitive" as const } })),
      ] }] },
      orderBy: { nome: "asc" }, take: CANDIDATOS_PRODUTO,
      select: { id: true, nome: true, fabricante: true, categoriaProduto: { select: { nome: true } } },
    }) : [],
    (categoriasServico.length || palavrasServico.length) ? prisma.servico.findMany({
      where: { empresaId, ativo: true, ...exclusivo, AND: [{ OR: [
        ...(categoriasServico.length ? [{ categoria: { in: categoriasServico } }] : []),
        ...palavrasServico.map((w) => ({ nome: { contains: w, mode: "insensitive" as const } })),
      ] }] },
      orderBy: { nome: "asc" }, take: CANDIDATOS_SERVICO,
      select: { id: true, nome: true, categoria: true, valorPadrao: true },
    }) : [],
  ]);
  const idsProduto = produtos.map((p) => p.id);
  const [precos, custos, tabela] = await Promise.all([
    precosDeVendaParaCliente(empresaId, clienteId, idsProduto), custosMedios(empresaId, idsProduto), precosDaTabelaDoCliente(empresaId, clienteId),
  ]);
  let i = 0;
  const candidatos: Cadastro["candidatos"] = [
    ...produtos.map((p) => {
      const preco = precos.get(p.id);
      return { ref: `C${++i}`, tipo: "PRODUTO" as const, id: p.id, nome: p.nome, fabricante: p.fabricante, categoria: p.categoriaProduto?.nome ?? null,
        preco: preco && preco > 0 ? preco : null, custo: custos.get(p.id) ?? null, daTabela: tabela.has(`produto:${p.id}`) };
    }),
    ...servicos.map((s) => {
      const preco = tabela.get(`servico:${s.id}`) ?? (s.valorPadrao == null ? null : Number(s.valorPadrao));
      return { ref: `C${++i}`, tipo: "SERVICO" as const, id: s.id, nome: s.nome, fabricante: null, categoria: s.categoria,
        preco: preco && preco > 0 ? preco : null, custo: null, daTabela: tabela.has(`servico:${s.id}`) };
    }),
  ];
  return {
    candidatos,
    fabricante: new Map(doOrcamento.map((p) => [p.id, p.fabricante])),
    categoriaProduto: new Map(doOrcamento.map((p) => [p.id, p.categoriaProduto?.nome ?? null])),
    categoriaServico: new Map(servicosDoOrcamento.map((s) => [s.id, s.categoria])),
  };
}

/* ───────── pedir ───────── */

export interface AjusteNaTela {
  id: string; pedido: string; status: string; criadoEm: string; aplicadoEm: string | null;
  previa: ReturnType<typeof previaParaTela>;
  /** O desfazer ainda vale (aplicado e ninguém mexeu depois) */
  podeDesfazer: boolean;
}

function ajusteParaTela(a: { id: string; pedido: string; status: string; criadoEm: Date; aplicadoEm: Date | null; previa: Prisma.JsonValue; orcamentoEmAplicado: Date | null }, orcamentoAtualizadoEm: Date | null): AjusteNaTela {
  return {
    id: a.id, pedido: a.pedido, status: a.status, criadoEm: a.criadoEm.toISOString(), aplicadoEm: a.aplicadoEm?.toISOString() ?? null,
    previa: previaParaTela(a.previa as unknown as PreviaAjuste),
    podeDesfazer: a.status === "APLICADO" && !!a.orcamentoEmAplicado && !!orcamentoAtualizadoEm && a.orcamentoEmAplicado.getTime() === orcamentoAtualizadoEm.getTime(),
  };
}

export interface ResultadoPedido { ajuste: AjusteNaTela | null; erro: string | null; uso: Uso; modelo: string; custoUsd: number }

/**
 * A IA lê só as linhas do orçamento e os itens do cadastro (nunca os documentos da obra): texto de documento não chega
 * a este pedido. O que ela devolve passa por `aplicarAjuste`, que só aceita número de linha e item da lista.
 */
export async function pedirAjuste(op: {
  empresaId: string; usuarioId: string; orcamentoId: string; pedido: string; veCusto: boolean; cliente?: ClienteIAOrcamento;
}): Promise<ResultadoPedido> {
  if (!op.cliente && !process.env.ANTHROPIC_API_KEY) throw new ErroConversa(MSG_INDISPONIVEL, 503, "ANTHROPIC_API_KEY não configurada");
  const o = await lerOrcamento(op.empresaId, op.orcamentoId);
  if (!o) throw new ErroIA("Orçamento não encontrado. Atualize a página.", 404);
  if (o.status !== "RASCUNHO") throw new ErroIA(MSG_SO_RASCUNHO, 409);
  const antes = retratoDe(o);
  const refs = refsDoRetrato(antes);
  const cad = await cadastroParaAjuste(op.empresaId, o.clienteId, antes);
  const textoOrc = textoDoOrcamento(antes, refs, {
    fabricante: (id) => cad.fabricante.get(id) ?? null,
    categoria: (tipo, id) => (tipo === "SERVICO" ? cad.categoriaServico.get(id) : cad.categoriaProduto.get(id)) ?? null,
  });

  const cliente = op.cliente ?? new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  let resp: Anthropic.Beta.BetaMessage;
  try {
    resp = await cliente.beta.messages.create({
      model: MODELO_IA,
      max_tokens: MAX_TOKENS,
      system: [{ type: "text", text: INSTRUCOES_AJUSTE, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA_AJUSTE as unknown as Record<string, unknown> } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: montarMensagensAjuste(op.pedido, textoOrc, textoDoCadastro(cad.candidatos)),
    });
  } catch (e) { erroDaApi(e); }
  const modelo = resp.model || MODELO_IA;
  const uso: Uso = {
    entrada: resp.usage.input_tokens ?? 0, saida: resp.usage.output_tokens ?? 0,
    cacheLeitura: resp.usage.cache_read_input_tokens ?? 0, cacheEscrita: resp.usage.cache_creation_input_tokens ?? 0,
  };
  const base = { uso, modelo, custoUsd: custoUsd(uso, modelo) };
  if (resp.stop_reason === "refusal") return { ...base, ajuste: null, erro: "Não posso ajudar com esse pedido." };
  const texto = resp.content.find((b) => b.type === "text");
  let bruta: unknown = null;
  try { bruta = texto && "text" in texto ? JSON.parse(texto.text) : null; } catch { bruta = null; }
  if (!bruta) return { ...base, ajuste: null, erro: "Não foi possível entender o pedido. Tente de outro jeito." };
  const resposta = conferirResposta(bruta);

  // "A margem que costuma fechar": a do histórico da própria empresa (item 7), só com amostra suficiente
  let margemHistorico: number | null = null;
  let baseHistorico: number | null = null;
  if (resposta.operacoes.some((x) => x.acao === "MARGEM" && x.margemDoHistorico) && op.veCusto) {
    const s = margemSugerida(await margemQueFechaDoOrcamento(op.empresaId, op.orcamentoId));
    if (s) { margemHistorico = s.margem; baseHistorico = s.grupo.base; }
  }
  // Serviço que entra no lugar de outro leva a composição dele (com os preços do cliente e o custo de agora)
  const porRef = new Map(cad.candidatos.map((c) => [c.ref, c]));
  const servicosEscolhidos = new Set(resposta.operacoes.filter((x) => x.acao === "TROCAR" && x.substituto).map((x) => x.substituto!.trim().toUpperCase()));
  for (const ref of servicosEscolhidos) {
    const c = porRef.get(ref);
    if (c?.tipo !== "SERVICO") continue;
    const mats = await materiaisPadraoDoServico(op.empresaId, c.id, o.clienteId);
    c.materiais = mats?.length ? mats.map((m, j) => ({ ...m, produtoId: m.produtoId ?? null, kitNome: m.kitNome ?? null, custoUnit: m.custoUnit ?? null, ordem: j }) as MaterialRetrato) : null;
  }
  const r = aplicarAjuste(antes, resposta, {
    candidatos: porRef,
    custoProduto: op.veCusto ? await custosMedios(op.empresaId, antes.produtos.map((p) => p.catalogoId).filter((x): x is string => !!x)) : new Map(),
    tabela: new Set((await precosDaTabelaDoCliente(op.empresaId, o.clienteId)).keys()),
    margemHistorico, veCusto: op.veCusto,
  });
  if (!r.ok) return { ...base, ajuste: null, erro: r.erro };

  const previa: PreviaAjuste = {
    entendido: resposta.entendido || "Ajuste pedido",
    nomeVersao: resposta.nomeVersao,
    mudancas: r.mudancas, mantidas: r.mantidas,
    totalAntes: totalDoRetrato(antes, o), totalDepois: totalDoRetrato(r.depois, o),
    margemUsada: r.margemUsada, baseHistorico: resposta.operacoes.some((x) => x.margemDoHistorico) ? baseHistorico : null,
    depois: r.depois, naoDa: resposta.naoDa,
  };
  const salvo = await prisma.orcamentoIaAjuste.create({
    data: { empresaId: op.empresaId, orcamentoId: o.id, usuarioId: op.usuarioId, pedido: op.pedido.slice(0, 500), previa: previa as unknown as Prisma.InputJsonValue },
  });
  return { ...base, erro: null, ajuste: ajusteParaTela(salvo, o.atualizadoEm) };
}

/* ───────── gravar um retrato (aplicar, desfazer, restaurar) ───────── */

export class ErroAjuste extends ErroIA {
  constructor(message: string, status: number, public precoTabela = false) { super(message, status); }
}

/**
 * Grava as linhas de um retrato no orçamento pela mesma regra do PUT (app/api/orcamentos/[id]/route.ts): cadastro da
 * empresa, item de outra tabela, materiais, preço de tabela travado (com o motivo, quando pede), totais e ISS
 * congelados. O retrato vem sempre do servidor (versão ou prévia), nunca do navegador: o custo dos materiais é o dele.
 * Guarda antes a versão de agora. Devolve a versão guardada e o "atualizado em" do orçamento depois.
 */
async function gravarRetrato(o: OrcamentoLido, r: RetratoOrcamento, quem: QuemAjusta, antesDe: { nome: string; origem: "AJUSTE" | "RESTAURAR" }, extra: {
  motivoPrecoTabela?: string | null; evento: { tipo: string; detalhe: string }; dentro?: (tx: Prisma.TransactionClient, versaoAntesId: string, atualizadoEm: Date) => Promise<void>;
}) {
  const empresaId = o.empresaId;
  try {
    await Promise.all([
      validarRefsEmpresa("servico", r.servicos.map((s) => s.catalogoId), empresaId, "Serviço do catálogo"),
      validarRefsEmpresa("produto", r.produtos.map((p) => p.catalogoId), empresaId, "Produto do catálogo"),
      validarMateriaisDoOrcamento(empresaId, r.servicos),
      conferirCatalogoDoCliente(empresaId, o.clienteId,
        { servicoIds: r.servicos.map((s) => s.catalogoId), produtoIds: r.produtos.map((p) => p.catalogoId) },
        { servicoIds: o.servicos.map((s) => s.servicoId), produtoIds: o.produtos.map((p) => p.produtoId) }),
    ]);
  } catch (e) {
    if (e instanceof ErroRefEmpresa) throw new ErroAjuste(e.message, 400);
    throw e;
  }
  const valores = valoresDe(r, o);
  const trava = await verificarPrecoDeTabela({
    user: quem, empresaId, clienteId: o.clienteId, itens: itensDoOrcamentoParaTrava(valores),
    anteriores: await precosAnterioresDoOrcamento(o.id), motivo: extra.motivoPrecoTabela,
  });
  if (!trava.veredito.ok) throw new ErroAjuste(trava.veredito.erro, trava.veredito.status, true);
  const atual = retratoDe(o);

  return prisma.$transaction(async (tx) => {
    // Dois Aplicar ao mesmo tempo: o segundo espera o primeiro e encontra o orçamento já mudado
    await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${o.id} FOR UPDATE`;
    // Ninguém gravou no meio: o orçamento ainda é o que foi lido (senão a versão guardada não seria a de antes)
    const agora = await tx.orcamento.findFirst({ where: { id: o.id, empresaId }, select: { atualizadoEm: true, status: true } });
    if (!agora || agora.status !== "RASCUNHO") throw new ErroAjuste(MSG_SO_RASCUNHO, 409);
    if (agora.atualizadoEm.getTime() !== o.atualizadoEm.getTime()) throw new ErroAjuste(MSG_MUDOU_DESDE_PREVIA, 409);
    const versao = await criarVersao(tx, o, atual, antesDe.nome, antesDe.origem, quem.id);
    const retrato = await retratoDoOrcamento(tx, o.id);
    const dinheiroAntes = await retratoDoDesconto(tx, o.id);
    await apagarItensOrcamento(tx, o.id);
    await gravarItensOrcamento(tx, o.id, valores);
    if (r.despesas) {
      await tx.orcamentoDespesa.deleteMany({ where: { orcamentoId: o.id } });
      if (r.despesas.length) await tx.orcamentoDespesa.createMany({ data: r.despesas.map((d) => ({ ...d, orcamentoId: o.id })) });
    }
    const depois = await tx.orcamento.update({ where: { id: o.id }, data: valores.campos, select: { atualizadoEm: true } });
    if (trava.alteracoes.length && trava.veredito.ok && trava.veredito.motivo) {
      await registrarEvento({ empresaId, orcamentoId: o.id, tipo: "PRECO_TABELA", usuarioId: quem.id, detalhe: textoDaTrilha(trava.alteracoes, trava.veredito.motivo) }, tx);
    }
    await registrarEvento({ empresaId, orcamentoId: o.id, tipo: extra.evento.tipo, usuarioId: quem.id, detalhe: extra.evento.detalhe }, tx);
    await registrarMudancaDeTotal({ empresaId, orcamentoId: o.id, usuarioId: quem.id, antes: o, depois: { ...o, totalGeral: valores.totais.totalGeral } }, tx);
    await registrarCampos(tx, { empresaId, orcamentoId: o.id, usuarioId: quem.id, antes: retrato });
    // Limite de desconto: vale também para o ajuste aplicado, o desfeito e a versão restaurada
    const desconto = await reavaliarDesconto(tx, { empresaId, orcamentoId: o.id, quem, antes: dinheiroAntes });
    const atualizadoEm = desconto.atualizadoEm ?? depois.atualizadoEm;
    if (extra.dentro) await extra.dentro(tx, versao.id, atualizadoEm);
    return { versaoAntesId: versao.id, atualizadoEm, totalGeral: valores.totais.totalGeral };
  }, { timeout: 30_000 });
}

export async function criarVersao(tx: Prisma.TransactionClient, o: OrcamentoLido, r: RetratoOrcamento, nome: string, origem: string, usuarioId: string | null) {
  const ultima = await tx.orcamentoVersao.findFirst({ where: { orcamentoId: o.id }, orderBy: { numero: "desc" }, select: { numero: true } });
  return tx.orcamentoVersao.create({
    data: {
      empresaId: o.empresaId, orcamentoId: o.id, numero: (ultima?.numero ?? 0) + 1, nome: textoLimpo(nome, 80) || "Versão", origem,
      dados: r as unknown as Prisma.InputJsonValue, totalGeral: totalDoRetrato(r, o), criadoPorId: usuarioId,
    },
  });
}

const curto = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Aplica a prévia guardada. A versão de antes fica na lista; com nome de versão no pedido, a nova também. */
export async function aplicarAjusteSalvo(empresaId: string, orcamentoId: string, ajusteId: string, quem: QuemAjusta, motivoPrecoTabela?: string | null) {
  const a = await prisma.orcamentoIaAjuste.findFirst({ where: { id: ajusteId, empresaId, orcamentoId } });
  if (!a) throw new ErroAjuste(MSG_AJUSTE_NAO_ENCONTRADO, 404);
  if (a.status !== "PROPOSTO") throw new ErroAjuste(MSG_JA_DECIDIDO, 409);
  const o = await lerOrcamento(empresaId, orcamentoId);
  if (!o) throw new ErroAjuste("Orçamento não encontrado. Atualize a página.", 404);
  if (o.status !== "RASCUNHO") throw new ErroAjuste(MSG_SO_RASCUNHO, 409);
  // A prévia foi calculada sobre o orçamento daquele momento: mudou depois, a conta não vale mais
  if (o.atualizadoEm > a.criadoEm) throw new ErroAjuste(MSG_MUDOU_DESDE_PREVIA, 409);
  const previa = a.previa as unknown as PreviaAjuste;
  const g = await gravarRetrato(o, previa.depois, quem, { nome: `Antes de: ${curto(a.pedido)}`, origem: "AJUSTE" }, {
    motivoPrecoTabela, evento: { tipo: "AJUSTE_IA", detalhe: curto(previa.entendido || a.pedido, 300) },
    dentro: async (tx, versaoAntesId, atualizadoEm) => {
      if (previa.nomeVersao) {
        const ultima = await tx.orcamentoVersao.findFirst({ where: { orcamentoId }, orderBy: { numero: "desc" }, select: { numero: true } });
        await tx.orcamentoVersao.create({ data: {
          empresaId, orcamentoId, numero: (ultima?.numero ?? 0) + 1, nome: textoLimpo(previa.nomeVersao, 80), origem: "PEDIDO",
          dados: previa.depois as unknown as Prisma.InputJsonValue, totalGeral: previa.totalDepois, criadoPorId: quem.id,
        } });
      }
      await tx.orcamentoIaAjuste.update({ where: { id: a.id }, data: { status: "APLICADO", versaoAntesId, aplicadoEm: new Date(), aplicadoPorId: quem.id, orcamentoEmAplicado: atualizadoEm } });
    },
  });
  return g;
}

export async function descartarAjuste(empresaId: string, orcamentoId: string, ajusteId: string) {
  const r = await prisma.orcamentoIaAjuste.updateMany({ where: { id: ajusteId, empresaId, orcamentoId, status: "PROPOSTO" }, data: { status: "DESCARTADO" } });
  if (!r.count) {
    const existe = await prisma.orcamentoIaAjuste.count({ where: { id: ajusteId, empresaId, orcamentoId } });
    throw new ErroAjuste(existe ? MSG_JA_DECIDIDO : MSG_AJUSTE_NAO_ENCONTRADO, existe ? 409 : 404);
  }
}

/** Desfaz o último ajuste aplicado: volta para a versão de antes, se ninguém mexeu no orçamento depois */
export async function desfazerAjuste(empresaId: string, orcamentoId: string, ajusteId: string, quem: QuemAjusta, motivoPrecoTabela?: string | null) {
  const a = await prisma.orcamentoIaAjuste.findFirst({ where: { id: ajusteId, empresaId, orcamentoId } });
  if (!a) throw new ErroAjuste(MSG_AJUSTE_NAO_ENCONTRADO, 404);
  if (a.status !== "APLICADO" || !a.versaoAntesId) throw new ErroAjuste("Este ajuste não está aplicado.", 409);
  const o = await lerOrcamento(empresaId, orcamentoId);
  if (!o) throw new ErroAjuste("Orçamento não encontrado. Atualize a página.", 404);
  if (o.status !== "RASCUNHO") throw new ErroAjuste(MSG_SO_RASCUNHO, 409);
  if (!a.orcamentoEmAplicado || o.atualizadoEm.getTime() !== a.orcamentoEmAplicado.getTime()) throw new ErroAjuste(MSG_MUDOU_DESDE_AJUSTE, 409);
  const v = await prisma.orcamentoVersao.findFirst({ where: { id: a.versaoAntesId, empresaId, orcamentoId } });
  if (!v) throw new ErroAjuste(MSG_VERSAO_NAO_ENCONTRADA, 404);
  return gravarRetrato(o, v.dados as unknown as RetratoOrcamento, quem, { nome: `Antes de desfazer: ${curto(a.pedido)}`, origem: "RESTAURAR" }, {
    motivoPrecoTabela, evento: { tipo: "AJUSTE_IA_DESFEITO", detalhe: curto(a.pedido, 300) },
    dentro: async (tx) => { await tx.orcamentoIaAjuste.update({ where: { id: a.id }, data: { status: "DESFEITO" } }); },
  });
}

/* ───────── versões ───────── */

export interface VersaoNaTela { id: string; numero: number; nome: string; origem: string; totalGeral: number; criadoEm: string; criadoPor: string | null }

export async function guardarVersao(empresaId: string, orcamentoId: string, nome: string, usuarioId: string) {
  const o = await lerOrcamento(empresaId, orcamentoId);
  if (!o) throw new ErroAjuste("Orçamento não encontrado. Atualize a página.", 404);
  return prisma.$transaction((tx) => criarVersao(tx, o, retratoDe(o), nome, "MANUAL", usuarioId));
}

export async function restaurarVersao(empresaId: string, orcamentoId: string, versaoId: string, quem: QuemAjusta, motivoPrecoTabela?: string | null) {
  const v = await prisma.orcamentoVersao.findFirst({ where: { id: versaoId, empresaId, orcamentoId } });
  if (!v) throw new ErroAjuste(MSG_VERSAO_NAO_ENCONTRADA, 404);
  const o = await lerOrcamento(empresaId, orcamentoId);
  if (!o) throw new ErroAjuste("Orçamento não encontrado. Atualize a página.", 404);
  if (o.status !== "RASCUNHO") throw new ErroAjuste(MSG_SO_RASCUNHO, 409);
  return gravarRetrato(o, v.dados as unknown as RetratoOrcamento, quem, { nome: `Antes de restaurar a versão ${v.numero}`, origem: "RESTAURAR" }, {
    motivoPrecoTabela, evento: { tipo: "VERSAO_RESTAURADA", detalhe: `Versão ${v.numero}: ${curto(v.nome, 200)}` },
  });
}

/** O estado da aba: os ajustes (mais novos primeiro) e as versões */
export async function estadoDosAjustes(empresaId: string, orcamentoId: string) {
  const [o, ajustes, versoes] = await Promise.all([
    prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { atualizadoEm: true, status: true } }),
    prisma.orcamentoIaAjuste.findMany({ where: { empresaId, orcamentoId, status: { not: "DESCARTADO" } }, orderBy: { criadoEm: "desc" } }),
    prisma.orcamentoVersao.findMany({ where: { empresaId, orcamentoId }, orderBy: { numero: "desc" },
      select: { id: true, numero: true, nome: true, origem: true, totalGeral: true, criadoEm: true, criadoPorId: true } }),
  ]);
  const autores = new Map((await prisma.usuario.findMany({
    where: { id: { in: [...new Set(versoes.map((v) => v.criadoPorId).filter((x): x is string => !!x))] }, empresaId }, select: { id: true, nome: true },
  })).map((u) => [u.id, u.nome]));
  // Só o ajuste aplicado mais recente pode ser desfeito
  const ultimoAplicado = ajustes.find((a) => a.status === "APLICADO")?.id;
  return {
    rascunho: o?.status === "RASCUNHO",
    ajustes: ajustes.map((a) => {
      const t = ajusteParaTela(a, o?.atualizadoEm ?? null);
      return { ...t, podeDesfazer: t.podeDesfazer && a.id === ultimoAplicado && o?.status === "RASCUNHO" };
    }),
    versoes: versoes.map((v): VersaoNaTela => ({
      id: v.id, numero: v.numero, nome: v.nome, origem: v.origem, totalGeral: Number(v.totalGeral), criadoEm: v.criadoEm.toISOString(),
      criadoPor: v.criadoPorId ? autores.get(v.criadoPorId) ?? null : null,
    })),
  };
}
