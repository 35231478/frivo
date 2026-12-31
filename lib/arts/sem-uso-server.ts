import { prisma } from "@/lib/prisma";
import { ACAO_TROCA_ART, alvosSemUso, artQueSaiu, chaveDoAlvo, nomeDoItem, type AlvoSemUso, type AvisoSemUso, type PlanoNaConta } from "@/lib/arts/sem-uso";
import { ACAO_TROCA_RT, lerTrocas } from "@/lib/pmoc-troca-rt";
import { numeroArt } from "@/lib/arts/rotulo";

const SELECT_PLANO = {
  artId: true, artNumero: true, clienteId: true, unidadeId: true, contratoId: true, status: true, ativo: true, dataExpiracao: true, contrato: { select: { status: true } },
} as const;

/** Os alvos (a ART individual, o item da múltipla) sem uso, pela regra de lib/arts/sem-uso; os mantidos vêm marcados */
export async function artsSemUso(empresaId: string, agora = new Date()): Promise<Map<string, AlvoSemUso>> {
  const saida = new Map<string, AlvoSemUso>();
  const arts = await prisma.art.findMany({
    where: { empresaId, encerradaEm: null },
    select: {
      id: true, numero: true, tipo: true, clienteId: true, encerradaEm: true, manterSemUsoEm: true,
      itens: { where: { encerradoEm: null }, select: { id: true, clienteId: true, contratoId: true, unidadeId: true, encerradoEm: true, manterSemUsoEm: true, contrato: { select: { status: true } } } },
      orcamentos: { select: { clienteId: true, status: true, projetos: { where: { ativo: true }, select: { situacao: true } } } },
    },
  });
  if (!arts.length) return saida;
  const [planos, historico] = await Promise.all([
    prisma.pmoc.findMany({ where: { empresaId, OR: [{ artId: { not: null } }, { artNumero: { not: null } }] }, select: SELECT_PLANO }),
    prisma.pmocHistorico.findMany({ where: { acao: { in: [ACAO_TROCA_RT, ACAO_TROCA_ART] }, pmoc: { empresaId } }, select: { acao: true, detalhes: true, criadoEm: true, pmoc: { select: SELECT_PLANO } } }),
  ]);
  // Os planos que já saíram com a ART e hoje têm outra: por id (troca de responsável) ou pelo número (troca só da ART)
  const trocados = new Map<string, PlanoNaConta[]>();
  const guardar = (chave: string | null | undefined, p: PlanoNaConta) => { if (chave) trocados.set(chave, [...(trocados.get(chave) ?? []), p]); };
  for (const h of historico) {
    if (h.acao === ACAO_TROCA_ART) { const n = artQueSaiu(h.detalhes); guardar(n && `n:${numeroArt(n)}`, h.pmoc); }
    else for (const t of lerTrocas([h])) guardar(t.antes.artId, h.pmoc);
  }
  for (const a of arts) {
    for (const x of alvosSemUso(a, planos, [...(trocados.get(a.id) ?? []), ...(trocados.get(`n:${numeroArt(a.numero)}`) ?? [])], agora)) saida.set(chaveDoAlvo(x), x);
  }
  return saida;
}

/** Ao publicar o plano: as ARTs sem uso que cobriam o contrato ou o local dele. A mantida não entra. */
export async function avisosAoPublicar(empresaId: string, pmocId: string, agora = new Date()): Promise<AvisoSemUso[]> {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId, status: "PUBLICADO" }, select: { contratoId: true, unidadeId: true } });
  if (!p) return [];
  const dele = [...(await artsSemUso(empresaId, agora)).values()].filter((a) => !a.mantida && ((p.contratoId && a.contratos.includes(p.contratoId)) || a.locais.includes(p.unidadeId)));
  if (!dele.length) return [];
  const arts = await prisma.art.findMany({
    where: { empresaId, id: { in: [...new Set(dele.map((a) => a.artId))] } }, orderBy: { numero: "asc" },
    select: { id: true, numero: true, cliente: { select: { nome: true } }, itens: { where: { encerradoEm: null }, select: { id: true, contratante: true, cliente: { select: { nome: true } }, contrato: { select: { numero: true } }, unidade: { select: { nome: true } } } } },
  });
  return arts.flatMap((a) => dele.filter((x) => x.artId === a.id).map((x) => {
    const i = a.itens.find((y) => y.id === x.itemId);
    const clienteNome = i?.cliente?.nome ?? a.cliente.nome;
    return { artId: a.id, itemId: x.itemId, numero: a.numero, clienteNome, item: i ? nomeDoItem({ contratoNumero: i.contrato?.numero, unidadeNome: i.unidade?.nome, contratante: i.contratante, clienteNome }) : null };
  }));
}
