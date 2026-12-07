/**
 * A34 — Configurações › Ocorrências: ler e gravar a configuração da empresa (ligada, reincidência, lembretes,
 * comissão por indicação) e a tabela "Quem trata" por tipo. Ao gravar, quem trata as abertas é refeito pela regra nova.
 * Religar não traz o passado: só abre sozinha o que acontecer depois (ligadasEm).
 */
import { prisma } from "@/lib/prisma";
import {
  TIPOS_OCORRENCIA, type EntradaConfigOcorrencias, type RegraQuemTrata, type TipoOcorrencia,
} from "@/lib/ocorrencias/regras";
import {
  avisosQuemTrata, configOcorrencias, pessoasDaEmpresa, quemTrata, regrasDaEmpresa,
} from "@/lib/ocorrencias/quem-trata-server";
import { ABERTA, ErroOcorrencias } from "@/lib/ocorrencias/servidor";

/** Tudo o que a tela mostra: a configuração, as regras, o aviso de cada tipo e as pessoas que podem ser escolhidas */
export async function dadosConfigOcorrencias(empresaId: string) {
  const [config, regras, pessoas] = await Promise.all([configOcorrencias(empresaId), regrasDaEmpresa(empresaId), pessoasDaEmpresa(empresaId)]);
  const avisos = await avisosQuemTrata(empresaId, regras);
  return {
    config: {
      ligadas: config.ligadas, reincidenciaDias: config.reincidenciaDias, lembretes: config.lembretes, comissaoIndicacao: config.comissaoIndicacao,
      portalAtencao: config.portalAtencao, portalReclamacao: config.portalReclamacao,
    },
    regras: TIPOS_OCORRENCIA.map((t) => regras[t]),
    avisos,
    pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome, tipos: p.tipos })),
  };
}
export type DadosConfigOcorrencias = Awaited<ReturnType<typeof dadosConfigOcorrencias>>;

/** Grava a configuração e as regras (as pessoas escolhidas têm de ser da empresa) e refaz quem trata as abertas */
export async function salvarConfigOcorrencias(empresaId: string, e: EntradaConfigOcorrencias, agora = new Date()): Promise<DadosConfigOcorrencias> {
  const escolhidas = [...new Set(e.regras.flatMap((r) => [r.usuarioId, r.orcamentoUsuarioId]).filter((x): x is string => !!x))];
  if (escolhidas.length) {
    const achadas = await prisma.usuario.count({ where: { id: { in: escolhidas }, empresaId, ativo: true } });
    if (achadas !== escolhidas.length) throw new ErroOcorrencias("Uma das pessoas escolhidas não é desta empresa ou está inativa.", 400);
  }
  const antes = await configOcorrencias(empresaId);
  const dados = {
    ocorrenciasLigadas: e.ligadas,
    // Religou: o "desde quando" vira agora (nada retroativo)
    ...(e.ligadas && !antes.ligadas ? { ocorrenciasLigadasEm: agora } : {}),
    ocorrenciasReincidenciaDias: e.reincidenciaDias,
    ocorrenciasLembreteOrcarDias: e.lembretes.A_ORCAR,
    ocorrenciasLembreteEnviadoDias: e.lembretes.ORCAMENTO_ENVIADO,
    ocorrenciasLembreteAprovadoDias: e.lembretes.APROVADO,
    ocorrenciasLembreteRecusadoDias: e.lembretes.RECUSADO,
    ocorrenciasComissaoIndicacao: e.comissaoIndicacao,
    ocorrenciasPortalAtencao: e.portalAtencao,
    ocorrenciasPortalReclamacao: e.portalReclamacao,
  };
  await prisma.$transaction(async (tx) => {
    await tx.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
    for (const r of e.regras) {
      const linha = {
        responsavel: r.responsavel, papel: r.responsavel === "PAPEL" ? r.papel ?? null : null, usuarioId: r.responsavel === "PESSOA" ? r.usuarioId ?? null : null,
        escalonaPapel: r.escalonaPapel ?? null, escalonaDias: r.escalonaPapel ? r.escalonaDias ?? null : null,
        avisoSino: r.avisoSino, avisoPush: r.avisoPush, avisoResumo: r.avisoResumo,
        orcamentoResponsavel: r.orcamentoResponsavel ?? null,
        orcamentoPapel: r.orcamentoResponsavel === "PAPEL" ? r.orcamentoPapel ?? null : null,
        orcamentoUsuarioId: r.orcamentoResponsavel === "PESSOA" ? r.orcamentoUsuarioId ?? null : null,
      };
      await tx.ocorrenciaRegra.upsert({ where: { empresaId_tipo: { empresaId, tipo: r.tipo } }, create: { empresaId, tipo: r.tipo, ...linha }, update: linha });
    }
  });
  await refazerResponsaveis(empresaId);
  return dadosConfigOcorrencias(empresaId);
}

/** Quem trata as abertas, pela regra de agora (depois de mudar a tabela "Quem trata" ou as permissões) */
export async function refazerResponsaveis(empresaId: string): Promise<number> {
  const [regras, pessoas] = await Promise.all([regrasDaEmpresa(empresaId), pessoasDaEmpresa(empresaId)]);
  const abertas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...ABERTA },
    select: { id: true, tipo: true, etapa: true, clienteId: true, escalonadaEm: true, responsaveis: true, atividade: { select: { tecnicoId: true } } },
  });
  let n = 0;
  for (const o of abertas) {
    const tipo = o.tipo as TipoOcorrencia;
    const regra: RegraQuemTrata = regras[tipo];
    const q = await quemTrata({ empresaId, tipo, tecnicoId: o.atividade?.tecnicoId ?? null, clienteId: o.clienteId }, regra, { etapa: o.etapa, escalonada: !!o.escalonadaEm }, pessoas);
    const igual = q.usuarios.length === o.responsaveis.length && q.usuarios.every((u) => o.responsaveis.includes(u));
    if (igual) continue;
    await prisma.pmocOcorrencia.update({ where: { id: o.id }, data: { responsaveis: q.usuarios } });
    n++;
  }
  return n;
}
