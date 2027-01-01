import { prisma } from "@/lib/prisma";
import { inicioMesBR } from "@/lib/fuso";
import { ordenarUsuarios, rotuloMes, type UsoIAMes } from "@/lib/ia/uso";

/** Meses na tabela da tela: o corrente e os 5 anteriores */
const MESES_NA_TELA = 6;
/** Últimas perguntas listadas */
const ULTIMAS = 20;

/**
 * O que não é pergunta: a leitura de Sua semana, as mudanças de autonomia (Fase 6) e a leitura de um manual ficam no
 * registro, fora da conta. O custo da leitura do manual aparece só no painel do dono do Frivo, nunca para a empresa.
 */
export const ORIGENS_SEM_PERGUNTA = ["sua_semana", "ia_autonomia", "ia_memoria", "ia_automatica", "manual"];
const soPerguntas = { origem: { notIn: ORIGENS_SEM_PERGUNTA } };

/**
 * O uso do Frivo IA de UMA empresa no mês corrente (Brasília), lido de `ia_uso`: perguntas, erros, custo, quem
 * perguntou, os últimos meses e as últimas perguntas. Tudo filtrado por `empresaId`; o nome de quem perguntou vem
 * do cadastro da mesma empresa (quem saiu aparece como "Usuário removido").
 */
export async function usoIADoMes(empresaId: string, agora: Date = new Date()): Promise<UsoIAMes> {
  const inicio = inicioMesBR(agora);
  const fim = inicioMesBR(agora, 1);
  const doMes = { empresaId, criadoEm: { gte: inicio, lt: fim }, ...soPerguntas };

  const [total, comErro, porUsuario, ultimas, meses] = await Promise.all([
    prisma.iaUso.aggregate({ where: doMes, _count: { _all: true }, _sum: { custoUsd: true } }),
    prisma.iaUso.count({ where: { ...doMes, sucesso: false } }),
    prisma.iaUso.groupBy({ by: ["usuarioId"], where: doMes, _count: { _all: true }, _sum: { custoUsd: true } }),
    prisma.iaUso.findMany({
      where: doMes, orderBy: { criadoEm: "desc" }, take: ULTIMAS,
      select: { pergunta: true, usuarioId: true, criadoEm: true, sucesso: true },
    }),
    Promise.all(Array.from({ length: MESES_NA_TELA }, (_, i) => {
      const de = inicioMesBR(agora, -i);
      return prisma.iaUso
        .aggregate({ where: { empresaId, criadoEm: { gte: de, lt: inicioMesBR(agora, 1 - i) }, ...soPerguntas }, _count: { _all: true }, _sum: { custoUsd: true } })
        .then((a) => ({ inicio: de, rotulo: rotuloMes(de), perguntas: a._count._all, custoUsd: Number(a._sum.custoUsd ?? 0) }));
    })),
  ]);

  const ids = [...new Set([...porUsuario.map((u) => u.usuarioId), ...ultimas.map((u) => u.usuarioId)])];
  const usuarios = ids.length
    ? await prisma.usuario.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } })
    : [];
  const nome = new Map(usuarios.map((u) => [u.id, u.nome]));
  const nomeDe = (id: string) => nome.get(id) ?? "Usuário removido";

  return {
    rotulo: rotuloMes(inicio),
    perguntas: total._count._all,
    comErro,
    custoUsd: Number(total._sum.custoUsd ?? 0),
    pessoas: porUsuario.length,
    porUsuario: ordenarUsuarios(porUsuario.map((u) => ({
      usuarioId: u.usuarioId, nome: nomeDe(u.usuarioId), perguntas: u._count._all, custoUsd: Number(u._sum.custoUsd ?? 0),
    }))),
    meses,
    ultimas: ultimas.map((u) => ({ pergunta: u.pergunta, nome: nomeDe(u.usuarioId), criadoEm: u.criadoEm, sucesso: u.sucesso })),
  };
}

/** Fase 6: as últimas mudanças dos níveis de autonomia (quem, quando, de qual para qual), lidas do registro */
export async function mudancasDeAutonomia(empresaId: string, limite = 8) {
  const linhas = await prisma.iaUso.findMany({
    where: { empresaId, origem: "ia_autonomia" }, orderBy: { criadoEm: "desc" }, take: limite,
    select: { pergunta: true, usuarioId: true, criadoEm: true },
  });
  const ids = [...new Set(linhas.map((l) => l.usuarioId))];
  const nomes = ids.length ? new Map((await prisma.usuario.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome])) : new Map<string, string>();
  return linhas.map((l) => ({ texto: l.pergunta.replace(/^Autonomia: /, ""), nome: nomes.get(l.usuarioId) ?? "Usuário removido", criadoEm: l.criadoEm }));
}
