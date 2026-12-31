/**
 * PROJETOS / OBRAS (O-5, PR A) — o diário de obra no servidor: lê as atividades das OS da obra (com as pausas, as fotos e
 * as observações do campo) e as anotações do escritório, e grava a anotação do dia com a trilha da obra. As regras puras
 * estão em lib/projetos/diario.ts. Tudo filtrado pela empresa.
 */
import { prisma } from "@/lib/prisma";
import { MOTIVO_REABERTA } from "@/lib/pausas/regras";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, conteudoComoDataUrl, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { conteudoFotoAtendimento, respostaFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import {
  dataBR, diaBR, diarioParaCliente, diferencasDaNota, montarDiario, MSG_DIA_FUTURO, notaVazia,
  type AtividadeDiario, type Clima, type DiaCliente, type DiaDiario, type NotaDia, type NotaDiarioInput,
  MSG_NOTA_MUDOU, notaMudouNoMeio,
} from "@/lib/projetos/diario";

const MARGEM_MS = 36 * 3_600_000;
const diaDate = (dia: string) => new Date(`${dia}T00:00:00.000Z`);

export const caminhoFotoDiario = (projetoId: string, fotoId: string) => `/api/projetos/${projetoId}/diario/foto/${fotoId}`;

async function obraDaEmpresa(empresaId: string, projetoId: string) {
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true, ativo: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  return p;
}

export interface Diario { de: string; ate: string; dias: DiaDiario[] }

/** O diário da obra no período [de, ate] (dias civis de Brasília), do dia mais recente para o mais antigo */
export async function carregarDiario(empresaId: string, projetoId: string, de: string, ate: string, agora = new Date()): Promise<Diario> {
  await obraDaEmpresa(empresaId, projetoId);
  const hoje = diaBR(agora);
  // Uma folga nas bordas: o dia de Brasília começa às 03:00 UTC
  const desde = new Date(diaDate(de).getTime() - MARGEM_MS), ateInstante = new Date(diaDate(ate).getTime() + 24 * 3_600_000 + MARGEM_MS);
  const vinculos = await prisma.projetoOs.findMany({
    where: { empresaId, projetoId, ordemServicoId: { not: null } },
    select: { ordemServicoId: true, quantidadeExecutada: true, etapa: { select: { nome: true, unidadeQuantidade: true } }, ordemServico: { select: { numero: true } } },
  });
  const porOs = new Map(vinculos.map((v) => [v.ordemServicoId!, v]));
  const [atividades, notas] = await Promise.all([
    porOs.size ? prisma.atividadeOs.findMany({
      where: {
        empresaId, ordemServicoId: { in: [...porOs.keys()] },
        OR: [
          { iniciadaEm: { not: null, lte: ateInstante }, OR: [{ concluidaEm: null }, { concluidaEm: { gte: desde } }] },
          { pausas: { some: { inicio: { gte: desde, lte: ateInstante } } } },
          { fotosAtendimento: { some: { criadoEm: { gte: desde, lte: ateInstante } } } },
          { anexosOs: { some: { criadoEm: { gte: desde, lte: ateInstante } } } },
          { comentarios: { some: { origem: "APP", criadoEm: { gte: desde, lte: ateInstante } } } },
        ],
      },
      select: {
        id: true, ordemServicoId: true, titulo: true, status: true, iniciadaEm: true, concluidaEm: true, resumo: true,
        tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true } } } },
        // A espera da OS reaberta que atravessa o período também: nela ninguém trabalhou
        pausas: { where: { inicio: { lte: ateInstante }, OR: [{ inicio: { gte: desde } }, { motivo: MOTIVO_REABERTA, OR: [{ fim: null }, { fim: { gte: desde } }] }] }, select: { inicio: true, fim: true, motivo: true, impedimento: true, observacao: true, naoConcluida: true } },
        fotosAtendimento: { where: { criadoEm: { gte: desde, lte: ateInstante } }, orderBy: { criadoEm: "asc" }, select: { id: true, criadoEm: true } },
        anexosOs: { where: { criadoEm: { gte: desde, lte: ateInstante }, tipo: { startsWith: "image/" } }, orderBy: { criadoEm: "asc" }, select: { id: true, criadoEm: true } },
        comentarios: { where: { origem: "APP", canal: "PRINCIPAL", criadoEm: { gte: desde, lte: ateInstante } }, select: { criadoEm: true, autorNome: true, texto: true } },
      },
    }) : Promise.resolve([]),
    prisma.projetoDiarioNota.findMany({ where: { empresaId, projetoId, dia: { gte: diaDate(de), lte: diaDate(ate) } } }),
  ]);
  // A quantidade executada da OS vai para a última atividade concluída dela
  const ultimaDaOs = new Map<string, { id: string; em: number }>();
  const todasConcluidas = porOs.size ? await prisma.atividadeOs.findMany({ where: { empresaId, ordemServicoId: { in: [...porOs.keys()] }, status: "CONCLUIDA", concluidaEm: { not: null } }, select: { id: true, ordemServicoId: true, concluidaEm: true } }) : [];
  for (const a of todasConcluidas) {
    const atual = ultimaDaOs.get(a.ordemServicoId);
    if (!atual || a.concluidaEm!.getTime() > atual.em) ultimaDaOs.set(a.ordemServicoId, { id: a.id, em: a.concluidaEm!.getTime() });
  }
  const entrada: AtividadeDiario[] = atividades.map((a) => {
    const v = porOs.get(a.ordemServicoId)!;
    const ultima = ultimaDaOs.get(a.ordemServicoId)?.id === a.id;
    return {
      id: a.id, osId: a.ordemServicoId, osNumero: v.ordemServico!.numero, etapa: v.etapa?.nome ?? null, titulo: a.titulo, status: a.status,
      iniciadaEm: a.iniciadaEm, concluidaEm: a.concluidaEm, resumo: a.resumo,
      pessoas: [...new Set([a.tecnico?.nome, ...a.tecnicosEquipe.map((t) => t.tecnico.nome)].filter((x): x is string => !!x))],
      pausas: a.pausas,
      fotos: [
        ...a.fotosAtendimento.map((f) => ({ id: f.id, em: f.criadoEm, src: caminhoFotoDiario(projetoId, f.id) })),
        ...a.anexosOs.map((f) => ({ id: f.id, em: f.criadoEm, src: `/api/ordens/${a.ordemServicoId}/anexos/${f.id}?inline=1` })),
      ],
      comentarios: a.comentarios.map((c) => ({ em: c.criadoEm, autor: c.autorNome, texto: c.texto })),
      quantidade: ultima && v.quantidadeExecutada !== null ? Number(v.quantidadeExecutada) : null,
      unidade: v.etapa?.unidadeQuantidade ?? null,
    };
  });
  const mapaNotas = new Map<string, NotaDia>(notas.map((n) => [n.dia.toISOString().slice(0, 10), {
    clima: (n.clima as Clima | null) ?? null, visitaCliente: n.visitaCliente, observacao: n.observacao, atualizadoPorNome: n.atualizadoPorNome, atualizadoEm: n.atualizadoEm.toISOString(),
  }]));
  return { de, ate, dias: montarDiario(entrada, mapaNotas, de, ate, hoje) };
}

/**
 * Grava a anotação do escritório num dia (clima, visita do cliente, observação), com a trilha da obra. Tudo vazio apaga
 * a anotação. O dia que ainda não chegou é recusado no campo.
 */
export async function anotarDia(empresaId: string, projetoId: string, d: NotaDiarioInput, quem: QuemFez, agora = new Date()) {
  const obra = await obraDaEmpresa(empresaId, projetoId);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  if (d.dia > diaBR(agora)) throw new ErroProjeto("dia", MSG_DIA_FUTURO);
  return prisma.$transaction(async (tx) => {
    // VO-46: trava a obra e o dia (duas pessoas salvando juntas) e recusa a tela que abriu outra versão
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-diario:${projetoId}:${d.dia}`}))`;
    const atual = await tx.projetoDiarioNota.findUnique({ where: { projetoId_dia: { projetoId, dia: diaDate(d.dia) } } });
    if (notaMudouNoMeio(d.base, atual?.atualizadoEm)) throw new ErroProjeto(null, MSG_NOTA_MUDOU, 409);
    const antes = atual ? { dia: d.dia, clima: atual.clima as Clima | null, visitaCliente: atual.visitaCliente, observacao: atual.observacao } : null;
    const mudou = diferencasDaNota(antes, d);
    if (!mudou.length) return { mudou: false };
    if (notaVazia(d)) await tx.projetoDiarioNota.delete({ where: { id: atual!.id } });
    else {
      const dados = { clima: d.clima, visitaCliente: d.visitaCliente, observacao: d.observacao, atualizadoPorId: quem.usuarioId, atualizadoPorNome: quem.usuarioNome };
      await tx.projetoDiarioNota.upsert({ where: { projetoId_dia: { projetoId, dia: diaDate(d.dia) } }, create: { empresaId, projetoId, dia: diaDate(d.dia), ...dados }, update: dados });
    }
    await registrar(tx, empresaId, projetoId, quem, "DIARIO", `Diário de ${dataBR(d.dia)}: ${mudou.join("; ")}`);
    return { mudou: true };
  });
}

/**
 * A foto de atendimento de uma atividade das OS da obra. `miniatura`: a reduzida (a da tela do diário), sem mandar a
 * inteira. O navegador guarda como a foto do atendimento em toda parte (o conteúdo de um id não muda). Fora da obra
 * ou da empresa: 404
 */
export async function respostaFotoDiario(empresaId: string, projetoId: string, fotoId: string, op: { miniatura?: boolean } = {}): Promise<Response> {
  const f = await prisma.fotoAtendimento.findFirst({
    where: { id: fotoId, empresaId, atividade: { ordemServico: { projetoVinculo: { projetoId, empresaId } } } },
    select: SELECT_LEITURA_FOTO_ATENDIMENTO,
  });
  if (!f) return Response.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  if (/^https?:\/\//.test(f.url)) return new Response(null, { status: 302, headers: { Location: f.url, "Cache-Control": "private, no-store" } });
  // R1: no banco ou no armazenamento de arquivos
  return respostaFotoAtendimento(empresaId, f, op);
}

/* ───────── a versão do cliente (O-5, o diário no envio) ───────── */

/**
 * O diário de [de, ate] na versão do cliente (lib/projetos/diario.ts › diarioParaCliente): sem as observações do campo,
 * sem a observação das pausas, a anotação do escritório só com `anotacoes`, até 4 fotos por atividade e dia. `srcFoto`
 * dá o endereço de cada foto (o link público, no cliente). Período invertido: vazio.
 */
export async function diarioDoCliente(empresaId: string, projetoId: string, de: string, ate: string, op: { anotacoes: boolean }, srcFoto: (foto: { id: string; src: string }) => string, agora = new Date()): Promise<DiaCliente[]> {
  if (ate < de) return [];
  const d = await carregarDiario(empresaId, projetoId, de, ate, agora);
  return diarioParaCliente(d.dias, op, srcFoto);
}

/** A foto do diário como data URL, para o PDF (lida no servidor, nunca por HTTP). Fora da empresa ou sem imagem: null */
export async function imagemFotoDiario(empresaId: string, fotoId: string): Promise<string | null> {
  const f = await prisma.fotoAtendimento.findFirst({ where: { id: fotoId, empresaId }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
  if (f) {
    const url = await conteudoFotoAtendimento(empresaId, f).catch(() => null); // R1: no banco ou no armazenamento
    return url && /^data:image\//.test(url) ? url : null;
  }
  const a = await prisma.osAnexo.findFirst({ where: { id: fotoId, tipo: { startsWith: "image/" }, ordemServico: { empresaId } }, select: { conteudo: true, chaveArquivo: true, tipo: true } });
  return a ? conteudoComoDataUrl(a).catch(() => null) : null;
}

/**
 * A foto do diário pelo link do cliente (a rota pública já conferiu o token e as opções assinadas): só a foto de
 * atendimento ou a imagem anexada de uma atividade das OS desta obra, tirada no período do diário que o link mostra
 * (`de`/`ate` nulos: sem limite daquele lado). Fora disso: 404. `miniatura`: a foto de atendimento reduzida (a imagem
 * anexada não tem miniatura: vai inteira). O navegador guarda as duas (o conteúdo de um id não muda).
 */
export async function respostaFotoClienteDiario(empresaId: string, projetoId: string, fotoId: string, periodo: { de: string | null; ate: string | null }, op: { miniatura?: boolean } = {}): Promise<Response> {
  const nao = () => Response.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  const noPeriodo = (em: Date) => { const d = diaBR(em); return (!periodo.de || d >= periodo.de) && (!periodo.ate || d <= periodo.ate); };
  const daObra = { ordemServico: { empresaId, projetoVinculo: { projetoId, empresaId } } };
  const f = await prisma.fotoAtendimento.findFirst({ where: { id: fotoId, empresaId, atividade: daObra }, select: { ...SELECT_LEITURA_FOTO_ATENDIMENTO, criadoEm: true } });
  if (f) {
    if (!noPeriodo(f.criadoEm)) return nao();
    if (/^https?:\/\//.test(f.url)) return new Response(null, { status: 302, headers: { Location: f.url, "Cache-Control": "private, no-store" } });
    return respostaFotoAtendimento(empresaId, f, op); // R1: no banco ou no armazenamento
  }
  const a = await prisma.osAnexo.findFirst({
    where: { id: fotoId, tipo: { startsWith: "image/" }, atividadeId: { not: null }, ...daObra },
    select: { nome: true, conteudo: true, chaveArquivo: true, tipo: true, tamanho: true, criadoEm: true },
  });
  if (!a || !noPeriodo(a.criadoEm)) return nao();
  return respostaDoArquivo(empresaId, a, true, { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}
