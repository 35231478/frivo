/**
 * PMOC do zero (servidor): o pedido de assinatura dos planos do contrato e a assinatura do cliente. As regras estão em
 * lib/pmoc-assinatura. O escritório é sempre preso à empresa de quem pede; o cliente entra só pelo token do pedido.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { contarCobertos, dataISO, efeitoDoContrato } from "@/lib/pmoc";
import { registrarHistorico, tokenDoPlano } from "@/lib/pmoc-documento-server";
import { impressaoDoConteudo, SEM_ASSINATURA, type AssinaturaDoPlano } from "@/lib/pmoc-assinatura";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

const SELECT_CONTEUDO = {
  id: true, dataInicio: true, dataExpiracao: true, rtNome: true, rtCrea: true, artNumero: true, descricao: true,
  equipamentos: { select: { equipamentoId: true } },
  cronograma: { where: { ativo: true }, select: { tipoOsId: true, tipoEquipamentoId: true, equipamentoId: true, dataInicio: true, intervaloMeses: true } },
} as const;

type LinhaConteudo = {
  dataInicio: Date; dataExpiracao: Date; rtNome: string | null; rtCrea: string | null; artNumero: string | null; descricao: string | null;
  equipamentos: { equipamentoId: string }[];
  cronograma: { tipoOsId: string; tipoEquipamentoId: string | null; equipamentoId: string | null; dataInicio: Date; intervaloMeses: number }[];
};
const impressao = (p: LinhaConteudo) => impressaoDoConteudo({
  dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)!, rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, descricao: p.descricao,
  equipamentos: p.equipamentos.map((e) => e.equipamentoId),
  cronograma: p.cronograma.map((i) => ({ ...i, dataInicio: dataISO(i.dataInicio)! })),
});

export class ErroAssinaturaPmoc extends Error {
  /** `extra`: vai no corpo da resposta, para a tela saber o que fazer (lib/publico/ja-respondido) */
  constructor(message: string, public status = 400, public extra: { jaRespondido?: true; planosMudaram?: true } = {}) { super(message); }
}

/** A última assinatura do cliente em cada plano, e se o plano mudou depois dela */
export async function assinaturasDosPlanos(empresaId: string, pmocIds: string[]): Promise<Map<string, AssinaturaDoPlano & { cpf: string | null; imagem: string | null }>> {
  const r = new Map<string, AssinaturaDoPlano & { cpf: string | null; imagem: string | null }>();
  if (!pmocIds.length) return r;
  const linhas = await prisma.pmocAssinaturaPlano.findMany({
    where: { pmocId: { in: pmocIds }, assinatura: { empresaId, assinadoEm: { not: null } } },
    orderBy: { assinatura: { assinadoEm: "desc" } },
    select: { pmocId: true, impressao: true, assinaturaId: true },
  });
  const ultima = new Map<string, (typeof linhas)[number]>();
  for (const l of linhas) if (!ultima.has(l.pmocId)) ultima.set(l.pmocId, l);
  if (!ultima.size) return r;
  const [planos, assinaturas] = await Promise.all([
    prisma.pmoc.findMany({ where: { empresaId, id: { in: [...ultima.keys()] } }, select: SELECT_CONTEUDO }),
    prisma.pmocAssinatura.findMany({ where: { id: { in: [...new Set([...ultima.values()].map((l) => l.assinaturaId))] } }, select: { id: true, nome: true, cpf: true, assinadoEm: true, assinatura: true } }),
  ]);
  for (const p of planos) {
    const l = ultima.get(p.id)!, a = assinaturas.find((x) => x.id === l.assinaturaId)!;
    r.set(p.id, { situacao: impressao(p) === l.impressao ? "ASSINADO" : "ALTERADO", nome: a.nome, em: a.assinadoEm!.toISOString(), cpf: a.cpf, imagem: a.assinatura });
  }
  return r;
}

/** Só o que a tela mostra (sem CPF nem imagem) */
export const paraATela = (a: AssinaturaDoPlano | undefined): AssinaturaDoPlano => (a ? { situacao: a.situacao, nome: a.nome, em: a.em } : SEM_ASSINATURA);

const doContrato = (empresaId: string, contratoId: string) => ({ empresaId, contratoId, ativo: true, status: "PUBLICADO" as const });

/**
 * O link de assinatura do contrato: reaproveita o pedido ainda sem assinatura (e renova a validade); senão cria um. Sem
 * plano publicado não há o que assinar (409). Contrato de outra empresa: 404.
 */
export async function pedirAssinatura(empresaId: string, contratoId: string, usuarioId: string): Promise<{ token: string; planos: number; clienteId: string }> {
  const contrato = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { id: true, clienteId: true, status: true } });
  if (!contrato) throw new ErroAssinaturaPmoc("Contrato não encontrado. Atualize a página.", 404);
  if (efeitoDoContrato(contrato) === "ENCERRADO") throw new ErroAssinaturaPmoc("Contrato cancelado ou encerrado: os planos não recebem assinatura.", 409);
  const planos = await prisma.pmoc.findMany({ where: doContrato(empresaId, contratoId), select: { id: true } });
  if (!planos.length) throw new ErroAssinaturaPmoc("Nenhum plano publicado neste contrato. Publique antes de pedir a assinatura.", 409);
  await Promise.all(planos.map((p) => tokenDoPlano(p.id))); // o link de cada documento, para o cliente conferir
  const token = await prisma.$transaction(async (tx) => {
    // Dois cliques ao mesmo tempo: o segundo espera e recebe o mesmo link
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-assinatura:${empresaId}:${contratoId}`}))`;
    const aberto = await tx.pmocAssinatura.findFirst({ where: { empresaId, contratoId, assinadoEm: null }, orderBy: { enviadoEm: "desc" }, select: { id: true, token: true } });
    if (aberto) { await tx.pmocAssinatura.update({ where: { id: aberto.id }, data: { enviadoEm: new Date() } }); return aberto.token; }
    const novo = randomBytes(24).toString("base64url");
    await tx.pmocAssinatura.create({ data: { empresaId, contratoId, token: novo, criadoPorId: usuarioId } });
    return novo;
  });
  await Promise.all(planos.map((p) => registrarHistorico(prisma, { pmocId: p.id, usuarioId, acao: "Link de assinatura do cliente gerado" })));
  return { token, planos: planos.length, clienteId: contrato.clienteId };
}

export interface PedidoDeAssinatura {
  empresaId: string; clienteId: string; clienteNome: string; contratoNumero: string; enviadoEm: Date;
  assinado: { nome: string; em: Date } | null;
  /** A impressão de tudo o que está na tela: a assinatura só vale para o que a pessoa viu */
  versao: string;
  planos: { id: string; nome: string; local: string; equipamentos: number; dataInicio: Date; dataExpiracao: Date; rtNome: string | null; rtCrea: string | null; artNumero: string | null; token: string | null }[];
}

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;

async function lerPedido(token: string) {
  if (!TOKEN.test(token)) return null;
  const a = await prisma.pmocAssinatura.findUnique({
    where: { token },
    select: { id: true, empresaId: true, contratoId: true, enviadoEm: true, assinadoEm: true, nome: true, planos: { select: { pmocId: true } },
      contrato: { select: { numero: true, status: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
  });
  if (!a || efeitoDoContrato(a.contrato) === "ENCERRADO") return null;
  // Assinado: mostra os planos que a pessoa assinou; em aberto: os publicados de hoje
  const planos = await prisma.pmoc.findMany({
    where: { ...doContrato(a.empresaId, a.contratoId), clienteId: a.contrato.clienteId, ...(a.assinadoEm ? { id: { in: a.planos.map((p) => p.pmocId) } } : {}) },
    select: { ...SELECT_CONTEUDO, nome: true, tokenPublico: true, unidade: { select: { nome: true } },
      equipamentos: { select: { equipamentoId: true, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } } },
  });
  planos.sort((x, y) => x.unidade.nome.localeCompare(y.unidade.nome, "pt-BR", { numeric: true }) || x.nome.localeCompare(y.nome, "pt-BR"));
  const impressoes = planos.map((p) => ({ id: p.id, impressao: impressao(p) }));
  return { a, planos, impressoes, versao: impressaoDoConteudo({ dataInicio: "", dataExpiracao: "", rtNome: null, rtCrea: null, artNumero: null, descricao: null, cronograma: [], equipamentos: impressoes.map((i) => `${i.id}:${i.impressao}`) }) };
}

/** O que a página pública mostra (null = link inexistente, contrato encerrado ou nenhum plano publicado) */
export async function pedidoPeloToken(token: string): Promise<PedidoDeAssinatura | null> {
  const l = await lerPedido(token);
  if (!l || !l.planos.length) return null;
  return {
    empresaId: l.a.empresaId, clienteId: l.a.contrato.clienteId, clienteNome: nomeExibido(l.a.contrato.cliente), contratoNumero: l.a.contrato.numero, enviadoEm: l.a.enviadoEm,
    assinado: l.a.assinadoEm ? { nome: l.a.nome ?? "", em: l.a.assinadoEm } : null, versao: l.versao,
    planos: l.planos.map((p) => ({ id: p.id, nome: p.nome, local: p.unidade.nome, equipamentos: contarCobertos(p.equipamentos.map((e) => e.equipamento), l.a.contrato.clienteId), dataInicio: p.dataInicio, dataExpiracao: p.dataExpiracao, rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, token: p.tokenPublico })),
  };
}

/** O cliente assina todos os planos que viu. Assinado uma vez só: o segundo clique recebe 409 e nada muda */
export async function assinarPlanos(token: string, d: { nome: string; cpf: string; assinatura: string; versao: string; ip: string | null; userAgent: string | null }): Promise<{ planos: number }> {
  const l = await lerPedido(token);
  if (!l || !l.planos.length) throw new ErroAssinaturaPmoc("Link indisponível.", 404);
  if (l.a.assinadoEm) throw new ErroAssinaturaPmoc("Os planos já foram assinados.", 409, { jaRespondido: true });
  if (l.versao !== d.versao) throw new ErroAssinaturaPmoc("Os planos mudaram depois que a página foi aberta. Recarregue e confira antes de assinar.", 409, { planosMudaram: true });
  await prisma.$transaction(async (tx) => {
    const r = await tx.pmocAssinatura.updateMany({
      where: { id: l.a.id, assinadoEm: null },
      data: { assinadoEm: new Date(), nome: d.nome, cpf: d.cpf, assinatura: d.assinatura, ip: d.ip, userAgent: d.userAgent },
    });
    if (r.count !== 1) throw new ErroAssinaturaPmoc("Os planos já foram assinados.", 409, { jaRespondido: true });
    await tx.pmocAssinaturaPlano.createMany({ data: l.impressoes.map((i) => ({ assinaturaId: l.a.id, pmocId: i.id, impressao: i.impressao })) });
    await tx.pmocHistorico.createMany({ data: l.impressoes.map((i) => ({ pmocId: i.id, usuarioId: null, acao: "Plano assinado pelo cliente no sistema", detalhes: `${d.nome}, pelo link de assinatura.` })) });
  });
  return { planos: l.planos.length };
}
