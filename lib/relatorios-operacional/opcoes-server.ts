/** RELATÓRIOS DO OPERACIONAL: os seletores dos filtros e os nomes que a tela e o Exportar escrevem. */
import { prisma } from "@/lib/prisma";
import { filtroOrcamentos, filtroOrdens, soProprios } from "@/lib/escopo/proprios";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { COM_LOCAL, filtrosDaAba, SEM_LOCAL, SEM_TIPO, SITUACOES_ORCAMENTO, VARIOS_TIPOS, type AbaRelatorio, type ParamFiltro, type RecorteLista } from "./abas";
import { whereOsDosColaboradores, type ContextoRelatorio } from "./contexto";
import { TIPOS_DE_DESPESA } from "./despesas-server";
import { nomesDaLista } from "./formularios-server";

type Opcao = { value: string; label: string };
/** Vendedores, contratos, veículos, tipos de despesa e situações vão só para a aba que os usa */
export interface OpcoesRelatorio { clientes: Opcao[]; locais: Opcao[]; colaboradores: Opcao[]; tipos: Opcao[]; vendedores: Opcao[]; contratos: Opcao[]; veiculos: Opcao[]; categorias: Opcao[]; situacoes: Opcao[] }

/**
 * Os clientes, colaboradores e tipos do filtro. O técnico, e quem só vê os próprios, escolhe entre os clientes das OS
 * que vê; o técnico não escolhe colaborador (a tela já é só dele).
 */
export async function opcoesDoRelatorio(ctx: ContextoRelatorio, aba?: AbaRelatorio): Promise<OpcoesRelatorio> {
  const { empresaId, soTecnicoId } = ctx;
  const escopo = filtroOrdens(ctx.quem);
  const orcamentos = aba === "orcamentos";
  // Na aba Orçamentos o cliente é o do orçamento, e quem só vê os próprios escolhe entre os dos orçamentos dele
  const doOrcamento = orcamentos && (!!soTecnicoId || soProprios(ctx.quem, "orcamentos"));
  const limitado = !orcamentos && (!!soTecnicoId || Object.keys(escopo).length > 0);
  const [clientes, colaboradores, tipos, vendedores, contratos, veiculos, locais] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true, ...(limitado && { ordensServico: { some: { AND: [escopo, soTecnicoId ? { atividades: { some: { OR: [{ tecnicoId: soTecnicoId }, { tecnicosEquipe: { some: { tecnicoId: soTecnicoId } } }] } } } : {}] } } }),
        ...(doOrcamento && { orcamentos: { some: { vendedorId: ctx.quem.id ?? "" } } }) },
      select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" },
    }),
    soTecnicoId ? [] : prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    orcamentos && !doOrcamento ? prisma.usuario.findMany({ where: { empresaId, orcamentosVendidos: { some: filtroOrcamentos(ctx.quem) } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }) : [],
    aba === "prazos" ? prisma.contrato.findMany({
      where: { empresaId, ...(limitado && { ordensServico: { some: { AND: [escopo, whereOsDosColaboradores(soTecnicoId ? [soTecnicoId] : [])] } } }) }, select: { id: true, numero: true }, orderBy: { numero: "desc" },
    }) : [],
    aba === "veiculos" && !soTecnicoId ? prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, modelo: true }, orderBy: { placa: "asc" } }) : [],
    // Com o cliente escolhido, só as localizações dele
    aba === "prazos" ? prisma.unidade.findMany({
      where: { empresaId, ...(ctx.filtros.clienteId && { clienteId: ctx.filtros.clienteId }), ...(limitado && { ordensServico: { some: { AND: [escopo, whereOsDosColaboradores(soTecnicoId ? [soTecnicoId] : [])] } } }) },
      select: { id: true, nome: true, cliente: { select: { nome: true, nomeFantasia: true } } }, orderBy: [{ cliente: { nome: "asc" } }, { nome: "asc" }],
    }) : orcamentos ? prisma.unidade.findMany({
      // As que têm orçamento que a pessoa vê
      where: { empresaId, ...(ctx.filtros.clienteId && { clienteId: ctx.filtros.clienteId }), orcamentos: { some: { AND: [filtroOrcamentos(ctx.quem), soTecnicoId ? { vendedorId: ctx.quem.id ?? "" } : {}] } } },
      select: { id: true, nome: true, cliente: { select: { nome: true, nomeFantasia: true } } }, orderBy: [{ cliente: { nome: "asc" } }, { nome: "asc" }],
    }) : [],
  ]);
  return {
    clientes: opcoesDeClientes(clientes),
    locais: locais.map((l) => ({ value: l.id, label: ctx.filtros.clienteId ? l.nome : `${l.cliente.nomeFantasia || l.cliente.nome} (${l.nome})` })),
    colaboradores: colaboradores.map((t) => ({ value: t.id, label: t.nome })),
    tipos: tipos.map((t) => ({ value: t.id, label: t.nome })),
    vendedores: vendedores.map((v) => ({ value: v.id, label: v.nome })),
    contratos: contratos.map((c) => ({ value: c.id, label: c.numero })),
    veiculos: veiculos.map((v) => ({ value: v.id, label: [v.placa, v.modelo].filter(Boolean).join(" · ") })),
    categorias: aba === "despesas" ? TIPOS_DE_DESPESA : [],
    situacoes: orcamentos ? [...SITUACOES_ORCAMENTO] : [],
  };
}

export interface NomesRelatorio { cliente: string | null; localizacao: string | null; colaborador: string | null; tipo: string | null; listaColab: string | null; listaTipo: string | null; form: string | null; pergunta: string | null; local: string | null; vendedor: string | null; contrato: string | null; veiculo: string | null; categoria: string | null; situacao: string | null; listaVeiculo: string | null; listaCategoria: string | null; listaEquipamento: string | null }

/** Os nomes dos filtros ligados (só da empresa) */
export async function nomesDoRelatorio(ctx: ContextoRelatorio, r: RecorteLista | null): Promise<NomesRelatorio> {
  const { empresaId, filtros: f } = ctx;
  const tecnicos = [...f.tecnicoIds, r?.colab].filter((x): x is string => !!x);
  const tipos = [...f.tipoOsIds, r?.tipo].filter((x): x is string => !!x && x !== SEM_TIPO && x !== VARIOS_TIPOS);
  const local = r?.local && r.local !== COM_LOCAL && r.local !== SEM_LOCAL ? r.local : null;
  const veiculos = [f.veiculoId, r?.veiculo].filter((x): x is string => !!x);
  const [cliente, t, tp, daLista, unidade, vendedor, contrato, vs, equipamento, localizacao] = await Promise.all([
    f.clienteId ? prisma.cliente.findFirst({ where: { empresaId, id: f.clienteId }, select: { nome: true, nomeFantasia: true } }) : null,
    tecnicos.length ? prisma.tecnico.findMany({ where: { empresaId, id: { in: tecnicos } }, select: { id: true, nome: true } }) : [],
    tipos.length ? prisma.tipoOs.findMany({ where: { empresaId, id: { in: tipos } }, select: { id: true, nome: true } }) : [],
    r ? nomesDaLista(empresaId, r) : { form: null, pergunta: null },
    local ? prisma.unidade.findFirst({ where: { empresaId, id: local }, select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : null,
    f.vendedorId ? prisma.usuario.findFirst({ where: { empresaId, id: f.vendedorId }, select: { nome: true } }) : null,
    f.contratoId ? prisma.contrato.findFirst({ where: { empresaId, id: f.contratoId }, select: { numero: true } }) : null,
    veiculos.length ? prisma.veiculo.findMany({ where: { empresaId, id: { in: veiculos } }, select: { id: true, placa: true } }) : [],
    r?.equip ? prisma.equipamento.findFirst({ where: { empresaId, id: r.equip }, select: { nome: true, marca: true, modelo: true, patrimonio: true } }) : null,
    f.unidadeId ? prisma.unidade.findFirst({ where: { empresaId, id: f.unidadeId }, select: { nome: true } }) : null,
  ]);
  const tecnico = (id?: string | null) => (id ? t.find((x) => x.id === id)?.nome ?? null : null);
  const tipo = (id?: string | null) => (!id ? null : id === SEM_TIPO ? "Sem tipo" : id === VARIOS_TIPOS ? "Mais de um tipo" : tp.find((x) => x.id === id)?.nome ?? null);
  const juntos = (ids: string[], nome: (id: string) => string | null) => ids.flatMap((id) => nome(id) ?? []).join(", ") || null;
  const placa = (id?: string | null) => vs.find((x) => x.id === id)?.placa ?? null;
  const categoria = (c?: string | null) => TIPOS_DE_DESPESA.find((x) => x.value === c)?.label ?? null;
  return {
    cliente: cliente ? cliente.nomeFantasia || cliente.nome : null, localizacao: localizacao?.nome ?? null, colaborador: juntos(f.tecnicoIds, tecnico), tipo: juntos(f.tipoOsIds, tipo), listaColab: tecnico(r?.colab), listaTipo: tipo(r?.tipo), ...daLista,
    local: r?.local === COM_LOCAL ? "No mapa" : r?.local === SEM_LOCAL ? "Sem endereço no mapa" : unidade ? `${unidade.cliente.nomeFantasia || unidade.cliente.nome} (${unidade.nome})` : null,
    vendedor: vendedor?.nome ?? null, contrato: contrato?.numero ?? null,
    veiculo: placa(f.veiculoId), categoria: categoria(f.categoria), situacao: SITUACOES_ORCAMENTO.find((s) => s.value === f.situacao)?.label ?? null, listaVeiculo: placa(r?.veiculo), listaCategoria: categoria(r?.cat), listaEquipamento: equipamento ? rotuloDoEquipamento(equipamento) : null,
  };
}

/** O cabeçalho do Exportar: só os filtros que a aba usa */
export function filtrosPorExtenso(aba: AbaRelatorio, periodo: string, n: NomesRelatorio): string[] {
  const texto: Record<ParamFiltro, string | null> = {
    clienteId: n.cliente && `Cliente: ${n.cliente}`, unidadeId: n.localizacao && `Localização: ${n.localizacao}`, tecnicoId: n.colaborador && `Colaboradores: ${n.colaborador}`, tipoOsId: n.tipo && `Tipos de OS: ${n.tipo}`,
    vendedorId: n.vendedor && `Vendedor: ${n.vendedor}`, contratoId: n.contrato && `Contrato: ${n.contrato}`,
    veiculoId: n.veiculo && `Veículo: ${n.veiculo}`, categoria: n.categoria && `Tipo de despesa: ${n.categoria}`, situacao: n.situacao && `Situação: ${n.situacao}`,
  };
  return [`Período: ${periodo}`, ...filtrosDaAba(aba).flatMap((k) => texto[k] ?? [])];
}
