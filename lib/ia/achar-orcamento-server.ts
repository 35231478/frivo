/**
 * Frivo IA: achar o orçamento de que a pessoa fala, pelo número ("ORC-201", "201") ou pelo cliente ("o do Bom Preço").
 * Sempre na empresa da sessão e no escopo "Ver só os próprios". Entre vários do cliente, a pessoa escolhe.
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import type { StatusOrcamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { etapaCiclo, LABELS_ETAPA } from "@/lib/orcamentos/ciclo";
import { mesmoNumero, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharClientesIA } from "@/lib/ia/nomes-server";
import { diaBR, lista, nomeCli, t, type ContextoIA, type ItemListaIA } from "@/lib/ia/base";

const SELECT = {
  id: true, codigo: true, nome: true, tipo: true, status: true, validadeEm: true, visualizadoEm: true, enviadoEm: true, totalGeral: true, valorMensal: true, clienteId: true,
  cliente: { select: { nome: true, nomeFantasia: true } },
} as const;

export const quemVe = (ctx: ContextoIA) => ({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });
export const escopoOrcamentos = (ctx: ContextoIA) => filtroOrcamentos(quemVe(ctx));

const buscar = (ctx: ContextoIA, where: object, take: number) => prisma.orcamento.findMany({
  where: comEscopo({ empresaId: ctx.empresaId, ...where }, escopoOrcamentos(ctx)), orderBy: { criadoEm: "desc" }, take, select: SELECT,
});
export type OrcamentoAchado = Awaited<ReturnType<typeof buscar>>[number];

export const linhaDoOrcamento = (o: OrcamentoAchado) => `Orçamento: ${o.codigo}, ${nomeCli(o.cliente)}`;
export const registroDoOrcamento = (o: Pick<OrcamentoAchado, "id" | "codigo">) => [{ rotulo: o.codigo, href: `/orcamentos/${o.id}` }];
export const itemDoOrcamento = (o: OrcamentoAchado, agora: Date): ItemListaIA => ({
  rotulo: `${o.codigo} · ${nomeCli(o.cliente) ?? "Cliente"}`,
  detalhe: [t(o.nome, 80), LABELS_ETAPA[etapaCiclo(o, agora)], o.enviadoEm ? `enviado em ${diaBR(o.enviadoEm)}` : null, o.validadeEm ? `válido até ${diaBR(o.validadeEm)}` : null].filter(Boolean).join(" · "),
  href: `/orcamentos/${o.id}`, valor: valorDaNegociacao(o),
});

/** `status`: os que servem para o que a pessoa pediu, quando ela só diz o cliente */
export async function acharOrcamento(b: { orcamento?: string; cliente?: string }, ctx: ContextoIA, status: StatusOrcamento[]): Promise<{ orcamento: OrcamentoAchado } | Pendencia> {
  if (b.orcamento) {
    const seq = /(\d+)\D*$/.exec(b.orcamento)?.[1]?.replace(/^0+(?=\d)/, "");
    const achados = seq ? (await buscar(ctx, { codigo: { endsWith: seq } }, 50)).filter((o) => mesmoNumero(b.orcamento!, o.codigo)) : [];
    if (achados.length > 1) return escolher(achados, ctx);
    if (!achados.length) return { erro: `Orçamento ${t(b.orcamento, 30)} não encontrado.` };
    // Disse o número e o cliente, e os dois não batem: a pessoa confere antes
    if (b.cliente && !(await acharClientesIA(b.cliente, ctx.empresaId, { take: 20, memoria: ctx.memoria })).some((c) => c.id === achados[0].clienteId)) {
      return { erro: `O ${achados[0].codigo} é de ${nomeCli(achados[0].cliente)}, não de ${t(b.cliente, 60)}.` };
    }
    return { orcamento: achados[0] };
  }
  if (!b.cliente) return { faltando: "o número do orçamento" };
  const clientes = await acharClientesIA(b.cliente, ctx.empresaId, { memoria: ctx.memoria });
  if (!clientes.length) return { erro: `Nenhum cliente encontrado com "${t(b.cliente, 60)}".` };
  const achados = await buscar(ctx, { clienteId: { in: clientes.map((c) => c.id) }, status: { in: status } }, 10);
  if (achados.length === 1) return { orcamento: achados[0] };
  if (achados.length > 1) return escolher(achados, ctx);
  return { erro: `Nenhum orçamento de ${clientes.length === 1 ? nomeCli(clientes[0]) : t(b.cliente, 60)} nessa situação.` };
}

function escolher(l: OrcamentoAchado[], ctx: ContextoIA): Pendencia {
  const agora = ctx.agora ?? new Date();
  return {
    escolher: "orçamento", opcoes: l.slice(0, 5).map((o) => `${o.codigo}, ${nomeCli(o.cliente)}, ${t(o.nome, 60)}`),
    listas: [lista("Orçamentos", "/orcamentos?periodo=todos", l.length, l.map((o) => itemDoOrcamento(o, agora)), 10, undefined, ["orçamento", "orçamentos"])],
  };
}
