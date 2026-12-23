/** RELATÓRIOS DO OPERACIONAL: os seletores dos filtros e os nomes que a tela e o Exportar escrevem. */
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { COM_LOCAL, SEM_LOCAL, SEM_TIPO, type RecorteLista } from "./abas";
import type { ContextoRelatorio } from "./contexto";
import { nomesDaLista } from "./formularios-server";

export interface OpcoesRelatorio { clientes: { value: string; label: string }[]; colaboradores: { value: string; label: string }[]; tipos: { value: string; label: string }[] }

/**
 * Os clientes, colaboradores e tipos do filtro. O técnico, e quem só vê os próprios, escolhe entre os clientes das OS
 * que vê; o técnico não escolhe colaborador (a tela já é só dele).
 */
export async function opcoesDoRelatorio(ctx: ContextoRelatorio): Promise<OpcoesRelatorio> {
  const { empresaId, soTecnicoId } = ctx;
  const escopo = filtroOrdens(ctx.quem);
  const limitado = !!soTecnicoId || Object.keys(escopo).length > 0;
  const [clientes, colaboradores, tipos] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true, ...(limitado && { ordensServico: { some: { AND: [escopo, soTecnicoId ? { atividades: { some: { OR: [{ tecnicoId: soTecnicoId }, { tecnicosEquipe: { some: { tecnicoId: soTecnicoId } } }] } } } : {}] } } }) },
      select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" },
    }),
    soTecnicoId ? [] : prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return {
    clientes: opcoesDeClientes(clientes),
    colaboradores: colaboradores.map((t) => ({ value: t.id, label: t.nome })),
    tipos: tipos.map((t) => ({ value: t.id, label: t.nome })),
  };
}

export interface NomesRelatorio { cliente: string | null; colaborador: string | null; tipo: string | null; listaColab: string | null; listaTipo: string | null; form: string | null; pergunta: string | null; local: string | null }

/** Os nomes dos filtros ligados (só da empresa) */
export async function nomesDoRelatorio(ctx: ContextoRelatorio, r: RecorteLista | null): Promise<NomesRelatorio> {
  const { empresaId, filtros: f } = ctx;
  const tecnicos = [f.tecnicoId, r?.colab].filter((x): x is string => !!x);
  const tipos = [f.tipoOsId, r?.tipo].filter((x): x is string => !!x && x !== SEM_TIPO);
  const local = r?.local && r.local !== COM_LOCAL && r.local !== SEM_LOCAL ? r.local : null;
  const [cliente, t, tp, daLista, unidade] = await Promise.all([
    f.clienteId ? prisma.cliente.findFirst({ where: { empresaId, id: f.clienteId }, select: { nome: true, nomeFantasia: true } }) : null,
    tecnicos.length ? prisma.tecnico.findMany({ where: { empresaId, id: { in: tecnicos } }, select: { id: true, nome: true } }) : [],
    tipos.length ? prisma.tipoOs.findMany({ where: { empresaId, id: { in: tipos } }, select: { id: true, nome: true } }) : [],
    r ? nomesDaLista(empresaId, r) : { form: null, pergunta: null },
    local ? prisma.unidade.findFirst({ where: { empresaId, id: local }, select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : null,
  ]);
  const tecnico = (id?: string | null) => (id ? t.find((x) => x.id === id)?.nome ?? null : null);
  const tipo = (id?: string | null) => (!id ? null : id === SEM_TIPO ? "Sem tipo" : tp.find((x) => x.id === id)?.nome ?? null);
  return {
    cliente: cliente ? cliente.nomeFantasia || cliente.nome : null, colaborador: tecnico(f.tecnicoId), tipo: tipo(f.tipoOsId), listaColab: tecnico(r?.colab), listaTipo: tipo(r?.tipo), ...daLista,
    local: r?.local === COM_LOCAL ? "No mapa" : r?.local === SEM_LOCAL ? "Sem endereço no mapa" : unidade ? `${unidade.cliente.nomeFantasia || unidade.cliente.nome} (${unidade.nome})` : null,
  };
}
