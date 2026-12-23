/**
 * O histórico fora do Financeiro (lib/auditoria/trilha), com as mesmas linhas de components/historico/historico-view:
 *  - Configurações › Histórico (`historicoDeConfiguracoes`): acesso, cadastros, exportações…, só para o administrador;
 *  - a ficha do produto ou serviço (`historicoDePreco`): só o preço dele.
 * Somente leitura e sempre filtrado pela empresa da sessão.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { idsSemAcento, tirarAcento } from "@/lib/busca-sem-acento";
import { podeExportar } from "@/lib/exportacao/arquivos";
import { ordenarHistorico, type LinhaHistorico } from "@/lib/financeiro/historico";
import { itensDoReajuste, textoDoReajuste, type TipoReajuste } from "@/lib/produtos/reajuste";
import { formatarData } from "@/lib/utils";
import { lerTrilha, mudou, tipoDoPreco, TIPOS_CONFIGURACOES } from "@/lib/auditoria/trilha";

/** Quem agiu e não é usuário desta empresa: o atendimento do Frivo, sem o nome da pessoa */
export const SUPORTE_FRIVO = "Suporte do Frivo";
/** O valor do filtro Pessoa para o suporte */
const PESSOA_SUPORTE = "suporte";

/** O nome de cada usuário da empresa entre os ids (quem não volta é de fora dela) */
export async function nomesDaEmpresa(empresaId: string, ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((i): i is string => !!i))];
  if (!unicos.length) return new Map();
  return new Map((await prisma.usuario.findMany({ where: { empresaId, id: { in: unicos } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
}
export const quemFez = (id: string | null, nomes: Map<string, string>) => (id ? nomes.get(id) ?? SUPORTE_FRIVO : null);

const SELECT = { id: true, tipo: true, detalhe: true, usuarioId: true, criadoEm: true } as const;
type EventoGravado = Prisma.EmpresaEventoGetPayload<{ select: typeof SELECT }>;

export function linhaDaTrilha(t: EventoGravado, nomes: Map<string, string>): LinhaHistorico {
  const { acao, mudancas } = lerTrilha(t.tipo, t.detalhe);
  return {
    id: `trilha:${t.id}`, fonte: "trilha", quando: t.criadoEm.toISOString(), usuario: quemFez(t.usuarioId, nomes),
    acao, detalhe: mudancas.join("; ") || null, mudancas, valor: null, sentido: null, href: null, lado: null,
  };
}

/** O papel conferido no BANCO, não no cookie (que pode estar velho): administrador ativo desta empresa */
export async function podeVerHistoricoDeConfiguracoes(u: { id: string; empresaId: string }): Promise<boolean> {
  const atual = await prisma.usuario.findFirst({ where: { id: u.id, empresaId: u.empresaId, ativo: true }, select: { role: true } });
  return !!atual && podeExportar(atual.role);
}

export interface FiltroHistorico {
  gte?: Date | null; lt?: Date | null; q: string; pessoa: string; tipo: string; dir: "asc" | "desc"; pagina: number; porPagina: number;
}

/** Uma página do histórico de Configurações, com as opções do filtro Pessoa */
export async function historicoDeConfiguracoes(empresaId: string, f: FiltroHistorico) {
  const usuarios = await prisma.usuario.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } });
  const nomes = new Map(usuarios.map((u) => [u.id, u.nome]));
  const daEmpresa = usuarios.map((u) => u.id);
  const doSuporte: Prisma.EmpresaEventoWhereInput = { AND: [{ usuarioId: { not: null } }, { usuarioId: { notIn: daEmpresa } }] };
  const todos = TIPOS_CONFIGURACOES.map((t) => t.value);

  const e: Prisma.EmpresaEventoWhereInput[] = [];
  if (f.pessoa) e.push(f.pessoa === PESSOA_SUPORTE ? doSuporte : { usuarioId: f.pessoa });
  const q = f.q.trim();
  if (q) {
    const pessoas = usuarios.filter((u) => tirarAcento(u.nome).includes(tirarAcento(q))).map((u) => u.id);
    e.push({ OR: [
      { detalhe: { contains: q, mode: "insensitive" } }, { id: { in: await idsSemAcento("EmpresaEvento", ["detalhe"], empresaId, q) } }, { usuarioId: { in: pessoas } },
    ] });
  }
  const where: Prisma.EmpresaEventoWhereInput = {
    empresaId, tipo: { in: todos.includes(f.tipo) ? [f.tipo] : todos },
    ...((f.gte || f.lt) && { criadoEm: { ...(f.gte && { gte: f.gte }), ...(f.lt && { lt: f.lt }) } }),
    AND: e,
  };
  const [total, suporte] = await Promise.all([
    prisma.empresaEvento.count({ where }),
    prisma.empresaEvento.findFirst({ where: { empresaId, tipo: { in: todos }, ...doSuporte }, select: { id: true } }),
  ]);
  const pagina = Math.min(Math.max(1, f.pagina), Math.max(1, Math.ceil(total / f.porPagina)));
  const eventos = await prisma.empresaEvento.findMany({
    where, orderBy: [{ criadoEm: f.dir }, { id: f.dir }], skip: (pagina - 1) * f.porPagina, take: f.porPagina, select: SELECT,
  });
  return {
    linhas: eventos.map((t) => linhaDaTrilha(t, nomes)), total, pagina,
    pessoas: [
      ...usuarios.map((u) => ({ value: u.id, label: u.ativo ? u.nome : `${u.nome} (inativo)` })),
      ...(suporte ? [{ value: PESSOA_SUPORTE, label: SUPORTE_FRIVO }] : []),
    ],
  };
}

/** Os registros mais recentes que a ficha mostra */
export const LIMITE_PRECOS = 200;

/** O histórico de preço de um produto ou serviço, do mais recente para o mais antigo; null = não é desta empresa */
export async function historicoDePreco(empresaId: string, entidade: "produtos" | "servicos", id: string): Promise<LinhaHistorico[] | null> {
  const onde = { where: { id, empresaId }, select: { id: true } };
  if (!(entidade === "produtos" ? await prisma.produto.findFirst(onde) : await prisma.servico.findFirst(onde))) return null;
  const [eventos, reajustes] = await Promise.all([
    prisma.empresaEvento.findMany({ where: { empresaId, tipo: tipoDoPreco(id) }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: LIMITE_PRECOS, select: SELECT }),
    // O reajuste em lote já guardava o antes e o depois de cada produto, inclusive os de antes desta tela
    entidade === "produtos" ? prisma.produtoReajustePreco.findMany({
      where: { empresaId, itens: { array_contains: [{ produtoId: id }] } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: LIMITE_PRECOS,
    }) : [],
  ]);
  const nomes = await nomesDaEmpresa(empresaId, [...eventos, ...reajustes].map((x) => x.usuarioId));
  const linhas = eventos.map((t) => linhaDaTrilha(t, nomes));
  for (const r of reajustes) {
    const i = itensDoReajuste(r.itens).find((x) => x.produtoId === id);
    if (!i) continue;
    const mudancas = [
      mudou("Valor de venda", i.antes, i.depois, "moeda"), textoDoReajuste(r.tipo as TipoReajuste, Number(r.valor)),
      r.motivo ? `Motivo: ${r.motivo}` : null, r.desfeitoEm ? `Reajuste desfeito em ${formatarData(r.desfeitoEm)}` : null,
    ].filter((m): m is string => !!m);
    linhas.push({
      id: `reajuste:${r.id}`, fonte: "trilha", quando: r.criadoEm.toISOString(), usuario: quemFez(r.usuarioId, nomes),
      acao: "Reajustou o preço em lote", detalhe: mudancas.join("; "), mudancas, valor: null, sentido: null, href: null, lado: null,
    });
  }
  return ordenarHistorico(linhas).slice(0, LIMITE_PRECOS);
}
