import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { idsSemAcento } from "@/lib/busca-sem-acento";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL, um, variantesDocumento, type MapaOrdem, type ParamsUrl } from "@/lib/listagem";

/**
 * Clientes › Localizações (como no Field): os locais de atendimento de TODOS os clientes numa lista só. Um local é a
 * Unidade do cliente, a mesma da ficha, das OS e dos equipamentos: aqui não há cadastro novo, só a lista.
 */
export const ORDEM_LOCALIZACOES: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  documento: (d) => ({ cnpj: { sort: d, nulls: "last" } }),
  criadoEm: (d) => ({ criadoEm: d }),
  cliente: (d) => ({ cliente: { nome: d } }),
  cidade: (d) => ({ cidade: { sort: d, nulls: "last" } }),
  equipamentos: (d) => ({ equipamentos: { _count: d } }),
};
/** Sem coluna escolhida, as mais novas primeiro, como no Field */
const ORDEM_PADRAO = [{ criadoEm: "desc" }];

export interface LinhaLocalizacao {
  id: string; nome: string; ativo: boolean; principal: boolean;
  clienteId: string; cliente: string;
  /** O endereço da logo do cliente; sem logo, null (a tela mostra as iniciais) */
  clienteLogo: string | null;
  endereco: string | null; cidade: string | null;
  contato: string | null; telefone: string | null;
  equipamentos: number;
  documento: string | null; criadoEm: string;
}

type Endereco = { logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null };
/** "Rua das Flores, 120, sala 3, Centro"; sem logradouro, o que houver; vazio = null */
export function enderecoCurto(u: Endereco): string | null {
  return [[u.logradouro, u.numero].filter(Boolean).join(", "), u.complemento, u.bairro].map((x) => (x ?? "").trim()).filter(Boolean).join(", ") || null;
}

/** A busca: o nome do local, o cliente, o endereço, a cidade, o telefone e o CNPJ, sem ligar para acento */
async function whereBusca(empresaId: string, q: string): Promise<Prisma.UnidadeWhereInput> {
  if (!q) return {};
  const contem = { contains: q, mode: "insensitive" as const };
  const [locais, clientes] = await Promise.all([
    idsSemAcento("Unidade", ["nome", "logradouro", "bairro", "cidade"], empresaId, q), idsSemAcento("Cliente", ["nome", "nomeFantasia"], empresaId, q),
  ]);
  return { OR: [
    { nome: contem }, { logradouro: contem }, { bairro: contem }, { cidade: contem }, { telefone: contem },
    { cliente: { OR: [{ nome: contem }, { nomeFantasia: contem }] } },
    ...[q, ...variantesDocumento(q)].map((d) => ({ cnpj: { contains: d } })),
    ...(locais.length ? [{ id: { in: locais } }] : []), ...(clientes.length ? [{ clienteId: { in: clientes } }] : []),
  ] };
}

const escolhas = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 100);

export interface OpcoesLocalizacoes { clientes: { value: string; label: string }[]; cidades: { value: string; label: string }[] }
/** As opções dos filtros: só o que tem local (o cliente sem local e a cidade sem ninguém não filtram nada) */
export async function opcoesDasLocalizacoes(empresaId: string): Promise<OpcoesLocalizacoes> {
  const [clientes, cidades] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId, unidades: { some: {} } }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
    prisma.unidade.groupBy({ by: ["cidade"], where: { empresaId, cidade: { not: null } } }),
  ]);
  // "Recife" e "RECIFE" são a mesma cidade para quem escolhe: uma opção só
  const nomes = new Map<string, string>();
  for (const { cidade } of cidades) { const c = (cidade ?? "").trim(); if (c && !nomes.has(c.toLowerCase())) nomes.set(c.toLowerCase(), c); }
  return { clientes: opcoesDeClientes(clientes), cidades: [...nomes.values()].sort((a, b) => a.localeCompare(b, "pt-BR")).map((c) => ({ value: c, label: c })) };
}

/** `tudo`: a lista inteira do filtro, para a planilha */
export async function carregarLocalizacoes(empresaId: string, sp: ParamsUrl, { tudo = false }: { tudo?: boolean } = {}): Promise<{ linhas: LinhaLocalizacao[]; total: number; pagina: number; porPagina: number }> {
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const inativos = um(sp.inativos) === "1", clientes = escolhas(um(sp.cliente)), cidades = escolhas(um(sp.cidade));
  const where: Prisma.UnidadeWhereInput = {
    empresaId,
    // O local de cliente inativo é inativo: não recebe atendimento
    ...(inativos ? { OR: [{ ativo: false }, { cliente: { ativo: false } }] } : { ativo: true, cliente: { ativo: true } }),
    AND: [
      await whereBusca(empresaId, um(sp.q).trim()),
      clientes.length ? { clienteId: { in: clientes } } : {},
      cidades.length ? { OR: cidades.map((c) => ({ cidade: { equals: c, mode: "insensitive" as const } })) } : {},
    ],
  };
  const total = await prisma.unidade.count({ where });
  const pagina = paginaValida(pedida, porPagina, total);
  const locais = total === 0 ? [] : await prisma.unidade.findMany({
    where, orderBy: ordemPrisma(lerOrdem(sp, ORDEM_LOCALIZACOES), ORDEM_LOCALIZACOES, ORDEM_PADRAO) as Prisma.UnidadeOrderByWithRelationInput[], ...(tudo ? {} : janela(pagina, porPagina)),
    select: {
      id: true, nome: true, ativo: true, principal: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, telefone: true, cnpj: true, criadoEm: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, ativo: true, atualizadoEm: true } },
      contatoResponsavel: { select: { nome: true, telefone: true, whatsapp: true, ativo: true } },
      // Só os ativos: o mesmo número da aba Vínculos do local
      _count: { select: { equipamentos: { where: { ativo: true } } } },
    },
  });
  // Só quem tem logo, e só para a página da tela: a imagem vem por /api/clientes/[id]/logo, como na lista de Clientes
  const comLogo = tudo || !locais.length ? [] : await prisma.cliente.findMany({
    where: { empresaId, id: { in: [...new Set(locais.map((u) => u.cliente.id))] }, logo: { startsWith: "data:image/" }, NOT: { logo: { startsWith: "data:image/heic" } } }, select: { id: true },
  });
  const temLogo = new Set(comLogo.map((c) => c.id));
  return {
    total, pagina, porPagina,
    linhas: locais.map((u) => {
      const contato = u.contatoResponsavel?.ativo ? u.contatoResponsavel : null;
      return {
        id: u.id, nome: u.nome, ativo: u.ativo && u.cliente.ativo, principal: u.principal,
        clienteId: u.cliente.id, cliente: (u.cliente.nomeFantasia ?? "").trim() || u.cliente.nome,
        clienteLogo: temLogo.has(u.cliente.id) ? `/api/clientes/${u.cliente.id}/logo?v=${u.cliente.atualizadoEm.getTime()}` : null,
        endereco: enderecoCurto(u), cidade: [u.cidade, u.estado].filter(Boolean).join("/") || null,
        contato: contato?.nome ?? null, telefone: u.telefone || contato?.telefone || contato?.whatsapp || null,
        equipamentos: u._count.equipamentos, documento: u.cnpj, criadoEm: u.criadoEm.toISOString(),
      };
    }),
  };
}
