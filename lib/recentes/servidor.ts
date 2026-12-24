import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { filtroOrcamentos, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { pode, type Acao } from "@/lib/permissoes";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { CHAVE_RECENTES, comNovoAcesso, lerAcessos, type TipoRecente } from "@/lib/recentes/regras";

/** O registro pronto para o cartão: o nome de agora e o endereço da ficha */
export interface RegistroRecente { tipo: TipoRecente; id: string; em: string; titulo: string; detalhe: string | null; href: string }

/** Anota o registro que a pessoa abriu. Não confere se ele existe: quem mostra confere, com a permissão de agora */
export async function registrarAcesso(usuarioId: string, novo: { tipo: TipoRecente; id: string }, agora = new Date()): Promise<void> {
  const onde = { usuarioId_chave: { usuarioId, chave: CHAVE_RECENTES } };
  const atual = await prisma.preferenciaUsuario.findUnique({ where: onde, select: { valor: true } });
  const valor = { itens: comNovoAcesso(lerAcessos(atual?.valor), novo, agora).map((a) => ({ ...a })) };
  await prisma.preferenciaUsuario.upsert({ where: onde, create: { usuarioId, chave: CHAVE_RECENTES, valor }, update: { valor } });
}

/** A permissão da ficha de cada tipo (a mesma da tela que o cartão abre) */
const EXIGE: Record<TipoRecente, [string, Acao]> = {
  cliente: ["clientes", "visualizar"], ordem: ["ordens", "visualizar"], orcamento: ["orcamentos", "visualizar"], contrato: ["contratos", "visualizar"],
  equipamento: ["equipamentos", "visualizar"], projeto: ["projetos", "visualizar"], veiculo: ["veiculos", "visualizar"], colaborador: ["equipes", "gerenciar"],
};

type Achado = { id: string; titulo: string; detalhe: string | null };
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? (c.nomeFantasia ?? "").trim() || c.nome : null);
const cliente = { select: { nome: true, nomeFantasia: true } } as const;

/**
 * Os últimos registros que a pessoa abriu e ainda pode ver: só da empresa dela, com a permissão da ficha, o módulo
 * ligado e "Ver só os próprios". O que foi excluído ou deixou de ser visto não aparece.
 */
export async function listarRecentes(u: QuemVe & { id?: string | null; empresaId: string }, limite?: number): Promise<RegistroRecente[]> {
  if (!u.id) return [];
  const [pref, desligados] = await Promise.all([
    prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: u.id, chave: CHAVE_RECENTES } }, select: { valor: true } }),
    modulosDesligados(u.empresaId),
  ]);
  const acessos = lerAcessos(pref?.valor).filter((a) => {
    const [modulo, acao] = EXIGE[a.tipo];
    return pode(u.permissoes, modulo, acao, u.role ?? undefined) && !permissaoDeModuloDesligado(desligados, modulo, acao);
  });
  if (!acessos.length) return [];
  const empresaId = u.empresaId;
  const ids = (t: TipoRecente) => acessos.filter((a) => a.tipo === t).map((a) => a.id);
  const buscar = <T,>(t: TipoRecente, ler: (id: { in: string[] }) => Promise<T[]>, vira: (x: T) => Achado): Promise<[TipoRecente, Achado[]]> => {
    const meus = ids(t);
    return meus.length ? ler({ in: meus }).then((l) => [t, l.map(vira)]) : Promise.resolve([t, []]);
  };
  const achados = await Promise.all([
    buscar("cliente", (id) => prisma.cliente.findMany({ where: { id, empresaId }, select: { id: true, nome: true, nomeFantasia: true } }),
      (c) => ({ id: c.id, titulo: nomeCliente(c)!, detalhe: null })),
    buscar("ordem", (id) => prisma.ordemServico.findMany({ where: { AND: [{ id, empresaId }, filtroOrdens(u)] }, select: { id: true, numero: true, chamadoNumero: true, cliente } }),
      (o) => ({ id: o.id, titulo: rotuloDaOs(o.chamadoNumero ?? o.numero), detalhe: nomeCliente(o.cliente) })),
    buscar("orcamento", (id) => prisma.orcamento.findMany({ where: { AND: [{ id, empresaId }, filtroOrcamentos(u)] }, select: { id: true, codigo: true, cliente } }),
      (o) => ({ id: o.id, titulo: o.codigo, detalhe: nomeCliente(o.cliente) })),
    buscar("contrato", (id) => prisma.contrato.findMany({ where: { id, empresaId }, select: { id: true, numero: true, cliente } }),
      (c) => ({ id: c.id, titulo: c.numero, detalhe: nomeCliente(c.cliente) })),
    buscar("equipamento", (id) => prisma.equipamento.findMany({ where: { id, empresaId }, select: { id: true, nome: true, marca: true, modelo: true, unidade: { select: { cliente } } } }),
      (e) => ({ id: e.id, titulo: nomeOuFabricante(e), detalhe: nomeCliente(e.unidade?.cliente) })),
    buscar("projeto", (id) => prisma.projeto.findMany({ where: { id, empresaId }, select: { id: true, numero: true, titulo: true, cliente } }),
      (p) => ({ id: p.id, titulo: p.titulo || p.numero, detalhe: nomeCliente(p.cliente) })),
    buscar("veiculo", (id) => prisma.veiculo.findMany({ where: { id, empresaId }, select: { id: true, placa: true, marca: true, modelo: true } }),
      (v) => ({ id: v.id, titulo: v.placa, detalhe: [v.marca, v.modelo].filter(Boolean).join(" ") || null })),
    buscar("colaborador", (id) => prisma.tecnico.findMany({ where: { id, empresaId }, select: { id: true, nome: true } }),
      (t) => ({ id: t.id, titulo: t.nome, detalhe: null })),
  ]);
  const porChave = new Map(achados.flatMap(([tipo, l]) => l.map((x) => [`${tipo}:${x.id}`, x] as const)));
  return acessos.flatMap((a) => {
    const x = porChave.get(`${a.tipo}:${a.id}`);
    return x ? [{ ...a, titulo: x.titulo, detalhe: x.detalhe, href: hrefDoRecente(a.tipo, a.id) }] : [];
  }).slice(0, limite);
}

export function hrefDoRecente(tipo: TipoRecente, id: string): string {
  const PASTA: Record<TipoRecente, string> = {
    cliente: "clientes", ordem: "ordens", orcamento: "orcamentos", contrato: "contratos", equipamento: "equipamentos", projeto: "projetos", veiculo: "veiculos", colaborador: "colaboradores",
  };
  // Veículo e colaborador não têm ficha em consulta: abrem na de edição, como nas listas
  return `/${PASTA[tipo]}/${id}${tipo === "veiculo" || tipo === "colaborador" ? "/editar" : ""}`;
}
