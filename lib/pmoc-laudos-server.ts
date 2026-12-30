/**
 * PMOC PR C (C3) — LAUDO DA QUALIDADE DO AR: leitura e gravação no banco (as regras estão em lib/pmoc-laudos.ts).
 * Tudo filtrado pela empresa; o local (unidade) é conferido antes de gravar. O arquivo vai ao armazenamento
 * (lib/arquivos); sem ele, fica no banco marcado para migrar — o mesmo caminho dos anexos da OS.
 */
import { prisma } from "@/lib/prisma";
import { hojeISO, dataISO } from "@/lib/pmoc";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { Prisma } from "@prisma/client";
import { parametrosDoBanco, type ParametrosLaudo } from "@/lib/pmoc-laudos";
import { diferencasDoLaudo, DIAS_AVISO_LAUDO_PADRAO, laudoAtual, situacaoLaudo, type AcaoLaudo, type LaudoInput, type ResultadoLaudo, type SituacaoLaudo } from "@/lib/pmoc-laudos";

export const SELECT_LAUDO = {
  id: true, unidadeId: true, dataColeta: true, laboratorio: true, validade: true, resultado: true, observacao: true, parametros: true,
  arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, criadoEm: true,
} as const;

/** O laudo como a tela e o portal recebem (datas "AAAA-MM-DD", a situação pela validade e se é o atual do local) */
export interface LaudoTela {
  id: string; unidadeId: string; dataColeta: string; laboratorio: string; validade: string; resultado: ResultadoLaudo; observacao: string | null;
  arquivoNome: string; arquivoTipo: string; arquivoTamanho: number; criadoEm: string; situacao: SituacaoLaudo; dias: number; atual: boolean;
  /** D-25: os valores medidos (null = não informados) */
  parametros?: ParametrosLaudo | null;
  /** Decisão 6: a trilha (só no escritório; o portal não a recebe), a mais nova primeiro — as TRILHA_NA_TELA primeiras */
  historico?: ItemTrilha[];
  /** Decisão B: quantas linhas a trilha tem ao todo (o resto vem pelo "Carregar mais") */
  historicoTotal?: number;
}
/** `temArquivo` (decisão A): a troca guardou o arquivo que saiu, e ele abre pela trilha */
export interface ItemTrilha { id: string; acao: AcaoLaudo; usuarioNome: string; detalhes: string | null; criadoEm: string; temArquivo: boolean }

/** Quem fez (a trilha grava o nome: apagar o usuário não apaga a trilha) */
export interface QuemFez { usuarioId: string; usuarioNome: string }
/** Quantas linhas da trilha a tela mostra por laudo (e quantas o "Carregar mais" traz de cada vez) */
export const TRILHA_NA_TELA = 20;

/** A linha da trilha como a tela recebe (sem o arquivo: só se ele existe) */
const SELECT_TRILHA = { id: true, acao: true, usuarioNome: true, detalhes: true, criadoEm: true, arquivoNome: true } as const;
/** A mais nova primeiro; o id desempata (duas linhas no mesmo milissegundo) e é o cursor do "Carregar mais" */
const ORDEM_TRILHA = [{ criadoEm: "desc" as const }, { id: "desc" as const }];
const itemTrilha = (h: { id: string; acao: string; usuarioNome: string; detalhes: string | null; criadoEm: Date; arquivoNome: string | null }): ItemTrilha =>
  ({ id: h.id, acao: h.acao as AcaoLaudo, usuarioNome: h.usuarioNome, detalhes: h.detalhes, criadoEm: h.criadoEm.toISOString(), temArquivo: !!h.arquivoNome });

type LinhaLaudo = { id: string; unidadeId: string; dataColeta: Date; laboratorio: string; validade: Date; resultado: string; observacao: string | null; parametros?: unknown;
  arquivoNome: string; arquivoTipo: string; arquivoTamanho: number; criadoEm: Date };

/** Os laudos de um local já com a situação; o mais recente primeiro (o atual marcado) */
export function laudosParaTela(linhas: readonly LinhaLaudo[], agora: Date, diasAviso: number): LaudoTela[] {
  const atual = laudoAtual(linhas);
  return [...linhas]
    .sort((a, b) => (dataISO(b.dataColeta)! < dataISO(a.dataColeta)! ? -1 : dataISO(b.dataColeta)! > dataISO(a.dataColeta)! ? 1 : b.criadoEm.getTime() - a.criadoEm.getTime()))
    .map((l) => ({
      id: l.id, unidadeId: l.unidadeId, dataColeta: dataISO(l.dataColeta)!, laboratorio: l.laboratorio, validade: dataISO(l.validade)!, resultado: l.resultado as ResultadoLaudo,
      observacao: l.observacao, parametros: parametrosDoBanco(l.parametros), arquivoNome: l.arquivoNome, arquivoTipo: l.arquivoTipo, arquivoTamanho: l.arquivoTamanho, criadoEm: l.criadoEm.toISOString(),
      ...situacaoLaudo(l.validade, agora, diasAviso), atual: l.id === atual?.id,
    }));
}

/** A antecedência do aviso do laudo desta empresa (Configurações do PMOC; sem linha, 30) */
export async function diasAvisoLaudo(empresaId: string): Promise<number> {
  const c = await prisma.pmocConfiguracao.findUnique({ where: { empresaId }, select: { diasAvisoLaudo: true } });
  return c?.diasAvisoLaudo ?? DIAS_AVISO_LAUDO_PADRAO;
}

/** O laudo atual de cada local (a coleta mais recente), para a lista de PMOC: uma leitura para a página toda */
export async function laudosAtuaisDosLocais(empresaId: string, unidadeIds: string[]): Promise<Map<string, { validade: Date; resultado: string }>> {
  if (!unidadeIds.length) return new Map();
  const linhas = await prisma.laudoQualidadeAr.findMany({
    where: { empresaId, ativo: true, unidadeId: { in: [...new Set(unidadeIds)] } },
    select: { unidadeId: true, dataColeta: true, criadoEm: true, validade: true, resultado: true },
  });
  const porLocal = new Map<string, typeof linhas>();
  for (const l of linhas) porLocal.set(l.unidadeId, [...(porLocal.get(l.unidadeId) ?? []), l]);
  return new Map([...porLocal].map(([id, laudos]) => { const a = laudoAtual(laudos)!; return [id, { validade: a.validade, resultado: a.resultado }]; }));
}

/** O local é desta empresa? (nome e cliente, para a tela) */
export const localDaEmpresa = (empresaId: string, unidadeId: string) =>
  prisma.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { id: true, nome: true, clienteId: true } });

/** Os laudos (ativos) de um local desta empresa; null: o local não é da empresa */
export async function laudosDoLocal(empresaId: string, unidadeId: string, agora = new Date()): Promise<{ laudos: LaudoTela[]; diasAviso: number } | null> {
  if (!(await localDaEmpresa(empresaId, unidadeId))) return null;
  const [linhas, diasAviso] = await Promise.all([
    prisma.laudoQualidadeAr.findMany({ where: { empresaId, unidadeId, ativo: true }, select: {
      ...SELECT_LAUDO, historico: { select: SELECT_TRILHA, orderBy: ORDEM_TRILHA, take: TRILHA_NA_TELA }, _count: { select: { historico: true } },
    } }),
    diasAvisoLaudo(empresaId),
  ]);
  const trilha = new Map(linhas.map((l) => [l.id, { itens: l.historico.map(itemTrilha), total: l._count.historico }]));
  return { laudos: laudosParaTela(linhas, agora, diasAviso).map((l) => ({ ...l, historico: trilha.get(l.id)?.itens ?? [], historicoTotal: trilha.get(l.id)?.total ?? 0 })), diasAviso };
}

/**
 * Decisão B — o "Carregar mais" da trilha: as próximas TRILHA_NA_TELA linhas DEPOIS de `depoisDe` (a última que a tela
 * já tem), na mesma ordem. null: o laudo não é desta empresa (ou foi excluído), ou o cursor não é da trilha dele.
 */
export async function trilhaDoLaudo(empresaId: string, laudoId: string, depoisDe: string | null): Promise<{ itens: ItemTrilha[]; temMais: boolean } | null> {
  if (!(await prisma.laudoQualidadeAr.findFirst({ where: { id: laudoId, empresaId, ativo: true }, select: { id: true } }))) return null;
  if (depoisDe && !(await prisma.laudoQualidadeArHistorico.findFirst({ where: { id: depoisDe, laudoId, empresaId }, select: { id: true } }))) return null;
  const linhas = await prisma.laudoQualidadeArHistorico.findMany({
    where: { laudoId, empresaId }, select: SELECT_TRILHA, orderBy: ORDEM_TRILHA, take: TRILHA_NA_TELA + 1,
    ...(depoisDe ? { cursor: { id: depoisDe }, skip: 1 } : {}),
  });
  return { itens: linhas.slice(0, TRILHA_NA_TELA).map(itemTrilha), temMais: linhas.length > TRILHA_NA_TELA };
}

/**
 * Decisão A — o arquivo ANTIGO guardado numa linha da trilha (a troca), para abrir. Mesma regra de ver o laudo: desta
 * empresa e o laudo não excluído. null: não existe, é de outra empresa, ou a linha não guardou arquivo.
 */
export async function arquivoDaTrilha(empresaId: string, laudoId: string, itemId: string): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const h = await prisma.laudoQualidadeArHistorico.findFirst({
    where: { id: itemId, laudoId, empresaId, laudo: { empresaId, ativo: true } },
    select: { arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, conteudo: true, chaveArquivo: true },
  });
  if (!h?.arquivoNome) return null;
  return { conteudo: h.conteudo ?? "", chaveArquivo: h.chaveArquivo, tipo: h.arquivoTipo, nome: h.arquivoNome, tamanho: h.arquivoTamanho ?? 0 };
}

/** Grava o laudo do local (o local já conferido) com o arquivo validado (data URL) */
export async function registrarLaudo(a: {
  empresaId: string; usuarioId: string; usuarioNome: string; unidadeId: string; dados: LaudoInput; arquivo: { nome: string; tipo: string; tamanho: number; conteudo: string };
}): Promise<LinhaLaudo> {
  const g = await guardar(a.empresaId, "pmoc-laudo", decodificarDataUrl(a.arquivo.conteudo) ?? new Uint8Array(), a.arquivo.tipo);
  return criarComArquivo([g.ok ? g : null], () => prisma.laudoQualidadeAr.create({
    data: {
      empresaId: a.empresaId, unidadeId: a.unidadeId, dataColeta: new Date(`${a.dados.dataColeta}T00:00:00Z`), laboratorio: a.dados.laboratorio,
      validade: new Date(`${a.dados.validade}T00:00:00Z`), resultado: a.dados.resultado, observacao: a.dados.observacao,
      parametros: a.dados.parametros ?? Prisma.DbNull,
      arquivoNome: a.arquivo.nome, arquivoTipo: a.arquivo.tipo, arquivoTamanho: a.arquivo.tamanho, criadoPorId: a.usuarioId,
      ...camposDoArquivo(g, a.arquivo.conteudo),
      historico: { create: { empresaId: a.empresaId, usuarioId: a.usuarioId, usuarioNome: a.usuarioNome, acao: "REGISTROU", detalhes: a.arquivo.nome } },
    },
    select: SELECT_LAUDO,
  }));
}

/** Exclui (desativa) o laudo desta empresa, com a trilha. false: não existe (ou é de outra empresa) */
export async function excluirLaudo(empresaId: string, laudoId: string, quem: QuemFez): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const r = await tx.laudoQualidadeAr.updateMany({ where: { id: laudoId, empresaId, ativo: true }, data: { ativo: false } });
    if (!r.count) return false;
    await tx.laudoQualidadeArHistorico.create({ data: { empresaId, laudoId, ...quem, acao: "EXCLUIU" } });
    return true;
  });
}

/**
 * Decisão 6 — altera os DADOS do laudo (datas, laboratório, resultado, observação), com a trilha do que mudou.
 * null: o laudo não existe (ou é de outra empresa); `mudou: false`: nada mudou (nada é gravado).
 */
export async function editarLaudo(empresaId: string, laudoId: string, dados: LaudoInput, quem: QuemFez): Promise<{ mudou: boolean; detalhes: string[] } | null> {
  const atual = await prisma.laudoQualidadeAr.findFirst({ where: { id: laudoId, empresaId, ativo: true },
    select: { dataColeta: true, laboratorio: true, validade: true, resultado: true, observacao: true, parametros: true } });
  if (!atual) return null;
  const detalhes = diferencasDoLaudo(atual, dados);
  if (!detalhes.length) return { mudou: false, detalhes };
  await prisma.$transaction([
    prisma.laudoQualidadeAr.update({ where: { id: laudoId }, data: {
      dataColeta: new Date(`${dados.dataColeta}T00:00:00Z`), laboratorio: dados.laboratorio, validade: new Date(`${dados.validade}T00:00:00Z`),
      resultado: dados.resultado, observacao: dados.observacao, parametros: dados.parametros ?? Prisma.DbNull,
    } }),
    prisma.laudoQualidadeArHistorico.create({ data: { empresaId, laudoId, ...quem, acao: "EDITOU", detalhes: detalhes.join("; ") } }),
  ]);
  return { mudou: true, detalhes };
}

/**
 * Decisão 6 — troca o ARQUIVO do laudo (o arquivo continua obrigatório: trocar, nunca tirar), com a trilha (o nome do
 * antigo e do novo). Decisão A: a linha da trilha guarda o arquivo antigo (a chave no armazenamento, ou o conteúdo
 * quando ele estava no banco), que abre pela trilha. false: o laudo não existe.
 */
export async function trocarArquivoDoLaudo(empresaId: string, laudoId: string, arquivo: { nome: string; tipo: string; tamanho: number; conteudo: string }, quem: QuemFez): Promise<boolean> {
  const atual = await prisma.laudoQualidadeAr.findFirst({ where: { id: laudoId, empresaId, ativo: true },
    select: { arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, conteudo: true, chaveArquivo: true } });
  if (!atual) return false;
  const g = await guardar(empresaId, "pmoc-laudo", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  await criarComArquivo([g.ok ? g : null], () => prisma.$transaction([
    prisma.laudoQualidadeAr.update({ where: { id: laudoId }, data: {
      arquivoNome: arquivo.nome, arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo),
    } }),
    prisma.laudoQualidadeArHistorico.create({ data: { empresaId, laudoId, ...quem, acao: "TROCOU_ARQUIVO", detalhes: `${atual.arquivoNome} → ${arquivo.nome}`,
      arquivoNome: atual.arquivoNome, arquivoTipo: atual.arquivoTipo, arquivoTamanho: atual.arquivoTamanho, chaveArquivo: atual.chaveArquivo,
      conteudo: atual.chaveArquivo ? null : atual.conteudo } }),
  ]));
  return true;
}

/** O arquivo do laudo (para baixar), com o filtro de quem pede: a empresa e, no portal, o cliente */
export async function arquivoDoLaudo(
  empresaId: string, laudoId: string, clienteId?: string,
  /** Portal, acessos por local (#607): só os locais do contato (null = todos os locais do cliente) */
  locais: readonly string[] | null = null,
): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const l = await prisma.laudoQualidadeAr.findFirst({
    where: {
      id: laudoId, empresaId, ativo: true,
      ...(clienteId ? { unidade: { clienteId, ativo: true, ...(locais ? { id: { in: [...locais] } } : {}) } } : {}),
    },
    select: { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true },
  });
  return l ? { conteudo: l.conteudo, chaveArquivo: l.chaveArquivo, tipo: l.arquivoTipo, nome: l.arquivoNome, tamanho: l.arquivoTamanho } : null;
}

/** `pmocId`: o plano em vigor do local, onde os laudos ficam (o toque do aviso leva a ele; anotação de 16/12) */
export interface AvisoLaudo { clienteId: string; clienteNome: string; unidadeId: string; unidadeNome: string; pmocId: string | null; situacao: SituacaoLaudo; dias: number }
/** O sino: quantos locais com o laudo vencendo e vencido, e o mais urgente de cada (para onde o toque leva) */
export interface ContagemLaudos { laudosVencendo: number; laudosVencidos: number; laudoVencendo: AvisoLaudo | null; laudoVencido: AvisoLaudo | null }
export const SEM_LAUDOS: ContagemLaudos = { laudosVencendo: 0, laudosVencidos: 0, laudoVencendo: null, laudoVencido: null };

/**
 * O aviso de vencimento do laudo (sino e Pendências): o laudo ATUAL de cada local que tem um PMOC publicado e ativo que
 * ainda não expirou. Local sem plano em vigor (cliente que saiu do PMOC) não avisa. O mais urgente de cada situação é
 * para onde o toque leva.
 */
export async function contarAvisosLaudo(empresaId: string, agora = new Date()): Promise<ContagemLaudos> {
  const hoje = new Date(`${hojeISO(agora)}T00:00:00Z`);
  const [linhas, diasAviso] = await Promise.all([
    prisma.laudoQualidadeAr.findMany({
      where: { empresaId, ativo: true, unidade: { ativo: true, pmocs: { some: { empresaId, ativo: true, status: "PUBLICADO", dataExpiracao: { gte: hoje } } } } },
      select: { unidadeId: true, dataColeta: true, criadoEm: true, validade: true,
        unidade: { select: { nome: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } },
          pmocs: { where: { empresaId, ativo: true, status: "PUBLICADO", dataExpiracao: { gte: hoje } }, orderBy: { dataExpiracao: "desc" }, take: 1, select: { id: true } } } } },
    }),
    diasAvisoLaudo(empresaId),
  ]);
  const porLocal = new Map<string, typeof linhas>();
  for (const l of linhas) porLocal.set(l.unidadeId, [...(porLocal.get(l.unidadeId) ?? []), l]);
  const r: ContagemLaudos = { ...SEM_LAUDOS };
  for (const [unidadeId, ls] of porLocal) {
    const atual = laudoAtual(ls)!;
    const s = situacaoLaudo(atual.validade, agora, diasAviso);
    if (s.situacao === "VIGENTE") continue;
    const aviso: AvisoLaudo = { clienteId: atual.unidade.clienteId, clienteNome: atual.unidade.cliente.nomeFantasia || atual.unidade.cliente.nome, unidadeId, unidadeNome: atual.unidade.nome, pmocId: atual.unidade.pmocs[0]?.id ?? null, ...s };
    if (s.situacao === "VENCIDO") {
      r.laudosVencidos++;
      if (!r.laudoVencido || s.dias < r.laudoVencido.dias) r.laudoVencido = aviso;
    } else {
      r.laudosVencendo++;
      if (!r.laudoVencendo || s.dias < r.laudoVencendo.dias) r.laudoVencendo = aviso;
    }
  }
  return r;
}

/** Decisão 2 do PR C: os locais com plano VIGENTE e nenhum laudo (uma linha nas Pendências, fora do número do sino) */
export interface ContagemSemLaudo { locaisSemLaudo: number; localSemLaudo: AvisoLaudo | null }
export const SEM_LOCAIS_SEM_LAUDO: ContagemSemLaudo = { locaisSemLaudo: 0, localSemLaudo: null };

/**
 * Os locais ativos com um PMOC publicado e ativo EM VIGÊNCIA hoje (já começado e não expirado) e nenhum laudo da
 * qualidade do ar valendo. `localSemLaudo`: o primeiro (pelo nome do cliente e do local), para onde o toque leva.
 */
export async function contarLocaisSemLaudo(empresaId: string, agora = new Date()): Promise<ContagemSemLaudo> {
  const hoje = new Date(`${hojeISO(agora)}T00:00:00Z`);
  const locais = await prisma.unidade.findMany({
    where: { empresaId, ativo: true,
      pmocs: { some: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: hoje }, dataExpiracao: { gte: hoje } } },
      laudosQualidadeAr: { none: { ativo: true } } },
    select: { id: true, nome: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } },
      pmocs: { where: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: hoje }, dataExpiracao: { gte: hoje } }, orderBy: { dataExpiracao: "desc" }, take: 1, select: { id: true } } },
  });
  const ordenados = locais
    .map((u) => ({ clienteId: u.clienteId, clienteNome: u.cliente.nomeFantasia || u.cliente.nome, unidadeId: u.id, unidadeNome: u.nome, pmocId: u.pmocs[0]?.id ?? null, situacao: "VENCIDO" as SituacaoLaudo, dias: 0 }))
    .sort((a, b) => a.clienteNome.localeCompare(b.clienteNome, "pt-BR") || a.unidadeNome.localeCompare(b.unidadeNome, "pt-BR"));
  return { locaisSemLaudo: ordenados.length, localSemLaudo: ordenados[0] ?? null };
}
