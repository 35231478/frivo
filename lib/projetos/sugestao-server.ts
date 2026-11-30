/**
 * PROJETOS / OBRAS (O-5, PR D) — a SUGESTÃO DE CONTRATO OU PMOC no banco: os equipamentos instalados pela obra, os
 * planos PMOC em que estão, os contratos do cliente que cobrem os locais, a capacidade instalada no local do PMOC (todo
 * equipamento ativo do cliente ali) e a dispensa mais recente da trilha. Tudo
 * filtrado pela empresa e pelo cliente da obra. Nada é criado aqui: a sugestão só leva à tela de criação preenchida.
 * As regras puras estão em lib/projetos/sugestao.ts.
 */
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/projetos/regras";
import {
  ACAO_SUGESTAO, capacidadeDoLocal, linkContrato, linkPmoc, localDoPmoc, MSG_SEM_SUGESTAO, obrigatoriedadePmoc, PREFIXO_DISPENSA, sugestaoDaEntrega,
  textoDispensa, type CapacidadeDoLocal, type ContratoDoLocal, type ObrigatoriedadePmoc, type Sugestao,
} from "@/lib/projetos/sugestao";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";

export type SugestaoTela = Sugestao & ObrigatoriedadePmoc & {
  numero: string; clienteId: string;
  /** Os locais dos equipamentos sem cobertura (o contrato novo nasce com eles) */
  unidadeIds: string[];
  /**
   * O local do plano PMOC: o da obra, ou o que tem mais equipamentos sem cobertura; outro local da sugestão só quando
   * ele atinge o limite da lei e esse não. A capacidade e o "Obrigatório por lei" são dele.
   */
  unidadeIdPmoc: string;
  linkContrato: string; linkPmoc: string;
};

async function obraDaEmpresa(empresaId: string, projetoId: string) {
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true, numero: true, situacao: true, ativo: true, clienteId: true, unidadeId: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  return p;
}

/** A sugestão da obra (ou nada): só quando a regra pura diz que sim */
export async function sugestaoDaObra(empresaId: string, projetoId: string, agora = new Date()): Promise<SugestaoTela | null> {
  const p = await obraDaEmpresa(empresaId, projetoId);
  const hoje = hojeISO(agora);
  const [equipamentos, dispensa] = await Promise.all([
    prisma.equipamento.findMany({
      where: { empresaId, projetoId: p.id, unidade: { clienteId: p.clienteId } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: {
        id: true, unidadeId: true, ativo: true, criadoEm: true,
        pmocs: { where: { pmoc: { empresaId, clienteId: p.clienteId } }, select: { pmoc: { select: { ativo: true, clienteId: true, dataExpiracao: true } } } },
      },
    }),
    prisma.projetoHistorico.findFirst({
      where: { empresaId, projetoId: p.id, acao: ACAO_SUGESTAO, detalhes: { startsWith: PREFIXO_DISPENSA } },
      orderBy: { criadoEm: "desc" }, select: { criadoEm: true },
    }),
  ]);
  const locais = [...new Set(equipamentos.map((e) => e.unidadeId))];
  const ligacoes = locais.length ? await prisma.contratoUnidade.findMany({
    where: { unidadeId: { in: locais }, contrato: { empresaId, clienteId: p.clienteId } },
    select: { unidadeId: true, contrato: { select: { status: true, tipo: true, dataFim: true } } },
  }) : [];
  const contratosPorLocal: Record<string, ContratoDoLocal[]> = {};
  for (const l of ligacoes) (contratosPorLocal[l.unidadeId] ??= []).push({ status: l.contrato.status, tipo: l.contrato.tipo, dataFim: dataISO(l.contrato.dataFim) });

  const s = sugestaoDaEntrega({
    situacao: p.situacao, ativo: p.ativo, clienteId: p.clienteId, hoje, contratosPorLocal,
    dispensadaEm: dispensa?.criadoEm.toISOString() ?? null,
    equipamentos: equipamentos.map((e) => ({
      id: e.id, unidadeId: e.unidadeId, ativo: e.ativo, criadoEm: e.criadoEm.toISOString(),
      pmocs: e.pmocs.map((x) => ({ ativo: x.pmoc.ativo, clienteId: x.pmoc.clienteId, dataExpiracao: dataISO(x.pmoc.dataExpiracao)! })),
    })),
  });
  if (!s) return null;

  const semCobertura = new Set(s.semCobertura);
  const doLocal = equipamentos.filter((e) => semCobertura.has(e.id));
  const unidadeIds = [...new Set(doLocal.map((e) => e.unidadeId))];
  // A lei olha o sistema instalado no local: todo equipamento ativo do cliente ali, não só os da obra
  const instalados = await prisma.equipamento.findMany({
    where: { empresaId, ativo: true, unidadeId: { in: unidadeIds }, unidade: { clienteId: p.clienteId } },
    select: { unidadeId: true, capacidade: true },
  });
  const capacidadePorLocal: Record<string, CapacidadeDoLocal> = {};
  for (const u of unidadeIds) capacidadePorLocal[u] = capacidadeDoLocal(instalados.filter((e) => e.unidadeId === u).map((e) => e.capacidade));
  const unidadeIdPmoc = localDoPmoc({ unidadeIdObra: p.unidadeId, semCobertura: doLocal, capacidadePorLocal });
  return {
    ...s, ...obrigatoriedadePmoc(capacidadePorLocal[unidadeIdPmoc]), numero: p.numero, clienteId: p.clienteId, unidadeIds, unidadeIdPmoc,
    linkContrato: linkContrato({ clienteId: p.clienteId, unidadeIds, numero: p.numero }),
    linkPmoc: linkPmoc({ clienteId: p.clienteId, unidadeId: unidadeIdPmoc, equipamentoIds: s.semCobertura, numero: p.numero }),
  };
}

/** "Agora não": esconde o cartão desta obra, com a trilha. Volta quando entra equipamento novo na obra. */
export async function dispensarSugestao(empresaId: string, projetoId: string, quem: QuemFez, agora = new Date()) {
  const p = await obraDaEmpresa(empresaId, projetoId);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const s = await sugestaoDaObra(empresaId, projetoId, agora);
  if (!s) throw new ErroProjeto(null, MSG_SEM_SUGESTAO, 409);
  await registrar(prisma, empresaId, p.id, quem, ACAO_SUGESTAO, textoDispensa(s.semCobertura.length));
  return { ok: true };
}
