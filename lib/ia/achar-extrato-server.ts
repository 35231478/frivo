/**
 * Frivo IA, tarefas pelo chat (grupo 4): achar a LINHA DO BANCO de que a pessoa fala ("a linha de 1250 do extrato").
 * As pendentes vêm da mesma consulta da tela Conciliações pendentes, com o par que o Frivo achou e a sugestão de
 * lançamento. Só a empresa da sessão; o lançamento de folha entra sem nome para quem não tem a permissão Folha.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { diaBR, lista, t, type ContextoIA, type ListaIA } from "@/lib/ia/base";
import type { Pendencia } from "@/lib/ia/achar-conta-server";
import { conciliacaoDaConta, resumoConciliacaoDasContas } from "@/lib/financeiro/conciliacao-server";
import { ehAberto, linhaDaTela, somarDias, type CandidatoFrivo, type LinhaBanco, type SugestaoLancamento } from "@/lib/financeiro/conciliacao";
import { recusaFolhaDoExtrato, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

/** Até onde a busca olha para trás */
const DIAS = 365;
const MAX_OPCOES = 6;
const cent = (n: number) => Math.round(n * 100);

export interface ContaExtrato { id: string; nome: string }
export interface LinhaAchada { conta: ContaExtrato; linha: LinhaBanco; par: CandidatoFrivo | null; sugestao: SugestaoLancamento | null }

export const hrefExtrato = (contaId: string) => `/financeiro/contas-financeiras/${contaId}?aba=pendentes`;
export const hrefMovimentacoes = (contaId: string) => `/financeiro/contas-financeiras/${contaId}?aba=movimentacoes`;

/** "saída de R$ 1.250,00 em 11/12/2026, PIX ENVIADO" */
export const rotuloLinha = (l: Pick<LinhaBanco, "valor" | "dia" | "descricao">) =>
  `${l.valor > 0 ? "entrada" : "saída"} de ${formatarMoeda(Math.abs(l.valor))} em ${diaBR(l.dia)}, ${t(l.descricao, 60)}`;

/** "CP-12, Enel Energia, R$ 640,00, vence 15/12/2026" (a transferência não tem número; a folha oculta, nem nome) */
export const rotuloPar = (c: CandidatoFrivo) =>
  [c.numero, t(c.nome || c.descricao, 60), formatarMoeda(c.valor), `${ehAberto(c) ? "vence" : "em"} ${diaBR(c.dia)}`].filter(Boolean).join(", ");

const hojeDe = (ctx: ContextoIA) => chaveDiaBR(ctx.agora ?? new Date());

export async function linhasPendentes(ctx: ContextoIA, conta?: ContaExtrato): Promise<LinhaAchada[]> {
  const hoje = hojeDe(ctx);
  const resumo = await resumoConciliacaoDasContas(ctx.empresaId);
  const comPendencia = [...resumo].filter(([id, r]) => r.pendencias > 0 && (!conta || id === conta.id)).map(([id]) => id);
  if (!comPendencia.length) return [];
  const contas = await prisma.contaBancaria.findMany({ where: { empresaId: ctx.empresaId, ativo: true, id: { in: comPendencia } }, orderBy: [{ padrao: "desc" }, { nome: "asc" }], select: { id: true, nome: true } });
  const telas = await Promise.all(contas.map((c) => conciliacaoDaConta(ctx.empresaId, c.id, { de: somarDias(hoje, -DIAS), ate: hoje }, prisma, semFolhaPara(ctx))));
  return telas.flatMap((x, i) => x.pares.map(({ linha, par }) => ({ conta: contas[i], linha, par, sugestao: x.sugestoes[linha.id] ?? null })));
}

export function listaDoExtrato(titulo: string, linhas: LinhaAchada[]): ListaIA {
  const uma = new Set(linhas.map((l) => l.conta.id)).size === 1;
  return lista(titulo, uma ? hrefExtrato(linhas[0].conta.id) : "/financeiro/contas-financeiras", linhas.length, linhas.map((l) => ({
    rotulo: t(l.linha.descricao, 80) || "Lançamento do banco", valor: Math.abs(l.linha.valor), href: hrefExtrato(l.conta.id),
    detalhe: [l.linha.valor > 0 ? "entrada" : "saída", diaBR(l.linha.dia), l.conta.nome, l.par ? `sugestão: ${l.par.numero || t(l.par.nome || l.par.descricao, 40)}` : "sem sugestão"].filter(Boolean).join(" · "),
  })), 15, undefined, ["lançamento do banco", "lançamentos do banco"]);
}

/** A linha pelo valor (e pelo sentido, quando dito). Entre várias, a pessoa escolhe */
export function escolherLinha(linhas: LinhaAchada[], valor: number, sentido?: "ENTRADA" | "SAIDA"): { achada: LinhaAchada } | Pendencia {
  const iguais = linhas.filter((l) => cent(Math.abs(l.linha.valor)) === cent(valor) && (!sentido || (l.linha.valor > 0) === (sentido === "ENTRADA")));
  if (iguais.length === 1) return { achada: iguais[0] };
  if (iguais.length) return { escolher: "lançamento do banco", opcoes: iguais.slice(0, MAX_OPCOES).map((l) => `${rotuloLinha(l.linha)} (${l.conta.nome})`), listas: [listaDoExtrato(`Lançamentos do banco de ${formatarMoeda(valor)}`, iguais)] };
  return {
    erro: `Nenhum lançamento do banco de ${formatarMoeda(valor)} pendente de conciliação.${linhas.length ? "" : " Não há pendências no extrato."}`,
    ...(linhas.length && { listas: [listaDoExtrato("Pendentes de conciliação", linhas)] }),
  };
}

/** As linhas já conciliadas com este valor, da mais nova para a mais antiga (para desfazer) */
export async function linhasConciliadas(ctx: ContextoIA, valor: number, conta?: ContaExtrato): Promise<Omit<LinhaAchada, "par" | "sugestao">[]> {
  const itens = await prisma.extratoItem.findMany({
    where: {
      empresaId: ctx.empresaId, situacao: "CONCILIADO", valor: { in: [valor, -valor] }, ...(conta && { contaBancariaId: conta.id }),
      data: { gte: new Date(`${somarDias(hojeDe(ctx), -DIAS)}T00:00:00.000Z`) },
    },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }], take: 20,
    select: { id: true, data: true, valor: true, descricao: true, documento: true, contaBancaria: { select: { id: true, nome: true } } },
  });
  const recusas = await Promise.all(itens.map((i) => recusaFolhaDoExtrato(ctx, i.id)));
  return itens.filter((_, k) => !recusas[k]).map((i) => ({ conta: i.contaBancaria, linha: linhaDaTela(i) }));
}

/** Quando a conta recebeu o último extrato: "10/12/2026, com lançamentos até 09/12/2026" */
export async function ultimaImportacao(ctx: ContextoIA, contaId: string): Promise<string | null> {
  const r = (await resumoConciliacaoDasContas(ctx.empresaId)).get(contaId);
  if (!r?.ultimaImportacao) return null;
  return `${diaBR(chaveDiaBR(r.ultimaImportacao))}${r.ultimoLancamento ? `, com lançamentos até ${diaBR(r.ultimoLancamento)}` : ""}`;
}
