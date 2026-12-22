/**
 * COM-1 — o escopo "Ver só os próprios" de um registro, dado QUEM pergunta: só banco, sem ler a sessão. É o que os
 * avisos (lib/push), as rotinas e os scripts usam: importar o login (next-auth) aqui impede de rodar fora do Next.
 * O guarda das rotas, que lê a sessão, fica em ./proprios-server.
 */
import { prisma } from "@/lib/prisma";
import { filtroOrcamentos, filtroOrdens, soProprios, type QuemVe } from "./proprios";

/** O registro está no escopo da pessoa? (sem a marca: sempre) */
export async function noEscopo(u: QuemVe & { empresaId?: string | null }, tipo: "orcamento" | "ordem", id: string): Promise<boolean> {
  if (tipo === "orcamento") {
    if (!soProprios(u, "orcamentos")) return true;
    return !!(await prisma.orcamento.findFirst({ where: { id, empresaId: u.empresaId ?? "", ...filtroOrcamentos(u) }, select: { id: true } }));
  }
  if (!soProprios(u, "ordens")) return true;
  return !!(await prisma.ordemServico.findFirst({ where: { id, empresaId: u.empresaId ?? "", ...filtroOrdens(u) }, select: { id: true } }));
}

/**
 * Algum dos ids (OS e orçamentos) está fora do escopo da pessoa? Sem a marca (ou ADMIN), nunca. Para as rotas que
 * recebem uma LISTA de OS/orçamentos (o pedido do cliente: informar, liberar sem pedido, editar, conferir).
 */
export async function algumForaDoEscopo(u: QuemVe & { empresaId?: string | null }, osIds: string[], orcamentoIds: string[]): Promise<boolean> {
  const [os, orc] = await Promise.all([idsNoEscopo(u, "ordens", osIds), idsNoEscopo(u, "orcamentos", orcamentoIds)]);
  return os.length !== osIds.length || orc.length !== orcamentoIds.length;
}

/**
 * O pedido do cliente cobre (ou propõe) alguma OS/orçamento fora do escopo? Com a marca, mexer no pedido (corrigir,
 * conferir, baixar o anexo) exige que TUDO o que ele cobre seja da pessoa. Sem a marca, nunca consulta.
 */
export async function pedidoForaDoEscopo(u: QuemVe & { empresaId?: string | null }, pedidoId: string): Promise<boolean> {
  if (!soProprios(u, "ordens") && !soProprios(u, "orcamentos")) return false;
  const p = await prisma.pedidoCliente.findFirst({
    where: { id: pedidoId, empresaId: u.empresaId ?? "" },
    select: { osPropostas: true, orcamentosPropostos: true, ordens: { select: { id: true } }, orcamentos: { select: { id: true } } },
  });
  if (!p) return false; // a rota responde o 404 dela
  return algumForaDoEscopo(u, [...p.ordens.map((o) => o.id), ...p.osPropostas], [...p.orcamentos.map((o) => o.id), ...p.orcamentosPropostos]);
}

/**
 * COM-1.1 — o pedido do cliente COMPARTILHADO (cobre OS de dois vendedores): com a marca, a pessoa VÊ o pedido se ele
 * cobre (ou propõe) ao menos uma OS/orçamento dela — e só os dela aparecem. Editar, conferir ou desfazer continua com
 * `pedidoForaDoEscopo` (tudo tem de ser dela). Devolve null quando a pessoa não vê nada dele (a rota responde 404);
 * sem a marca, devolve "tudo" (sem filtro).
 */
export async function pedidoVisivel(u: QuemVe & { empresaId?: string | null }, pedidoId: string):
  Promise<{ tudo: true } | { tudo: false; osIds: Set<string>; orcamentoIds: Set<string> } | null> {
  if (!soProprios(u, "ordens") && !soProprios(u, "orcamentos")) return { tudo: true };
  const p = await prisma.pedidoCliente.findFirst({
    where: { id: pedidoId, empresaId: u.empresaId ?? "" },
    select: { osPropostas: true, orcamentosPropostos: true, ordens: { select: { id: true } }, orcamentos: { select: { id: true } } },
  });
  if (!p) return { tudo: true }; // a rota responde o 404 dela
  const [os, orc] = await Promise.all([
    idsNoEscopo(u, "ordens", [...p.ordens.map((o) => o.id), ...p.osPropostas]),
    idsNoEscopo(u, "orcamentos", [...p.orcamentos.map((o) => o.id), ...p.orcamentosPropostos]),
  ]);
  return os.length || orc.length ? { tudo: false, osIds: new Set(os), orcamentoIds: new Set(orc) } : null;
}

/** Os ids (de uma seleção em massa) que estão no escopo da pessoa; entidade fora de orçamento/OS volta inteira. */
export async function idsNoEscopo(u: QuemVe & { empresaId?: string | null }, entidade: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return ids;
  if (entidade === "orcamentos" && soProprios(u, "orcamentos")) {
    const ok = await prisma.orcamento.findMany({ where: { id: { in: ids }, empresaId: u.empresaId ?? "", ...filtroOrcamentos(u) }, select: { id: true } });
    const set = new Set(ok.map((o) => o.id));
    return ids.filter((i) => set.has(i));
  }
  if (entidade === "ordens" && soProprios(u, "ordens")) {
    const ok = await prisma.ordemServico.findMany({ where: { id: { in: ids }, empresaId: u.empresaId ?? "", ...filtroOrdens(u) }, select: { id: true } });
    const set = new Set(ok.map((o) => o.id));
    return ids.filter((i) => set.has(i));
  }
  return ids;
}
