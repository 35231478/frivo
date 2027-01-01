/**
 * Frivo IA: pedir a compra da peça que falta. NADA é gravado aqui: a ferramenta monta o cartão, e o Confirmar grava pela
 * rota da tela (app/api/ia/acoes/executar-compra › POST /api/pedidos-compra).
 *
 * - O que falta na OS é a conta do "Solicitar compra" da OS (lib/compras/faltantes-os-server): previsto, menos o separado
 *   e o usado, menos o saldo, menos o que já está em pedido aberto.
 * - A quantidade é a dita ou a que falta. Sem uma nem outra, pergunta. Duas peças ou duas OS que servem: pergunta.
 * - Peça fora do cadastro entra só com a descrição, como na tela, e o cartão diz.
 * - O fornecedor não recebe nada: o envio é na tela do pedido.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { MOTIVO_AVULSO_PADRAO, pedidoEncerrado } from "@/lib/compras/pedido";
import { faltantesDaOs } from "@/lib/compras/faltantes-os-server";
import { formatarQtd } from "@/lib/estoque/regras";
import { siglaNaTela } from "@/lib/estoque/unidades-medida";
import { chaveDiaBR } from "@/lib/fuso";
import { acharPeca } from "@/lib/ia/achar-peca";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharOs, linhaDaOs, registroDaOs, semOs, type OsAchada } from "@/lib/ia/achar-visita-server";
import { diaBR, ehTecnico, escopoOs, nomeCli, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { normalizarFala } from "@/lib/ia/contar";
import { acharOsDoFechamento } from "@/lib/ia/fechar-os-server";
import { naUnidadeDoCadastro } from "@/lib/ia/fechar-os-unidade";
import { nivelBloqueia, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { acharFornecedor } from "@/lib/ia/ferramentas-contas";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { temModulo } from "@/lib/modulos/servidor";
import { compraFaltantesLigada } from "@/lib/orcamentos/compra-faltantes-server";
import type { Faltante } from "@/lib/orcamentos/compra-faltantes";
import { formatarMoeda } from "@/lib/utils";

/** O cartão tem 12 linhas: cabem 7 itens com a OS, o prazo, o fornecedor e a observação */
const MAX_ITENS = 7;
const MAX_OPCOES = 6;
const MSG_MAIS_ITENS = `O cartão leva até ${MAX_ITENS} itens. Peça o resto em outro pedido.`;

const entradaCompra = z.object({
  os: textoCurto(120).optional(),
  cliente: textoCurto(120).optional(),
  faltantes: z.boolean().optional(),
  itens: z.array(z.object({
    peca: textoCurto(200), quantidade: z.number().positive().max(999_999).optional(), unidade: textoCurto(20).optional(),
    valor: z.number().positive().max(9_999_999).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Valor com até 2 casas").optional(),
  }).strict()).max(20).optional(),
  fornecedor: textoCurto(120).optional(),
  prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD").optional(),
  observacao: textoCurto(300).optional(),
}).strict();
type Entrada = z.infer<typeof entradaCompra>;

/** O item como vai para a rota, com o que o Confirmar confere de novo */
export interface ItemDaCompra { produtoId: string | null; descricao: string; quantidade: number; unidade: string; valorEstimado?: number; /** A quantidade veio da falta, e não da pessoa */ daFalta?: true }

/* ───────── a OS ───────── */

const ehNumero = (s: string) => /^(?:os|o\.? ?s\.?|ordem)?[\s-]*(?:\d{4}-)?\d+$/i.test(s.trim());
const ROTULO_OS = { numero: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, atividades: { select: { titulo: true } } } as const;

async function osDaCompra(i: Entrada, ctx: ContextoIA): Promise<{ os: OsAchada | null } | Pendencia> {
  if (!i.os && !i.cliente) return { os: null };
  if (i.os && ehNumero(i.os)) {
    const numero = /\d+$/.exec(i.os.trim())![0];
    const os = await acharOs(numero, ctx);
    if (!os) return semOs(i.os);
    if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
    return { os };
  }
  if (i.cliente) return acharOsDoFechamento({ cliente: i.cliente, ...(i.os && { qual: i.os }) }, ctx);
  // "A UTI", "a sala 5", "a secretaria da escola": pelo que está escrito na OS aberta. Sem corte: a segunda parecida precisa aparecer
  const abertas = await prisma.ordemServico.findMany({
    where: { empresaId: ctx.empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, AND: [escopoOs(ctx)] }, orderBy: { criadoEm: "desc" }, select: ROTULO_OS,
  });
  const achadas = citados(normalizarFala(i.os!), abertas, (o) => [[o.descricao, o.unidade?.nome, ...o.atividades.map((a) => a.titulo), o.cliente.nome, o.cliente.nomeFantasia].filter(Boolean).map((x) => normalizarFala(x!)).join(" ")]);
  if (!achadas.length) return { erro: `Nenhuma OS aberta com "${t(i.os, 60)}".` };
  if (achadas.length > 1) return { escolher: "OS", opcoes: achadas.slice(0, MAX_OPCOES).map((o) => `${o.numero}, ${nomeCli(o.cliente)}: ${t(o.descricao, 60)}`) };
  const os = await acharOs(achadas[0].numero, ctx);
  return os ? { os } : semOs(achadas[0].numero);
}

/* ───────── os itens ───────── */

const qtd = (n: number, un: string) => `${formatarQtd(n)} ${siglaNaTela(un)}`;
const LER_PRODUTO = { id: true, nome: true, unidade: true, controlaEstoque: true, saldo: true } as const;
type Produto = { id: string; nome: string; unidade: string; controlaEstoque: boolean; saldo: unknown };

/** "Falta motor, pede": entre dois do cadastro, o que falta na OS; senão, o que está previsto nela */
function daOs(achados: Produto[], faltam: Faltante[], previstos: Set<string>): Produto[] {
  const falta = achados.filter((p) => faltam.some((f) => f.produtoId === p.id && f.aSolicitar > 0));
  if (falta.length) return falta;
  const prevista = achados.filter((p) => previstos.has(p.id));
  return prevista.length ? prevista : achados;
}

/** O rolo de fita e a lata de solda são a unidade do cadastro; a caixa com 100 não é */
const POR_UNIDADE = /^(?:rolos?|latas?)$/i;

interface Itens { itens: ItemDaCompra[]; avisos: string[] }
async function itensDaCompra(i: Entrada, os: OsAchada | null, ctx: ContextoIA): Promise<Itens | Pendencia> {
  const itens: ItemDaCompra[] = [], foraDoCadastro: string[] = [], emEstoque: string[] = [];
  const contaFalta = !!os && await compraFaltantesLigada(ctx.empresaId);
  const faltam = contaFalta ? (await faltantesDaOs(ctx.empresaId, os!.id)) ?? [] : [];
  const pedidosDe = (f: Faltante) => f.pedidos.map((p) => p.numero).join(", ");
  const incluir = (x: ItemDaCompra) => { itens.push(x); };

  if (i.faltantes && !i.itens?.length) {
    if (!os) return { faltando: "de qual OS é a peça que falta" };
    if (!contaFalta) return { faltando: `a peça a comprar: o módulo Estoque está desligado, e o que falta na ${os.numero} não é calculado` };
    for (const f of faltam) if (f.aSolicitar > 0) incluir({ produtoId: f.produtoId, descricao: f.descricao, quantidade: f.aSolicitar, unidade: f.unidade, daFalta: true });
    if (!itens.length) {
      const pedidas = faltam.filter((f) => f.solicitado > 0);
      if (pedidas.length) return { erro: `O que falta na ${os.numero} já está pedido: ${pedidas.slice(0, 4).map((f) => `${f.descricao} (${pedidosDe(f)})`).join(", ")}.` };
      return { faltando: `a peça a comprar: nenhum material previsto está em falta na ${os.numero}` };
    }
  }
  if (!i.faltantes && !i.itens?.length) return { faltando: "a peça a comprar" };

  const catalogo: Produto[] = i.itens?.length ? await prisma.produto.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: LER_PRODUTO }) : [];
  const previstos = new Set(os && i.itens?.length ? (await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id, produtoId: { not: null } }, select: { produtoId: true } })).map((x) => x.produtoId!) : []);
  let antes: string | undefined;
  for (const dito of i.itens ?? []) {
    const todos = acharPeca(dito.peca, catalogo, antes), achados = todos.length > 1 && os ? daOs(todos, faltam, previstos) : todos;
    if (achados.length > 1) return { escolher: `peça para "${t(dito.peca, 60)}"`, opcoes: achados.slice(0, MAX_OPCOES).map((p) => p.nome) };
    const valor = dito.valor ? { valorEstimado: dito.valor } : {};
    const p = achados[0];
    antes = p ? p.nome : antes;
    if (!p) {
      if (!dito.quantidade) return { faltando: `a quantidade de "${t(dito.peca, 60)}"` };
      foraDoCadastro.push(t(dito.peca, 60)!);
      incluir({ produtoId: null, descricao: dito.peca.charAt(0).toUpperCase() + dito.peca.slice(1), quantidade: dito.quantidade, unidade: t(dito.unidade, 20)?.replace(/^(?:quilos?|kilos?)$/i, "kg").replace(/^metros?$/i, "m") ?? "un", ...valor });
      continue;
    }
    if (itens.some((x) => x.produtoId === p.id)) return { faltando: `a quantidade de ${p.nome}, dito mais de uma vez` };
    const f = faltam.find((x) => x.produtoId === p.id);
    let quantidade = dito.quantidade === undefined ? null : naUnidadeDoCadastro(dito.quantidade, POR_UNIDADE.test(dito.unidade ?? "") && p.unidade === "un" ? undefined : dito.unidade, p.unidade);
    if (dito.quantidade !== undefined && quantidade === null) return { faltando: `a quantidade de ${p.nome} em ${siglaNaTela(p.unidade)}, a unidade do cadastro` };
    let daFalta = false;
    if (quantidade === null && f && f.aSolicitar > 0) { quantidade = f.aSolicitar; daFalta = true; }
    if (quantidade === null) {
      if (f && f.solicitado > 0) return { erro: `${p.nome} já está pedido para a ${os!.numero}: ${pedidosDe(f)}. Para pedir mais, informe a quantidade.` };
      return { faltando: `a quantidade de ${p.nome}${p.controlaEstoque && Number(p.saldo) > 0 && podeCtx(ctx, "estoque", "visualizar") ? ` (em estoque: ${qtd(Number(p.saldo), p.unidade)})` : ""}` };
    }
    if (p.controlaEstoque && !f?.falta && Number(p.saldo) >= quantidade && podeCtx(ctx, "estoque", "visualizar")) emEstoque.push(`${p.nome}, ${qtd(Number(p.saldo), p.unidade)}`);
    incluir({ produtoId: p.id, descricao: p.nome, quantidade, unidade: p.unidade, ...valor, ...(daFalta && { daFalta: true as const }) });
  }
  if (itens.length > MAX_ITENS) return { erro: i.itens?.length ? MSG_MAIS_ITENS : `A ${os!.numero} tem ${itens.length} itens em falta, e o cartão leva até ${MAX_ITENS}. O pedido completo é em Solicitar compra, na tela da OS.` };

  const ids = itens.flatMap((x) => x.produtoId ?? []);
  const abertos = ids.length ? (await prisma.pedidoCompraInterno.findMany({
    where: { empresaId: ctx.empresaId, itens: { some: { produtoId: { in: ids } } }, status: { notIn: ["CONCLUIDO", "CANCELADO", "ENTREGUE"] } },
    orderBy: { criadoEm: "desc" }, take: 5, select: { numero: true, status: true, itens: { where: { produtoId: { in: ids } }, select: { descricao: true } } },
  })).filter((p) => !pedidoEncerrado(p.status)) : [];
  return {
    itens,
    avisos: [
      ...(foraDoCadastro.length ? [`Fora do cadastro de produtos, entra só a descrição: ${foraDoCadastro.join(", ")}.`] : []),
      ...(emEstoque.length ? [`Há saldo em estoque: ${emEstoque.slice(0, 3).join("; ")}.`] : []),
      ...(abertos.length ? [`Já em pedido aberto: ${abertos.slice(0, 3).map((p) => `${p.itens.map((x) => x.descricao).slice(0, 2).join(", ")} (${p.numero})`).join("; ")}.`] : []),
    ].map((a) => t(a, 290)!),
  };
}

/* ───────── o cartão ───────── */

async function prepararCompra(i: Entrada, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  if (ehTecnico(ctx)) return { erro: "O perfil de técnico não faz pedido de compra." };
  if (!(await temModulo(ctx.empresaId, "compras"))) return { erro: "O módulo Compras está desligado na empresa." };
  const achada = await osDaCompra(i, ctx);
  if (!("os" in achada)) return achada;
  const { os } = achada;
  const r = await itensDaCompra(i, os, ctx);
  if (!("itens" in r)) return r;
  if (!os && !podeCtx(ctx, "compras", "gerenciar")) return { erro: "O perfil só faz pedido de compra de uma OS. Informe a OS." };
  const hoje = chaveDiaBR(ctx.agora ?? new Date());
  if (i.prazo && i.prazo < hoje) return { faltando: `o prazo: ${diaBR(i.prazo)} já passou` };

  let fornecedor: { id: string; nome: string } | null = null;
  const avisos = [...r.avisos];
  if (i.fornecedor) {
    const achados = await acharFornecedor(i.fornecedor, ctx);
    if (achados.length > 1) return { escolher: "fornecedor", opcoes: achados.slice(0, MAX_OPCOES).map((f) => f.nome) };
    fornecedor = achados[0] ?? null;
    if (!fornecedor) avisos.push(`"${t(i.fornecedor, 60)}" não está nos fornecedores: o pedido vai com o fornecedor a definir.`);
  }
  const { itens } = r, comValor = itens.every((x) => x.valorEstimado);
  return selar(ctx, "pedir_compra", {
    ordemServicoId: os?.id ?? null, itens,
    corpo: { ...(fornecedor && { fornecedorId: fornecedor.id }), ...(i.prazo && { prazoNecessario: i.prazo }), ...(i.observacao && { observacao: i.observacao }), ...(!os && { motivo: MOTIVO_AVULSO_PADRAO }) },
  }, "Pedido de compra", [
    // A ordem dos campos é a de Solicitar compra
    os ? linhaDaOs(os) : `Motivo: ${MOTIVO_AVULSO_PADRAO}`,
    ...itens.map((x, k) => `Item${itens.length > 1 ? ` ${k + 1}` : ""}: ${t(x.descricao, 160)}, ${qtd(x.quantidade, x.unidade)}${x.valorEstimado ? `, ${formatarMoeda(x.valorEstimado)} cada ${siglaNaTela(x.unidade)}` : ""}`),
    ...(comValor ? [`Valor estimado: ${formatarMoeda(itens.reduce((s, x) => s + Math.round(x.valorEstimado! * x.quantidade * 100), 0) / 100)}`] : []),
    `Prazo necessário: ${i.prazo ? diaBR(i.prazo) : "não informado"}`,
    `Fornecedor: ${fornecedor?.nome ?? "a definir"}`,
    ...(i.observacao ? [`Observação: ${i.observacao}`] : []),
  ], [...avisos, "O fornecedor não é avisado agora: o envio é na tela do pedido."].slice(-4), os ? registroDaOs(os) : undefined);
}

/* ───────── a ferramenta ───────── */

const texto = (description: string) => ({ type: "string", description });
export const FERRAMENTAS_COMPRA: Ferramenta[] = [
  {
    nome: "preparar_compra",
    descricao: "Prepara o pedido de compra de peça ou material, para uma OS ou para o estoque. Peça já comprada é despesa. Só PREPARA: a pessoa confirma no cartão.",
    entrada: entradaCompra,
    schema: {
      type: "object", additionalProperties: false, required: [], properties: {
        os: texto("A OS: o número, ou como a pessoa disse (\"a UTI\", \"a sala 5\")"), cliente: texto("O cliente da OS, do jeito que a pessoa disse"),
        faltantes: { type: "boolean", description: "true quando pediu \"o que falta\", sem dizer a peça" },
        itens: {
          type: "array", items: {
            type: "object", additionalProperties: false, required: ["peca"], properties: {
              peca: texto("Como a pessoa disse, com a medida"), quantidade: { type: "number", description: "Só se a pessoa disse" }, unidade: texto("m, kg, rolo…"), valor: { type: "number", description: "De cada unidade, só se a pessoa disse" },
            },
          },
        },
        fornecedor: texto("Só se a pessoa disse"), prazo: texto("Até quando precisa, AAAA-MM-DD"), observacao: texto("Recado do pedido, só se a pessoa disse"),
      },
    },
    exige: REQUISITOS_ACAO.pedir_compra.exige, exigeUma: REQUISITOS_ACAO.pedir_compra.exigeUma,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "pedir_compra")) ?? prepararCompra(i, ctx),
  },
];
