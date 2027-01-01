/**
 * Frivo IA, "Orçamento pela conversa": o Confirmar do cartão. O corpo é o da tela Novo orçamento e vai para a MESMA rota
 * (app/api/orcamentos), que confere empresa, permissão, cliente, local, itens do cadastro e preço de tabela. Valem os
 * campos que a pessoa confirmou no cartão.
 *
 * Os materiais e os metros do serviço são lidos do cadastro aqui, nunca do navegador. O total é refeito com eles: se não
 * for o que o cartão mostrou, nada é gravado. O orçamento nasce em rascunho.
 */
import { z } from "zod";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { chaveDiaCivil } from "@/lib/fuso";
import type { ContextoIA } from "@/lib/ia/base";
import {
  camposDosMetros, faltasDaEntrada, LIMITE_CONDICAO, LIMITE_TEXTO_ORCAR, MAX_ITENS_ORCAR, metrosDoCartao, MSG_TOTAL_MUDOU, planoDoCartao, PRECO_MAX, totaisDoCartao, type EdicaoOrcar,
} from "@/lib/ia/orcar";
import type { FeitoIA } from "@/lib/ia/proposta";
import { MAX_PARCELAS } from "@/lib/financeiro/parcelas";
import { entradaDoPlano, textoDaEntrada } from "@/lib/orcamentos/entrada";
import { issDoOrcamentoNoBanco } from "@/lib/orcamentos/iss-orcamento-server";
import { materiaisPadraoDoServico, metrosPadraoDoServico } from "@/lib/orcamentos/materiais-server";
import { padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { descricaoDoCatalogo, SEPARADOR_DESCRICAO_ITEM } from "@/lib/orcamentos/proposta";
import { lerPlano } from "@/lib/orcamentos/venda";
import { formatarMoeda } from "@/lib/utils";
import { POST as criarOrcamento } from "@/app/api/orcamentos/route";

const id = z.string().min(1).max(100);
const condicao = z.string().trim().max(LIMITE_CONDICAO);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Os campos do cartão. O que cada um pode ser quem diz é a rota da tela; aqui, o formato e o preço preenchido */
export const edicaoOrcarSchema: z.ZodType<EdicaoOrcar> = z.object({
  unidadeId: id.nullable(),
  itens: z.array(z.object({
    chave: id.optional(), tipo: z.enum(["SERVICO", "PRODUTO"]), catalogoId: id.nullable(), descricao: z.string().trim().min(1).max(200), quantidade: z.number().positive().max(9999), preco: z.number().positive().max(PRECO_MAX),
    metros: z.number().nonnegative().max(9999).nullable(), nota: z.string().trim().max(200),
  }).strict()).min(1).max(MAX_ITENS_ORCAR),
  prazo: condicao, garantiaServico: condicao, garantiaPecas: condicao, validade: dia.nullable(), descricao: z.string().trim().max(LIMITE_TEXTO_ORCAR),
  entrada: z.object({ tipo: z.enum(["VALOR", "PERCENTUAL"]), valor: z.number().positive().max(PRECO_MAX), vencimento: dia, parcelas: z.number().int().min(1).max(MAX_PARCELAS - 1), primeiro: dia }).strict().nullable().optional(),
  motivoTabela: z.string().trim().max(300), total: z.number().nonnegative(),
}).strict();

type Resultado = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string> }

export async function executarOrcar(dados: Record<string, any>, doCartao: EdicaoOrcar | undefined, ctx: ContextoIA, a: Ajuda): Promise<Resultado> {
  const edicao: EdicaoOrcar | undefined = doCartao ?? dados.edicao;
  if (!edicao) return { ok: false, erro: "Informe o preço de cada item antes de confirmar.", status: 400 };
  const { empresaId } = ctx, clienteId = clienteDaEscolha(String(dados.escolha));
  const doTipo = (tipo: "SERVICO" | "PRODUTO") => edicao.itens.flatMap((i) => (i.tipo === tipo && i.catalogoId ? [i.catalogoId] : []));
  const select = { id: true, nome: true, descricao: true } as const;
  const [servicos, produtos, padroes, iss] = await Promise.all([
    prisma.servico.findMany({ where: { empresaId, ativo: true, id: { in: doTipo("SERVICO") } }, select }),
    prisma.produto.findMany({ where: { empresaId, ativo: true, id: { in: doTipo("PRODUTO") } }, select }),
    padroesOrcamento(empresaId), issDoOrcamentoNoBanco(empresaId, { clienteId: clienteId ?? "", unidadeId: edicao.unidadeId }),
  ]);
  const cadastro = new Map([...servicos, ...produtos].map((c) => [c.id, c]));
  const itens = await Promise.all(edicao.itens.map(async (i) => {
    const c = i.catalogoId ? cadastro.get(i.catalogoId) : null;
    if (i.catalogoId && !c) return null;
    const [materiais, kit] = c && i.tipo === "SERVICO" ? await Promise.all([materiaisPadraoDoServico(empresaId, c.id, clienteId), metrosPadraoDoServico(empresaId, c.id)]) : [null, null];
    return { ...i, nome: c ? descricaoDoCatalogo(c.nome, c.descricao) : i.descricao, materiais: materiais ?? [], metros: metrosDoCartao(kit, i.metros) };
  }));
  if (itens.some((i) => !i)) return { ok: false, erro: "Um item saiu do cadastro depois que o cartão foi preparado. Peça o orçamento de novo.", status: 409 };
  const validos = itens.map((i) => i!);
  if (totaisDoCartao(validos, padroes.cobrancaMateriais, iss.aliquota).totalGeral !== edicao.total) return { ok: false, erro: MSG_TOTAL_MUDOU, status: 409 };

  const faltas = Object.values(faltasDaEntrada(edicao.entrada, edicao.total) ?? {});
  if (faltas.length) return { ok: false, erro: faltas[0], status: 400 };
  const plano = planoDoCartao(edicao.entrada, edicao.total);

  const linha = (i: (typeof validos)[number]) => ({
    catalogoId: i.catalogoId, descricao: i.nome, quantidade: i.quantidade, valorUnitario: i.preco, observacao: i.nota || null,
    ...(i.materiais.length && { materiais: i.materiais, ...camposDosMetros(i.metros, i.quantidade) }),
  });
  const r = await criarOrcamento(a.pedido("/api/orcamentos", "POST", {
    clienteId: dados.escolha, unidadeId: edicao.unidadeId, servicos: validos.filter((i) => i.tipo === "SERVICO").map(linha), produtos: validos.filter((i) => i.tipo === "PRODUTO").map(linha),
    prazoExecucao: edicao.prazo || null, garantiaServico: edicao.garantiaServico || null, garantiaPecas: edicao.garantiaPecas || null, validadeEm: edicao.validade, descricao: edicao.descricao || null,
    // O mesmo plano que a tela Novo orçamento grava; sem entrada, nada vai
    ...(plano.length > 0 && { parcelas: plano.length - 1, parcelasPlano: plano }),
    ...(edicao.motivoTabela && { motivoPrecoTabela: edicao.motivoTabela }),
  }));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const o = await r.json() as { id: string; codigo: string; totalGeral: unknown };
  const feito: FeitoIA = { texto: `${o.codigo} de ${formatarMoeda(Number(o.totalGeral))} para ${dados.nome}, em rascunho.`, href: `/orcamentos/${o.id}` };
  // Daqui em diante o orçamento existe: o resumo que falhar não volta como erro (o Confirmar de novo criaria outro)
  if (doCartao) {
    try { feito.linhas = await oQueFicou(o.id, String(dados.nome), empresaId); } catch (e) {
      console.error("[frivo-ia] o orçamento foi criado, mas o resumo do cartão falhou:", e);
      feito.linhas = ["O resumo não carregou. Confira no orçamento."];
    }
  }
  return { ok: true, feito, registro: o.id };
}

/** Memória da empresa: o produto do cadastro com que a pessoa confirmou o nome dito (undefined: o item saiu, ou virou serviço) */
export function produtoConfirmado(dados: Record<string, any>, doCartao: EdicaoOrcar | undefined, dito: string | null): string | null | undefined {
  const edicao: EdicaoOrcar | undefined = doCartao ?? dados.edicao, chave = Object.entries(dados.ditos ?? {}).find(([, d]) => d === dito)?.[0];
  const i = chave && edicao?.itens.find((x) => x.chave === chave);
  return i && (i.tipo === "PRODUTO" || !i.catalogoId) ? i.catalogoId : undefined;
}

/** O que ficou gravado, relido do banco: as linhas do cartão depois do Confirmar */
async function oQueFicou(orcamentoId: string, cliente: string, empresaId: string): Promise<string[]> {
  const linhas = { orderBy: { ordem: "asc" as const }, select: { descricao: true, quantidade: true, valorTotal: true } };
  const o = await prisma.orcamento.findFirstOrThrow({
    where: { id: orcamentoId, empresaId },
    select: {
      totalGeral: true, parcelasPlano: true, prazoExecucao: true, garantiaServico: true, validadeEm: true, unidade: { select: { nome: true } },
      servicos: linhas, produtos: linhas,
    },
  });
  const plano = lerPlano(o.parcelasPlano);
  const itens = [...o.servicos, ...o.produtos].map((x) => {
    const quantidade = Number(x.quantidade);
    return `${quantidade === 1 ? "" : `${quantidade.toLocaleString("pt-BR")} x `}${x.descricao.split(SEPARADOR_DESCRICAO_ITEM)[0]}: ${formatarMoeda(Number(x.valorTotal))}`;
  });
  return [
    `Cliente: ${cliente}`,
    ...(o.unidade ? [`Local: ${o.unidade.nome}`] : []),
    ...(itens.length > 6 ? [...itens.slice(0, 5), `E mais ${itens.length - 5} itens`] : itens),
    `Total: ${formatarMoeda(Number(o.totalGeral))}`,
    ...(plano && entradaDoPlano(plano) ? [`Pagamento: ${textoDaEntrada(plano)}`] : []),
    ...(o.prazoExecucao ? [`Prazo de execução: ${o.prazoExecucao}`] : []),
    ...(o.garantiaServico ? [`Garantia dos serviços: ${o.garantiaServico}`] : []),
    ...(o.validadeEm ? [`Validade: ${chaveDiaCivil(o.validadeEm).split("-").reverse().join("/")}`] : []),
  ];
}
