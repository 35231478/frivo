/** Locais em dobro: a lista com a prévia e a junção. Sempre da empresa da sessão; nada é apagado, o que sai fica inativo. */
import { prisma } from "@/lib/prisma";
import { consultasDeVinculo, contarVinculos } from "@/lib/cadastros/vinculos";
import { CAMPOS_QUE_PASSAM, mesmoLugar, nomeAutomatico, planoDeJuncao } from "@/lib/clientes/locais-em-dobro";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { registrarAlteracaoLocal } from "@/lib/localizacoes/alteracoes-server";

export interface ParEmDobro {
  /** id do outro local (o par é ele com o Principal do cliente) */
  id: string;
  clienteId: string; cliente: string; endereco: string;
  /** O nome com que o local fica e o id de quem fica; null = os dois têm registros, não junta */
  fica: string | null; ficaId: string | null;
  principal: { id: string; nome: string; usos: string[] };
  outro: { id: string; nome: string; usos: string[] };
}

const SELECT = {
  id: true, nome: true, clienteId: true, principal: true, ativo: true, ...Object.fromEntries(CAMPOS_QUE_PASSAM.map((c) => [c, true])) as Record<(typeof CAMPOS_QUE_PASSAM)[number], true>,
  cliente: { select: { nome: true, nomeFantasia: true } },
} as const;

async function lerPares(empresaId: string, ids?: readonly string[]) {
  const principais = (await prisma.unidade.findMany({ where: { empresaId, ativo: true, principal: true, nome: { equals: "principal", mode: "insensitive" } }, select: SELECT })).filter((p) => nomeAutomatico(p.nome));
  if (!principais.length) return [];
  const outros = await prisma.unidade.findMany({
    where: { empresaId, ativo: true, principal: false, clienteId: { in: principais.map((p) => p.clienteId) }, ...(ids && { id: { in: [...ids] } }) },
    select: SELECT, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  // Um par por cliente: o primeiro local com o endereço do Principal
  return principais.flatMap((p) => { const o = outros.find((x) => x.clienteId === p.clienteId && mesmoLugar(p, x)); return o ? [{ p, o }] : []; });
}

async function usosDo(p: { id: string }, o: { id: string }, db?: Parameters<typeof contarVinculos>[2]) {
  const consultas = consultasDeVinculo("unidade");
  const [a, b] = await Promise.all([contarVinculos(consultas, p.id, db), contarVinculos(consultas, o.id, db)]);
  return { principal: a.map((x) => x.rotulo), outro: b.map((x) => x.rotulo) };
}

/** Os pares, com o que cada local tem e quem fica. Nada é gravado */
export async function locaisEmDobro(empresaId: string): Promise<ParEmDobro[]> {
  const pares = await lerPares(empresaId);
  const saida: ParEmDobro[] = [];
  for (let i = 0; i < pares.length; i += 5) {
    saida.push(...await Promise.all(pares.slice(i, i + 5).map(async ({ p, o }) => {
      const usos = await usosDo(p, o);
      const plano = planoDeJuncao(p, o, { principal: usos.principal.length, outro: usos.outro.length });
      return {
        id: o.id, clienteId: p.clienteId, cliente: nomeExibido(p.cliente) ?? p.cliente.nome,
        endereco: [[o.logradouro ?? p.logradouro, o.numero ?? p.numero].filter(Boolean).join(", "), o.cidade ?? p.cidade].filter(Boolean).join(" · "),
        fica: plano ? o.nome : null, ficaId: plano ? (plano.fica === "principal" ? p.id : o.id) : null,
        principal: { id: p.id, nome: p.nome, usos: usos.principal }, outro: { id: o.id, nome: o.nome, usos: usos.outro },
      };
    })));
  }
  return saida.sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

/**
 * Junta os pares escolhidos: o local com registros fica, com o nome escolhido e os dados que faltavam; o outro, sem
 * nenhum registro, fica inativo. Tudo é conferido de novo aqui (a prévia pode estar velha).
 */
export async function juntarLocais(quem: { empresaId: string; id: string; name?: string | null }, ids: readonly string[]): Promise<{ juntados: number; naoJuntados: number }> {
  const { empresaId } = quem;
  let juntados = 0;
  for (const { p, o } of await lerPares(empresaId, ids)) {
    const feito = await prisma.$transaction(async (tx) => {
      // Trava os dois: a OS ou o equipamento que nascer num deles espera, e a contagem abaixo vale até o fim
      await tx.$queryRaw`SELECT id FROM unidades WHERE id IN (${p.id}, ${o.id}) AND empresa_id = ${empresaId} ORDER BY id FOR UPDATE`;
      const usos = await usosDo(p, o, tx);
      const plano = planoDeJuncao(p, o, { principal: usos.principal.length, outro: usos.outro.length });
      if (!plano) return null;
      const fica = plano.fica === "principal" ? p : o, sai = plano.fica === "principal" ? o : p;
      const saiu = await tx.unidade.updateMany({ where: { id: sai.id, empresaId, ativo: true, principal: sai.principal }, data: { ativo: false, principal: false } });
      const ficou = await tx.unidade.updateMany({ where: { id: fica.id, empresaId, ativo: true, principal: fica.principal }, data: { ...plano.dados, principal: true } });
      if (saiu.count !== 1 || ficou.count !== 1) throw new Error("LOCAL_MUDOU");
      return { fica, sai, dados: plano.dados };
    }).catch((e) => { if (e instanceof Error && e.message === "LOCAL_MUDOU") return null; throw e; });
    if (!feito) continue;
    juntados++;
    await registrarAlteracaoLocal(feito.fica.id, "ATUALIZADO", quem, feito.fica, { ...feito.dados, principal: true });
    await registrarAlteracaoLocal(feito.sai.id, "ARQUIVADO", quem, feito.sai, { ativo: false, principal: false });
  }
  return { juntados, naoJuntados: ids.length - juntados };
}
