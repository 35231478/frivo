/**
 * As versões do orçamento para toda empresa, com ou sem o módulo Frivo IA: guardar, listar, comparar e restaurar. O retrato,
 * a conta e o restaurar são os mesmos do ajuste pela conversa (lib/ia/orcamento/ajuste-server): uma regra só. Nada aqui
 * chama a IA. O orçamento que volta a rascunho depois de enviado guarda sozinho a versão que o cliente recebeu.
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { round2 } from "@/lib/arredondar";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroIA } from "@/lib/ia/assistente";
import { ErroAjuste, MSG_VERSAO_NAO_ENCONTRADA, criarVersao, lerOrcamento, retratoDe, valoresDe, type VersaoNaTela } from "@/lib/ia/orcamento/ajuste-server";
import type { RetratoOrcamento } from "@/lib/ia/orcamento/ajuste";
import { compararVersoes, type Comparacao, type LadoDaVersao, type LinhaDaVersao } from "@/lib/orcamentos/comparar-versoes";
import { equipamentosDasLinhas, listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";
import { nomesDosEquipamentos } from "@/lib/orcamentos/equipamentos-do-item-server";
import { lerDescontosPorPavimento, repartirPorPavimento } from "@/lib/orcamentos/desconto-pavimento";
import { formatarData } from "@/lib/utils";

export type PortaVersoes = { erro: NextResponse } | { erro?: undefined; empresaId: string; usuarioId: string; permissoes?: unknown; role?: string };

/** Sessão, permissão de Orçamentos, "Ver só os próprios" e o orçamento da empresa da sessão. Sem o módulo Frivo IA */
export async function portaVersoes(id: string, acao: "visualizar" | "editar"): Promise<PortaVersoes> {
  const guard = await exigirPermissao("orcamentos", acao);
  if (guard.erro) return { erro: guard.resposta };
  const u = guard.session.user!;
  const fora = await escopoBarra("orcamento", id);
  if (fora) return { erro: fora };
  const o = await prisma.orcamento.findFirst({ where: { id, empresaId: u.empresaId }, select: { status: true } });
  if (!o) return { erro: NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 }) };
  if (acao === "editar" && o.status === "CANCELADO") return { erro: NextResponse.json({ erro: "Orçamento cancelado. Reabra para guardar ou restaurar versões." }, { status: 409 }) };
  return { empresaId: u.empresaId, usuarioId: u.id, permissoes: u.permissoes, role: u.role };
}

export function erroDasVersoes(e: unknown, onde: string): NextResponse {
  if (e instanceof ErroAjuste) return NextResponse.json({ erro: e.message, ...(e.precoTabela && { precoTabela: true }) }, { status: e.status });
  if (e instanceof ErroIA) return NextResponse.json({ erro: e.message }, { status: e.status });
  console.error(`[orcamento-versoes] ${onde}:`, e);
  return NextResponse.json({ erro: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
}

export async function versoesDoOrcamento(empresaId: string, orcamentoId: string): Promise<{ rascunho: boolean; versoes: VersaoNaTela[] }> {
  const [o, versoes] = await Promise.all([
    prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { status: true } }),
    prisma.orcamentoVersao.findMany({ where: { empresaId, orcamentoId }, orderBy: { numero: "desc" },
      select: { id: true, numero: true, nome: true, origem: true, totalGeral: true, criadoEm: true, criadoPorId: true } }),
  ]);
  const autores = new Map((await prisma.usuario.findMany({
    where: { id: { in: [...new Set(versoes.flatMap((v) => v.criadoPorId ?? []))] }, empresaId }, select: { id: true, nome: true },
  })).map((u) => [u.id, u.nome]));
  return {
    rascunho: o?.status === "RASCUNHO",
    versoes: versoes.map((v) => ({
      id: v.id, numero: v.numero, nome: v.nome, origem: v.origem, totalGeral: Number(v.totalGeral), criadoEm: v.criadoEm.toISOString(),
      criadoPor: v.criadoPorId ? autores.get(v.criadoPorId) ?? null : null,
    })),
  };
}

type Lido = NonNullable<Awaited<ReturnType<typeof lerOrcamento>>>;
const n = (v: unknown) => Number(v ?? 0) || 0;

/** O que a tela mostra de um retrato, com a conta do salvar. Só preço de venda: o custo dos materiais não sai daqui */
export function ladoDaVersao(r: RetratoOrcamento, o: Lido, equipamentos: ReadonlyMap<string, string> = new Map()): LadoDaVersao {
  const v = valoresDe(r, o), t = v.totais;
  type Gravada = { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; observacao?: string | null; servicoId?: string | null; produtoId?: string | null; pavimento?: string | null; ambiente?: string | null; equipamentoIds?: string[] };
  const linha = (tipo: LinhaDaVersao["tipo"]) => (l: Gravada): LinhaDaVersao => ({
    tipo, catalogoId: l.servicoId ?? l.produtoId ?? null, descricao: l.descricao, quantidade: n(l.quantidade), valorUnitario: n(l.valorUnitario), valorTotal: n(l.valorTotal),
    observacao: l.observacao ?? null, grupo: [l.pavimento, l.ambiente].filter(Boolean).join(" · ") || null,
    equipamentos: listaDeNomes((l.equipamentoIds ?? []).map((id) => equipamentos.get(id) ?? "Equipamento excluído"), Infinity) || null,
  });
  // O desconto de cada pavimento numa linha própria: passar o desconto de um pavimento para outro é diferença, com a mesma soma
  const porPavimento = lerDescontosPorPavimento(r.descontosPavimento);
  const partes = porPavimento ? repartirPorPavimento(porPavimento, v.servicos, [...v.produtos, ...v.pecas]).partes : [];
  const dosPavimentos = round2(partes.reduce((soma, p) => soma + p.valor, 0));
  return {
    linhas: [...v.servicos.map(linha("SERVICO")), ...[...v.produtos, ...v.pecas].map(linha("PRODUTO"))],
    resumo: [
      { rotulo: "Serviços", valor: t.subtotalServicos }, { rotulo: "Produtos", valor: t.subtotalProdutos }, ...partes.map((p) => ({ rotulo: `Desconto · ${p.pavimento}`, valor: -p.valor })), { rotulo: "Desconto", valor: -round2(t.descontoTotal - dosPavimentos) },
      { rotulo: "ISS", valor: t.valorIss }, { rotulo: "Frete e despesas", valor: t.totalDespesas },
    ].map((x) => ({ ...x, valor: x.valor || 0 })),
    total: t.totalGeral,
  };
}

/** `de` e `para`: o id da versão, ou "atual" para o orçamento de agora */
export async function compararDoOrcamento(empresaId: string, orcamentoId: string, de: string, para: string): Promise<Comparacao> {
  const o = await lerOrcamento(empresaId, orcamentoId);
  if (!o) throw new ErroAjuste("Orçamento não encontrado. Atualize a página.", 404);
  const lado = async (qual: string) => {
    const comNomes = async (r: RetratoOrcamento) => ladoDaVersao(r, o, await nomesDosEquipamentos(prisma, empresaId, equipamentosDasLinhas([...r.servicos, ...r.produtos])));
    if (qual === "atual") return comNomes(retratoDe(o));
    const v = await prisma.orcamentoVersao.findFirst({ where: { id: qual, empresaId, orcamentoId }, select: { dados: true } });
    if (!v) throw new ErroAjuste(MSG_VERSAO_NAO_ENCONTRADA, 404);
    return comNomes(v.dados as unknown as RetratoOrcamento);
  };
  const [a, b] = await Promise.all([lado(de), lado(para)]);
  return compararVersoes(a, b);
}

/**
 * O orçamento já enviado volta a rascunho (Reabrir, editar o enviado ou o cliente que pediu ajuste): guarda a versão que o
 * cliente recebeu, antes de qualquer mudança. Igual à última guardada, não repete. Roda dentro da transação de quem chama.
 */
export async function guardarAntesDeReabrir(tx: Prisma.TransactionClient, p: { empresaId: string; orcamentoId: string; usuarioId: string | null }) {
  // Dois pedidos ao mesmo tempo: o segundo espera e já encontra o rascunho
  await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${p.orcamentoId} AND empresa_id = ${p.empresaId} FOR UPDATE`;
  const o = await lerOrcamento(p.empresaId, p.orcamentoId, tx);
  if (!o || o.tipo !== "COMUM" || (o.status !== "ENVIADO" && o.status !== "REPROVADO")) return null;
  const retrato = retratoDe(o);
  const ultima = await tx.orcamentoVersao.findFirst({ where: { orcamentoId: o.id, empresaId: p.empresaId }, orderBy: { numero: "desc" }, select: { dados: true } });
  if (ultima) {
    const guardado = ultima.dados as unknown as RetratoOrcamento;
    // Aqui basta saber se mudou: o próprio id faz as vezes do nome
    const ids = new Map(equipamentosDasLinhas([guardado, retrato].flatMap((r) => [...r.servicos, ...r.produtos])).map((id) => [id, id]));
    const c = compararVersoes(ladoDaVersao(guardado, o, ids), ladoDaVersao(retrato, o, ids));
    if (!c.diferencas && c.totalDe === c.totalPara) return null;
  }
  return criarVersao(tx, o, retrato, o.enviadoEm ? `Enviada em ${formatarData(o.enviadoEm)}` : "Antes de reabrir", "REABRIR", p.usuarioId);
}
