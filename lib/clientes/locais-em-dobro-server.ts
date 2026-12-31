/** Locais em dobro: a lista com a prévia e a junção. Sempre da empresa da sessão; nada é apagado, o que sai fica inativo. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { consultasDeVinculo, contarVinculos } from "@/lib/cadastros/vinculos";
import { CAMPOS_QUE_PASSAM, locaisDeOutroCliente, mesmoLugar, nomeAutomatico, planoDeJuncao } from "@/lib/clientes/locais-em-dobro";
import { textoDosLocais } from "@/lib/contratos/locais";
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
  /** O número dos contratos que passam do Principal para o local que fica; vazio = nenhum passa */
  contratos: string[];
}
/** O local que parece ser de outro cliente, pelo nome. Só para conferir: nada é gravado */
export interface LocalDeOutroCliente { id: string; nome: string; clienteId: string; cliente: string; parece: { id: string; nome: string }; igual: boolean }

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

/** O vínculo do local com o contrato: passa para o local que fica, em vez de prender o Principal */
const DO_CONTRATO = new Set(["ContratoUnidade", "ContratoRecorrenciaLocal"]);

async function usosDo(p: { id: string }, o: { id: string }, db?: Parameters<typeof contarVinculos>[2]) {
  const consultas = consultasDeVinculo("unidade");
  const [doContrato, resto, outro] = await Promise.all([
    contarVinculos(consultas.filter((c) => DO_CONTRATO.has(c.modelo)), p.id, db), contarVinculos(consultas.filter((c) => !DO_CONTRATO.has(c.modelo)), p.id, db), contarVinculos(consultas, o.id, db),
  ]);
  const rotulos = (l: { rotulo: string }[]) => l.map((x) => x.rotulo);
  return { principal: rotulos([...doContrato, ...resto]), outro: rotulos(outro), soContrato: doContrato.length > 0 && !resto.length };
}
const contagem = (u: Awaited<ReturnType<typeof usosDo>>) => ({ principal: u.principal.length, outro: u.outro.length, soContrato: u.soContrato });

/** Os pares, com o que cada local tem e quem fica. Nada é gravado */
export async function locaisEmDobro(empresaId: string): Promise<ParEmDobro[]> {
  const pares = await lerPares(empresaId);
  const saida: ParEmDobro[] = [];
  for (let i = 0; i < pares.length; i += 5) {
    saida.push(...await Promise.all(pares.slice(i, i + 5).map(async ({ p, o }) => {
      const usos = await usosDo(p, o);
      const plano = planoDeJuncao(p, o, contagem(usos));
      const contratos = plano?.passaContrato ? await prisma.contrato.findMany({ where: { empresaId, unidades: { some: { unidadeId: p.id } } }, orderBy: { numero: "asc" }, select: { numero: true } }) : [];
      return {
        id: o.id, clienteId: p.clienteId, cliente: nomeExibido(p.cliente) ?? p.cliente.nome,
        endereco: [[o.logradouro ?? p.logradouro, o.numero ?? p.numero].filter(Boolean).join(", "), o.cidade ?? p.cidade].filter(Boolean).join(" · "),
        fica: plano ? o.nome : null, ficaId: plano ? (plano.fica === "principal" ? p.id : o.id) : null,
        principal: { id: p.id, nome: p.nome, usos: usos.principal }, outro: { id: o.id, nome: o.nome, usos: usos.outro }, contratos: contratos.map((c) => c.numero),
      };
    })));
  }
  return saida.sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

/** Os locais ativos com o nome de outro cliente ativo da mesma empresa */
export async function locaisQueParecemDeOutro(empresaId: string): Promise<LocalDeOutroCliente[]> {
  const clientes = await prisma.cliente.findMany({ where: { empresaId, ativo: true, perfilCliente: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true, nomeFantasia: true } });
  const locais = await prisma.unidade.findMany({ where: { empresaId, ativo: true, cliente: { ativo: true, perfilCliente: true } }, orderBy: { nome: "asc" }, select: { id: true, nome: true, clienteId: true } });
  const nome = new Map(clientes.map((c) => [c.id, nomeExibido(c) ?? c.nome]));
  return locaisDeOutroCliente(locais, clientes)
    .map(({ local, parece, igual }) => ({ ...local, cliente: nome.get(local.clienteId) ?? "", parece: { id: parece.id, nome: nome.get(parece.id)! }, igual }))
    .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

/**
 * O contrato do Principal passa a atender o local que fica, com a troca no Histórico do contrato. O contrato que já
 * atende os dois só deixa de citar o que sai.
 */
export async function passarContratos(tx: Prisma.TransactionClient, empresaId: string, usuarioId: string, de: { id: string; nome: string }, para: { id: string; nome: string }) {
  const ligacoes = await tx.contratoUnidade.findMany({ where: { unidadeId: de.id, contrato: { empresaId } }, select: { id: true, contratoId: true, contrato: { select: { status: true, unidades: { where: { unidadeId: para.id }, select: { id: true } } } } } });
  for (const l of ligacoes) {
    const jaAtende = l.contrato.unidades.length > 0;
    // A ligação não tem a empresa gravada: vale a do contrato dela, também na hora de gravar
    const passou = jaAtende
      ? await tx.contratoUnidade.deleteMany({ where: { id: l.id, contrato: { empresaId } } })
      : await tx.contratoUnidade.updateMany({ where: { id: l.id, contrato: { empresaId } }, data: { unidadeId: para.id } });
    if (!passou.count) continue;
    await tx.contratoHistoricoStatus.create({ data: {
      empresaId, contratoId: l.contratoId, statusAnterior: l.contrato.status, statusNovo: l.contrato.status, usuarioId,
      motivo: `${textoDosLocais([de.nome], jaAtende ? [] : [para.nome])} (locais em dobro juntados)`.slice(0, 500),
    } });
  }
  // A recorrência antiga por local acompanha; a que o outro local já tem fica como está
  const jaTem = await tx.contratoRecorrenciaLocal.findMany({ where: { empresaId, unidadeId: para.id }, select: { contratoId: true } });
  await tx.contratoRecorrenciaLocal.updateMany({ where: { empresaId, unidadeId: de.id, contratoId: { notIn: jaTem.map((r) => r.contratoId) } }, data: { unidadeId: para.id } });
}

/**
 * Junta os pares escolhidos: o local com registros fica, com o nome escolhido e os dados que faltavam; o outro, sem
 * nenhum registro além do contrato que passa, fica inativo. Tudo é conferido de novo aqui (a prévia pode estar velha).
 */
export async function juntarLocais(quem: { empresaId: string; id: string; name?: string | null }, ids: readonly string[]): Promise<{ juntados: number; naoJuntados: number }> {
  const { empresaId } = quem;
  let juntados = 0;
  for (const { p, o } of await lerPares(empresaId, ids)) {
    const feito = await prisma.$transaction(async (tx) => {
      // Trava os dois: a OS ou o equipamento que nascer num deles espera, e a contagem abaixo vale até o fim
      await tx.$queryRaw`SELECT id FROM unidades WHERE id IN (${p.id}, ${o.id}) AND empresa_id = ${empresaId} ORDER BY id FOR UPDATE`;
      const usos = await usosDo(p, o, tx);
      const plano = planoDeJuncao(p, o, contagem(usos));
      if (!plano) return null;
      const fica = plano.fica === "principal" ? p : o, sai = plano.fica === "principal" ? o : p;
      if (plano.passaContrato) await passarContratos(tx, empresaId, quem.id, sai, { id: fica.id, nome: fica.nome });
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
