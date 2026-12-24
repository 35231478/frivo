/**
 * PROJETOS / OBRAS (D-55) — o material da etapa inteira: o que falta separar e a separação de uma vez, na OS escolhida da
 * etapa. Cada produto passa pela mesma reserva da obra (lib/projetos/materiais-server), tudo numa transação: ou separa
 * todos, ou nenhum.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { ErroSeparacao } from "@/lib/estoque/separacao-server";
import { textoNumero } from "@/lib/projetos/planilha";
import { osDaObraComEtapa, reservarNaTransacao, STATUS_OS_FECHADA } from "@/lib/projetos/materiais-server";
import { materialDaEtapa, MSG_MAIS_QUE_A_ETAPA, type SepararEtapaInput } from "@/lib/projetos/separar-etapa";
import { ErroProjeto, MSG_ETAPA_NAO_ENCONTRADA, type QuemFez } from "@/lib/projetos/servidor";

type Db = PrismaClient | Prisma.TransactionClient;

/** Os materiais da etapa (na ordem da planilha de custo) e as OS abertas dela, pelo dia previsto */
export async function materiaisDaEtapa(db: Db, empresaId: string, projetoId: string, etapaId: string) {
  const etapa = await db.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId }, select: { id: true, nome: true } });
  if (!etapa) throw new ErroProjeto(null, MSG_ETAPA_NAO_ENCONTRADA, 404);
  const [itens, osDaObra] = await Promise.all([
    db.projetoItem.findMany({
      where: { projetoId, empresaId, etapaId, planilha: "CUSTO", produtoId: { not: null }, pessoas: null }, orderBy: [{ capitulo: { ordem: "asc" } }, { ordem: "asc" }],
      select: { produtoId: true, quantidade: true },
    }),
    osDaObraComEtapa(db, empresaId, projetoId),
  ]);
  const previsto = new Map<string, number>();
  for (const i of itens) previsto.set(i.produtoId!, (previsto.get(i.produtoId!) ?? 0) + Number(i.quantidade));
  const ids = [...previsto.keys()];
  const os = osDaObra.filter((o) => o.etapaId === etapaId);
  const osIds = os.map((o) => o.id);
  const [produtos, separados, campo] = await Promise.all([
    db.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, unidade: true, controlaEstoque: true, saldo: true } }),
    // sem-empresa: as OS vêm de osDaObraComEtapa, que leva a empresa
    db.osMaterial.findMany({
      where: { ordemServicoId: { in: osIds }, produtoId: { in: ids } },
      select: { produtoId: true, quantidadeSeparada: true, quantidadeConsumida: true, quantidadeDevolvida: true, estadoSeparacao: true },
    }),
    db.atividadeMaterial.findMany({ where: { empresaId, ordemServicoId: { in: osIds }, removidoEm: null, osMaterialId: null, produtoId: { in: ids } }, select: { produtoId: true, quantidade: true } }),
  ]);
  const linhas = ids.flatMap((id) => {
    const p = produtos.find((x) => x.id === id);
    if (!p) return [];
    const daOs = separados.filter((x) => x.produtoId === id);
    return [materialDaEtapa({
      produtoId: id, descricao: p.nome, unidade: p.unidade || "un", controlaEstoque: p.controlaEstoque, saldo: Number(p.saldo), previsto: previsto.get(id)!,
      usado: daOs.reduce((s, x) => s + Number(x.quantidadeConsumida), 0) + campo.filter((x) => x.produtoId === id).reduce((s, x) => s + Number(x.quantidade), 0),
      separado: daOs.filter((x) => x.estadoSeparacao === "SEPARADO" || x.estadoSeparacao === "CONSUMIDO")
        .reduce((s, x) => s + Math.max(0, Number(x.quantidadeSeparada) - Number(x.quantidadeConsumida) - Number(x.quantidadeDevolvida)), 0),
    })];
  });
  const osAbertas = os.filter((o) => !STATUS_OS_FECHADA.includes(o.status))
    .map((o) => ({ id: o.id, numero: o.chamadoNumero ?? o.numero, data: o.dataPrevista ? chaveDiaBR(o.dataPrevista) : null }))
    .sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || a.numero.localeCompare(b.numero));
  return { etapa, linhas, osAbertas };
}
export type MateriaisDaEtapa = Awaited<ReturnType<typeof materiaisDaEtapa>>;

/** Separa o escolhido na OS da etapa. Acima do que falta separar é recusado: o segundo clique não separa em dobro. */
export async function separarEtapa(empresaId: string, projetoId: string, etapaId: string, quem: QuemFez, d: SepararEtapaInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`separar-etapa:${etapaId}`}))`;
      const { linhas, osAbertas } = await materiaisDaEtapa(tx, empresaId, projetoId, etapaId);
      const os = osAbertas.find((o) => o.id === d.ordemServicoId);
      if (!os) throw new ErroProjeto("ordemServicoId", "Escolha uma OS aberta desta etapa.", 409);
      const avisos: string[] = [];
      for (const i of d.itens) {
        const l = linhas.find((x) => x.produtoId === i.produtoId);
        if (!l) throw new ErroProjeto(null, "A etapa não prevê mais um dos materiais. Atualize a página.", 409);
        if (i.quantidade > l.pendente) throw new ErroProjeto(null, MSG_MAIS_QUE_A_ETAPA(l.descricao, `${textoNumero(l.pendente, 3)} ${l.unidade}`), 409);
        avisos.push(...(await reservarNaTransacao(tx, empresaId, projetoId, quem, { ...i, ordemServicoId: os.id })).avisos);
      }
      return { separados: d.itens.length, os: { id: os.id, numero: os.numero }, avisos };
    }, { timeout: 60_000, maxWait: 20_000 });
  } catch (e) {
    if (e instanceof ErroSeparacao) throw new ErroProjeto(null, e.message, 400);
    throw e;
  }
}
