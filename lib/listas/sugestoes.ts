/**
 * Sugestões da busca das listas (typeahead): as ~5 que mais combinam com o que se digita.
 * Usa o MESMO `where` de cada lista (com os filtros padrão dela) — a sugestão nunca mostra algo
 * que a lista não acharia. Empresa sempre da sessão; permissão = ver o módulo da lista.
 * Devolve só id, rótulo, um detalhe curto e o link do registro (nada além do que a lista mostra).
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { BUSCA_SEM_ACENTO, ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { whereClientes, whereContratos, whereOrcamentos, whereOrdens, wherePedidosCompra } from "@/lib/listas/filtros";
import { lerFiltros, montarWhere } from "@/lib/equipamento-listagem";
import { lerFiltrosVeiculos, montarWhereVeiculos } from "@/lib/veiculo-listagem";
import { lerFiltrosColaboradores, montarWhereColaboradores } from "@/lib/colaborador-listagem";
import { MIN_LETRAS_BUSCA, ranquearSugestoes, type Sugestao } from "@/lib/listagem";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { whereEstoque } from "@/lib/estoque/servidor";
import { dataBR, lerFiltrosPmoc, wherePmoc } from "@/lib/pmoc";
import { formatarQtd } from "@/lib/estoque/regras";
import { ocultaDadosPessoais, pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { comEscopo, filtroOrcamentos, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { clienteELocal } from "@/lib/listas/busca-os";
import { donosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { LIMITE_POR_GRUPO } from "@/lib/busca/global";
import { osNaPesquisa } from "@/lib/busca/notas";
import { telefoneAchado, telefoneBuscado } from "@/lib/clientes/busca-telefone";
import { enderecoDaGaveta } from "@/lib/equipes/endereco";
import { hojeISO, lerFiltrosProjetos, whereProjetos } from "@/lib/projetos/regras";

/** Quantos candidatos o banco devolve antes de ranquear (os 5 melhores saem daqui). Com 50, a OS 12 de uma empresa com 10 mil OS ficava atrás das 50 mais novas que têm "12" no número */
const CANDIDATOS = 2000;

/**
 * Quem busca e de onde (auditoria 05/12, D1):
 *  - `quem`: o escopo "Ver só os próprios" (COM-1) de OS e de orçamentos, a mesma regra da lista;
 *  - `todoPeriodo`: a busca do topo acha a OS de qualquer período (a lista de OS abre no mês corrente).
 */
export interface ContextoBusca { quem?: QuemVe | null; todoPeriodo?: boolean }

interface DefSugestao {
  /** Módulo da permissão "visualizar" */
  modulo: string;
  /** Empate fica na ordem do banco (a mais nova primeiro): das 65 OS do mesmo prédio, a sugestão traz as últimas */
  recentesPrimeiro?: boolean;
  /**
   * Permissão que a página do `href` exige, quando é mais que ver a lista. Sem ela a sugestão vai
   * sem link e a tela a usa só como filtro (auditoria 05/12, E4).
   */
  abrir?: { modulo: string; acao: Acao };
  buscar: (empresaId: string, q: string, ctx?: ContextoBusca) => Promise<Sugestao[]>;
}

const p = prisma as any;

export const SUGESTOES: Record<string, DefSugestao> = {
  clientes: {
    modulo: "clientes",
    buscar: async (empresaId, q) => {
      // Pesquisa por telefone: o número (e de quem é) no lugar do CNPJ, para reconhecer quem está ligando
      const fone = telefoneBuscado(q);
      const numeros = fone ? {
        telefone: true, celular: true, whatsappFaturamento: true, unidades: { select: { nome: true, telefone: true } },
        contatosCliente: { where: { ativo: true }, select: { nome: true, telefone: true, whatsapp: true } },
      } : {};
      return (await p.cliente.findMany({
        where: whereClientes(empresaId, { busca: q }, await BUSCA_SEM_ACENTO.clientes(empresaId, q)).where, select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, ...numeros },
        orderBy: [{ nome: "asc" }, { id: "asc" }], take: CANDIDATOS,
      })).map((c: any) => ({ id: c.id, rotulo: c.nome, detalhe: (fone && telefoneAchado(c, fone)) || c.cpfCnpj, href: `/clientes/${c.id}` }));
    },
  },
  ordens: {
    modulo: "ordens",
    recentesPrimeiro: true,
    // Na pesquisa do topo, as em aberto primeiro, da visita mais perto de agora, e a última concluída (lib/busca/notas)
    buscar: async (empresaId, q, ctx) => ((os: any[]) => (ctx?.todoPeriodo ? osNaPesquisa(os, LIMITE_POR_GRUPO) : os))(await p.ordemServico.findMany({
      where: comEscopo(await ignorarAcento("OrdemServico", empresaId, whereOrdens(empresaId, { busca: q, ...(ctx?.todoPeriodo ? { periodo: "todos" } : {}) }, undefined, null, await donosDoTelefone(empresaId, q))), filtroOrdens(ctx?.quem)), select: { id: true, numero: true, status: true, previsaoConclusao: true, cliente: { select: { nome: true } }, unidade: { select: { nome: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((o: any) => ({ id: o.id, rotulo: rotuloDaOs(o.numero), detalhe: clienteELocal(o.cliente?.nome, o.unidade?.nome, q), href: `/ordens/${o.id}` })),
  },
  orcamentos: {
    modulo: "orcamentos",
    buscar: async (empresaId, q, ctx) => (await p.orcamento.findMany({
      where: comEscopo(await ignorarAcento("Orcamento", empresaId, whereOrcamentos(empresaId, { busca: q })), filtroOrcamentos(ctx?.quem)), select: { id: true, codigo: true, nome: true, cliente: { select: { nome: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((o: any) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}`, detalhe: o.cliente?.nome ?? null, href: `/orcamentos/${o.id}` })),
  },
  contratos: {
    modulo: "contratos",
    buscar: async (empresaId, q) => (await p.contrato.findMany({
      where: await ignorarAcento("Contrato", empresaId, whereContratos(empresaId, { busca: q })), select: { id: true, numero: true, cliente: { select: { nome: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((c: any) => ({ id: c.id, rotulo: `Contrato ${c.numero}`, detalhe: c.cliente?.nome ?? null, href: `/contratos/${c.id}` })),
  },
  equipamentos: {
    modulo: "equipamentos",
    buscar: async (empresaId, q) => (await p.equipamento.findMany({
      where: montarWhere(empresaId, lerFiltros({ q }), {}, undefined, await BUSCA_SEM_ACENTO.equipamentos(empresaId, q)), select: { id: true, nome: true, marca: true, modelo: true, unidade: { select: { cliente: { select: { nome: true } } } } },
      orderBy: [{ nome: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((e: any) => ({ id: e.id, rotulo: nomeOuFabricante(e), detalhe: e.unidade?.cliente?.nome ?? null, href: `/equipamentos/${e.id}` })),
  },
  veiculos: {
    modulo: "veiculos",
    buscar: async (empresaId, q) => (await p.veiculo.findMany({
      where: montarWhereVeiculos(empresaId, lerFiltrosVeiculos({ q }), {}, undefined, await BUSCA_SEM_ACENTO.veiculos(empresaId, q)), select: { id: true, placa: true, modelo: true, marca: true },
      orderBy: [{ placa: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((v: any) => ({ id: v.id, rotulo: v.placa, detalhe: [v.marca, v.modelo].filter(Boolean).join(" "), href: `/veiculos/${v.id}/editar` })),
  },
  colaboradores: {
    modulo: "equipes",
    abrir: { modulo: "equipes", acao: "gerenciar" },
    buscar: async (empresaId, q, ctx) => (await p.tecnico.findMany({
      where: montarWhereColaboradores(empresaId, { ...lerFiltrosColaboradores({ q }), semDadosPessoais: ocultaDadosPessoais(ctx?.quem?.permissoes, ctx?.quem?.role ?? undefined) }, {}, [], await BUSCA_SEM_ACENTO.colaboradores(empresaId, q)), select: { id: true, nome: true, cargo: { select: { nome: true } } },
      orderBy: [{ nome: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((t: any) => ({ id: t.id, rotulo: t.nome, detalhe: t.cargo?.nome ?? null, href: `/colaboradores/${t.id}/editar` })),
  },
  pmoc: {
    modulo: "pmoc",
    buscar: async (empresaId, q) => (await p.pmoc.findMany({
      where: await ignorarAcento("Pmoc", empresaId, wherePmoc(empresaId, lerFiltrosPmoc({ busca: q }))), select: { id: true, nome: true, dataExpiracao: true, cliente: { select: { nome: true, nomeFantasia: true } } },
      orderBy: [{ dataExpiracao: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((x: any) => ({ id: x.id, rotulo: x.nome, detalhe: `${x.cliente ? nomeExibido(x.cliente) : ""} · vence ${dataBR(x.dataExpiracao)}`.trim(), href: `/pmoc/${x.id}` })),
  },
  "pedidos-compra": {
    modulo: "compras",
    buscar: async (empresaId, q) => (await p.pedidoCompraInterno.findMany({
      where: await ignorarAcento("PedidoCompraInterno", empresaId, wherePedidosCompra(empresaId, { q })), select: { id: true, numero: true, itens: { select: { descricao: true }, take: 2, orderBy: { id: "asc" } }, fornecedor: { select: { nome: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((x: any) => ({ id: x.id, rotulo: `${x.numero} · ${x.itens.map((i: any) => i.descricao).join(", ")}`, detalhe: x.fornecedor?.nome ?? null, href: `/compras/pedidos/${x.id}` })),
  },
  // VO-32 (varredura de 22/12): a busca de Obras pedia "projetos" e recebia 404 (erro no console a cada letra)
  projetos: {
    modulo: "projetos",
    buscar: async (empresaId, q) => (await p.projeto.findMany({
      where: await ignorarAcento("Projeto", empresaId, whereProjetos(empresaId, lerFiltrosProjetos({ busca: q }), hojeISO())), select: { id: true, numero: true, titulo: true, cliente: { select: { nome: true, nomeFantasia: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((x: any) => ({ id: x.id, rotulo: `${x.numero} · ${x.titulo}`, detalhe: x.cliente ? nomeExibido(x.cliente) : null, href: `/projetos/${x.id}` })),
  },
  estoque: {
    modulo: "estoque",
    buscar: async (empresaId, q) => (await p.produto.findMany({
      where: await ignorarAcento("Produto", empresaId, whereEstoque(empresaId, { busca: q })), select: { id: true, nome: true, unidade: true, saldo: true },
      orderBy: [{ nome: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((x: any) => ({ id: x.id, rotulo: x.nome, detalhe: `saldo ${formatarQtd(Number(x.saldo))} ${x.unidade}`, href: `/estoque/${x.id}` })),
  },
  equipes: {
    modulo: "equipes",
    abrir: { modulo: "equipes", acao: "gerenciar" },
    buscar: async (empresaId, q) => (await p.equipe.findMany({
      where: { empresaId, nome: { contains: q, mode: "insensitive" } }, select: { id: true, nome: true, status: true },
      orderBy: [{ nome: "asc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((e: any) => ({ id: e.id, rotulo: e.nome, detalhe: e.status === "ATIVA" ? null : "inativa",
      // EQ-07: a ativa abre no montador (nome e membros); a inativa, na ficha (onde se reativa)
      href: e.status === "ATIVA" ? enderecoDaGaveta({ q: e.nome }) : `/equipes/${e.id}/editar` })),
  },
  // UX-4 (Y4): busca live de Medições (o where espelha a busca da lista)
  medicoes: {
    modulo: "financeiro",
    buscar: async (empresaId, q) => (await p.medicao.findMany({
      where: {
        empresaId,
        OR: [
          { numero: { contains: q, mode: "insensitive" } },
          { descricao: { contains: q, mode: "insensitive" } },
          { cliente: { nome: { contains: q, mode: "insensitive" } } },
          { cliente: { nomeFantasia: { contains: q, mode: "insensitive" } } },
        ],
      },
      select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: CANDIDATOS,
    })).map((m: any) => ({ id: m.id, rotulo: m.numero, detalhe: m.cliente ? nomeExibido(m.cliente) : null, href: `/financeiro/faturas/${m.id}` })),
  },
};

export const ehListaSugestao = (v: string) => Object.prototype.hasOwnProperty.call(SUGESTOES, v);

/**
 * Quem pergunta: o link de cada sugestão só vai se ele puder abrir a página (`abrir`); o `id` limita OS e
 * orçamentos ao escopo "Ver só os próprios" (com a marca e sem id, nada aparece).
 */
export interface QuemSugere { permissoes: Permissoes | null | undefined; role?: string; id?: string | null }

export async function sugerir(lista: string, empresaId: string, q: string, quem: QuemSugere, opcoes: { todoPeriodo?: boolean } = {}): Promise<Sugestao[]> {
  const termo = q.trim().slice(0, 100);
  if (termo.length < MIN_LETRAS_BUSCA) return [];
  const def = SUGESTOES[lista];
  const sugestoes = ranquearSugestoes(await def.buscar(empresaId, termo, { quem, todoPeriodo: opcoes.todoPeriodo }), termo, { recentesPrimeiro: def.recentesPrimeiro });
  if (!def.abrir || pode(quem.permissoes, def.abrir.modulo, def.abrir.acao, quem.role)) return sugestoes;
  return sugestoes.map((s) => ({ ...s, href: null }));
}
