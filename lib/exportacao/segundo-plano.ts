/**
 * Saída dos dados (22/12): a exportação dos dados da empresa EM SEGUNDO PLANO, no servidor.
 *
 *  - `pedirExportacao`: registra o pedido (NA_FILA). Uma por vez em cada empresa;
 *  - `gerarExportacao`: monta o ZIP (os CSVs do backup de sempre, lib/exportacao/servidor, e, se pedido, as fotos das
 *    OS e dos equipamentos) e guarda em partes de TAMANHO_PARTE, no armazenamento (ou no banco, sem ele). A rota chama
 *    depois de responder (`after`), então o navegador não espera;
 *  - `abrirDownload`: o arquivo pronto, enquanto o link vale, registrando quem baixou;
 *  - `limparVencidas`: apaga as partes das exportações vencidas (o registro fica, para a trilha).
 *
 * Multiempresa: tudo pelo `empresaId` de quem pede (da sessão, conferido no banco: lib/exportacao/acesso). As fotos só
 * se a chave for desta empresa (lerFotoAtendimento, lerFotoEquipamento e lerBytes já recusam a de outra).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { novaChave } from "@/lib/arquivos/chave";
import { lerBytes } from "@/lib/arquivos/servidor";
import { lerFotoAtendimento } from "@/lib/arquivos/foto-atendimento";
import { lerFotoEquipamento } from "@/lib/arquivos/foto-equipamento";
import { zipEmStream, type ArquivoStream } from "@/lib/zip-stream";
import { arquivosDoPacote, emLotes, type Contagem } from "@/lib/exportacao/servidor";
import { nomeDoZip, type ArquivoId, type Parte } from "@/lib/exportacao/arquivos";
import { pacoteCompleto } from "@/lib/exportacao/completa-server";
import { historicoDaCompleta } from "@/lib/exportacao/completa-avisos";
import {
  ARQUIVOS_MAX, PARTE_COMPLETA, VALIDADE_COMPLETA_HORAS, MSG_CAIU, MSG_FOTOS_DEMAIS, MSG_JA_GERANDO, MSG_NAO_PRONTA, MSG_SO_QUEM_GEROU, MSG_VENCIDA, PRAZO_GERANDO_MS, TAMANHO_PARTE,
  emAndamento, extensaoDaFoto, situacaoNaTela, trechoDeNome, venceEm, type ExportacaoTela,
} from "@/lib/exportacao/segundo-plano-regras";

export class ErroExportacao extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const codificador = new TextEncoder();
const so = async function* (bytes: Uint8Array) { yield bytes; };

/* ───────── o pedido ───────── */

/** A completa (LGPD, lib/exportacao/completa) só entra pela rota dela, que pede a senha de novo */
export type ParteDoPedido = Parte | typeof PARTE_COMPLETA;

export async function pedirExportacao(o: { empresaId: string; usuario: { id: string; nome: string }; parte: ParteDoPedido; comFotos: boolean; agora?: Date }) {
  const agora = o.agora ?? new Date();
  // Uma por vez em cada empresa: dois pedidos juntos (duplo clique, duas abas) entram um depois do outro
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`exportar-dados:${o.empresaId}`}))`;
    return pedirNaVez(tx, o, agora);
  });
}

async function pedirNaVez(tx: Prisma.TransactionClient, o: Parameters<typeof pedirExportacao>[0], agora: Date) {
  const abertas = await tx.exportacaoDados.findMany({
    where: { empresaId: o.empresaId, situacao: { in: ["NA_FILA", "GERANDO"] } },
    select: { id: true, situacao: true, criadoEm: true, iniciadaEm: true, expiraEm: true },
  });
  for (const a of abertas) {
    if (emAndamento(situacaoNaTela(a, agora))) throw new ErroExportacao(MSG_JA_GERANDO, 409);
    // A que caiu no meio (passou do prazo): marca como falha e libera
    await tx.exportacaoDados.updateMany({ where: { id: a.id, empresaId: o.empresaId, situacao: a.situacao }, data: { situacao: "FALHOU", erro: MSG_CAIU } });
  }
  const dados = { empresaId: o.empresaId, usuarioId: o.usuario.id, usuarioNome: o.usuario.nome, parte: o.parte, comFotos: o.comFotos, situacao: "NA_FILA", criadoEm: agora };
  if (o.parte !== PARTE_COMPLETA) return tx.exportacaoDados.create({ data: dados, select: { id: true } });
  // Sem o registro no histórico, a completa não é pedida: os dois gravam juntos
  const e = await tx.exportacaoDados.create({ data: dados, select: { id: true } });
  await historicoDaCompleta(tx, { empresaId: o.empresaId, usuarioId: o.usuario.id, acao: "Pediu o Backup da conta", mudancas: [`Fotos: ${o.comFotos ? "Sim" : "Não"}`] });
  return e;
}

/* ───────── as fotos ───────── */

interface FotosDaEmpresa { arquivos: ArquivoStream[]; avisos: string[] }

/** As fotos das OS (do atendimento e anexos de imagem) e dos equipamentos, cada uma lida só na vez dela */
async function fotosDaEmpresa(empresaId: string): Promise<FotosDaEmpresa> {
  const arquivos: ArquivoStream[] = [];
  const avisos: string[] = [];
  const falhou = (onde: string) => { if (avisos.length < 200) avisos.push(`${onde}: foto indisponível agora`); };

  // Fotos do atendimento: fotos/os/<número da OS>/<equipamento>-<id>.<ext>
  for await (const lote of emLotes((depoisDe, take) => prisma.fotoAtendimento.findMany({
    where: { empresaId, ...(depoisDe ? { id: { gt: depoisDe } } : {}) }, orderBy: { id: "asc" }, take,
    select: {
      id: true, url: true, chaveArquivo: true, chaveMiniatura: true, tamanho: true,
      atividade: { select: { ordemServico: { select: { numero: true } } } },
      equipamento: { select: { nome: true, modelo: true, patrimonio: true } },
    },
  }))) {
    for (const f of lote) {
      const os = trechoDeNome(f.atividade.ordemServico.numero, "sem-numero");
      const equip = trechoDeNome(f.equipamento.patrimonio || f.equipamento.nome || f.equipamento.modelo, "equipamento");
      const linha = { url: f.url, chaveArquivo: f.chaveArquivo, chaveMiniatura: f.chaveMiniatura, tamanho: f.tamanho };
      arquivos.push({
        nome: `fotos/os/${os}/${equip}-${f.id}.${extensaoDaFoto(f.chaveArquivo ?? f.url.slice(0, 30))}`,
        partes: async function* () {
          const r = await lerFotoAtendimento(empresaId, linha);
          if (r.ok) yield r.bytes; else falhou(`OS ${f.atividade.ordemServico.numero}`);
        },
      });
    }
  }

  // Anexos de imagem da OS: fotos/os/<número da OS>/anexo-<id>.<ext>
  for await (const lote of emLotes((depoisDe, take) => prisma.osAnexo.findMany({
    where: { ordemServico: { empresaId }, tipo: { startsWith: "image/" }, ...(depoisDe ? { id: { gt: depoisDe } } : {}) }, orderBy: { id: "asc" }, take,
    select: { id: true, tipo: true, conteudo: true, chaveArquivo: true, ordemServico: { select: { numero: true } } },
  }))) {
    for (const a of lote) {
      const os = trechoDeNome(a.ordemServico.numero, "sem-numero");
      arquivos.push({
        nome: `fotos/os/${os}/anexo-${a.id}.${extensaoDaFoto(`data:${a.tipo}`)}`,
        partes: async function* () {
          const bytes = await lerBytes(a);
          if (bytes) yield bytes; else falhou(`OS ${a.ordemServico.numero}`);
        },
      });
    }
  }

  // Fotos do equipamento: fotos/equipamentos/<patrimônio ou nome>-<id>-<n>.<ext>
  for await (const lote of emLotes((depoisDe, take) => prisma.equipamento.findMany({
    where: { empresaId, fotos: { isEmpty: false }, ...(depoisDe ? { id: { gt: depoisDe } } : {}) }, orderBy: { id: "asc" }, take,
    select: { id: true, nome: true, modelo: true, patrimonio: true, fotos: true },
  }))) {
    for (const e of lote) {
      const base = trechoDeNome(e.patrimonio || e.nome || e.modelo, "equipamento");
      e.fotos.forEach((valor, i) => {
        arquivos.push({
          nome: `fotos/equipamentos/${base}-${e.id}-${i + 1}.${extensaoDaFoto(valor.slice(0, 80))}`,
          partes: async function* () {
            const r = await lerFotoEquipamento(empresaId, valor);
            if (r.ok) yield r.bytes; else falhou(`Equipamento ${e.patrimonio || e.nome || e.modelo}`);
          },
        });
      });
    }
  }

  if (arquivos.length) {
    arquivos.unshift({
      nome: "fotos/LEIA-ME.txt",
      partes: () => so(codificador.encode([
        "Fotos da empresa, como estão no Frivo:",
        "  fotos/os/<número da OS>/            as fotos do atendimento (pelo equipamento) e os anexos de imagem da OS",
        "  fotos/equipamentos/                 as fotos do cadastro de cada equipamento",
        "O número da OS e o código do equipamento batem com os CSVs de OS e de equipamentos (o id está no nome do arquivo).",
        "Foto que estava indisponível na hora da exportação sai com 0 bytes (a lista está na tela da exportação).",
      ].join("\r\n") + "\r\n")),
    });
  }
  return { arquivos, avisos };
}

/* ───────── a geração ───────── */

/** Guarda uma parte do ZIP: no armazenamento (a linha guarda a chave) ou, sem ele, no banco */
async function guardarParte(e: { id: string; empresaId: string }, ordem: number, bytes: Uint8Array) {
  const a = await armazenamento();
  if (a) {
    const chave = novaChave(e.empresaId, "exportacao", "application/zip");
    await a.gravar(chave, bytes, "application/zip");
    await prisma.exportacaoDadosParte.create({ data: { exportacaoId: e.id, empresaId: e.empresaId, ordem, tamanho: bytes.length, chaveArquivo: chave } });
  } else {
    await prisma.exportacaoDadosParte.create({ data: { exportacaoId: e.id, empresaId: e.empresaId, ordem, tamanho: bytes.length, conteudo: Buffer.from(bytes) } });
  }
}

async function apagarPartes(exportacaoId: string, empresaId: string) {
  const partes = await prisma.exportacaoDadosParte.findMany({ where: { exportacaoId, empresaId, chaveArquivo: { not: null } }, select: { id: true, chaveArquivo: true } });
  const a = partes.length ? await armazenamento() : null;
  // A parte que o armazenamento não apagou continua no banco, para a próxima limpeza tentar de novo (nada fica órfão lá)
  const ficaram: string[] = [];
  for (const p of partes) {
    try { if (!a) throw new Error("armazenamento desligado"); await a.apagar(p.chaveArquivo!); } catch { ficaram.push(p.id); }
  }
  if (ficaram.length) console.error("[exportacao-segundo-plano] partes a apagar depois", exportacaoId, ficaram.length);
  await prisma.exportacaoDadosParte.deleteMany({ where: { exportacaoId, empresaId, id: { notIn: ficaram } } });
}

/**
 * Gera a exportação pedida (a rota chama depois de responder). Só pega a que está NA_FILA (duas chamadas não geram a
 * mesma). Termina PRONTA, com o vencimento do link, ou FALHOU, com o motivo e sem partes guardadas.
 */
export async function gerarExportacao(id: string, empresaId: string, agora: Date = new Date()): Promise<void> {
  const pego = await prisma.exportacaoDados.updateMany({ where: { id, empresaId, situacao: "NA_FILA" }, data: { situacao: "GERANDO", iniciadaEm: agora } });
  if (!pego.count) return;
  const e = await prisma.exportacaoDados.findFirstOrThrow({ where: { id, empresaId }, select: { id: true, empresaId: true, parte: true, comFotos: true, usuarioNome: true } });
  try {
    const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { nome: true, cnpj: true } });
    const completa = e.parte === PARTE_COMPLETA
      ? pacoteCompleto({ empresaId, comFotos: e.comFotos, empresa: empresa.nome, cnpj: empresa.cnpj, geradoEm: agora, geradoPor: e.usuarioNome }) : null;
    const contagens = new Map<ArquivoId, Contagem>();
    const arquivos = completa ? [] : arquivosDoPacote(empresaId, e.parte as Parte, { empresa: empresa.nome, cnpj: empresa.cnpj, geradoEm: agora, geradoPor: e.usuarioNome }, contagens);
    const fotos = e.comFotos && !completa ? await fotosDaEmpresa(empresaId) : { arquivos: [], avisos: [] };
    if (arquivos.length + fotos.arquivos.length > ARQUIVOS_MAX) throw new ErroExportacao(MSG_FOTOS_DEMAIS);

    let buffer: Uint8Array[] = [];
    let noBuffer = 0, ordem = 0, total = 0, nArquivos = 0;
    const despejar = async () => {
      if (!noBuffer) return;
      const parte = new Uint8Array(Buffer.concat(buffer));
      buffer = []; noBuffer = 0;
      await guardarParte(e, ++ordem, parte);
    };
    for await (const pedaco of zipEmStream(completa?.arquivos ?? [...arquivos, ...fotos.arquivos], { agora, aoTerminar: (r) => { nArquivos = r.arquivos.length; } })) {
      buffer.push(pedaco); noBuffer += pedaco.length; total += pedaco.length;
      if (noBuffer >= TAMANHO_PARTE) await despejar();
    }
    await despejar();
    const linhas = completa ? completa.resumo().linhas : [...contagens.values()].reduce((s, c) => s + c.linhas, 0);
    await prisma.exportacaoDados.updateMany({
      where: { id, empresaId, situacao: "GERANDO" },
      data: { situacao: "PRONTA", concluidaEm: new Date(), expiraEm: completa ? venceEm(new Date(), VALIDADE_COMPLETA_HORAS) : venceEm(new Date()), tamanhoBytes: BigInt(total), arquivos: nArquivos, linhas, avisos: completa ? completa.resumo().avisos : fotos.avisos },
    });
  } catch (err) {
    console.error("[exportacao-segundo-plano] falhou", err);
    await apagarPartes(id, empresaId).catch(() => undefined);
    await prisma.exportacaoDados.updateMany({
      where: { id, empresaId },
      data: { situacao: "FALHOU", concluidaEm: new Date(), erro: err instanceof ErroExportacao ? err.message : "A exportação falhou no meio. Gere de novo, por parte ou sem fotos." },
    });
  }
}

/* ───────── a lista, o vencimento e o download ───────── */

/** O que já não serve para baixar e ainda tem arquivo guardado: a vencida e a que falhou */
const paraApagar = (agora: Date) => ({ partes: { some: {} }, OR: [{ situacao: "PRONTA", expiraEm: { lte: agora } }, { situacao: "FALHOU" }] });

/** Apaga as partes das exportações vencidas e marca como falha as que caíram no meio */
export async function limparVencidas(empresaId: string, agora: Date = new Date()): Promise<void> {
  await marcarQueCairam(empresaId, agora);
  const vencidas = await prisma.exportacaoDados.findMany({ where: { empresaId, ...paraApagar(agora) }, select: { id: true } });
  for (const v of vencidas) await apagarPartes(v.id, empresaId);
}

/**
 * A limpeza de TODAS as empresas, uma vez por dia (junto da rotina /api/cron/arts): o arquivo vencido sai mesmo que
 * ninguém abra a tela de novo. A exportação completa leva salário e documento pessoal.
 */
export async function limparVencidasDeTodas(agora: Date = new Date()): Promise<number> {
  await marcarQueCairam(null, agora);
  const vencidas = await prisma.exportacaoDados.findMany({ where: paraApagar(agora), select: { id: true, empresaId: true }, take: 500 });
  for (const v of vencidas) await apagarPartes(v.id, v.empresaId);
  return vencidas.length;
}

/** null = todas as empresas (a rotina diária) */
async function marcarQueCairam(empresaId: string | null, agora: Date): Promise<void> {
  await prisma.exportacaoDados.updateMany({
    where: { ...(empresaId ? { empresaId } : {}), situacao: { in: ["NA_FILA", "GERANDO"] }, criadoEm: { lt: new Date(agora.getTime() - PRAZO_GERANDO_MS) }, OR: [{ iniciadaEm: null }, { iniciadaEm: { lt: new Date(agora.getTime() - PRAZO_GERANDO_MS) } }] },
    data: { situacao: "FALHOU", erro: MSG_CAIU },
  });
}

export async function listarExportacoes(empresaId: string, agora: Date = new Date(), take = 20): Promise<ExportacaoTela[]> {
  const ls = await prisma.exportacaoDados.findMany({
    where: { empresaId }, orderBy: { criadoEm: "desc" }, take,
    select: {
      id: true, usuarioId: true, parte: true, comFotos: true, situacao: true, usuarioNome: true, criadoEm: true, iniciadaEm: true, concluidaEm: true,
      expiraEm: true, tamanhoBytes: true, arquivos: true, linhas: true, erro: true, avisos: true,
      downloads: { orderBy: { criadoEm: "desc" }, take: 10, select: { usuarioNome: true, criadoEm: true } },
    },
  });
  return ls.map((e) => ({
    id: e.id, usuarioId: e.usuarioId, parte: e.parte, comFotos: e.comFotos, situacao: situacaoNaTela(e, agora), usuarioNome: e.usuarioNome,
    criadoEm: e.criadoEm.toISOString(), concluidaEm: e.concluidaEm?.toISOString() ?? null, expiraEm: e.expiraEm?.toISOString() ?? null,
    tamanhoBytes: e.tamanhoBytes === null ? null : Number(e.tamanhoBytes), arquivos: e.arquivos, linhas: e.linhas,
    erro: e.erro ?? (situacaoNaTela(e, agora) === "FALHOU" && e.situacao !== "FALHOU" ? MSG_CAIU : null), avisos: e.avisos,
    downloads: e.downloads.map((d) => ({ usuarioNome: d.usuarioNome, criadoEm: d.criadoEm.toISOString() })),
  }));
}

/**
 * O arquivo pronto, para quem pode (o administrador da empresa, já conferido pela rota): só desta empresa, só PRONTA e
 * só enquanto o link vale. Registra o download ANTES do primeiro byte.
 */
export async function abrirDownload(o: {
  id: string; empresaId: string; usuario: { id: string; nome: string }; ip: string | null; navegador: string | null; agora?: Date;
}): Promise<{ corpo: ReadableStream<Uint8Array>; tamanho: number; nome: string }> {
  const agora = o.agora ?? new Date();
  const e = await prisma.exportacaoDados.findFirst({
    where: { id: o.id, empresaId: o.empresaId },
    select: { id: true, situacao: true, criadoEm: true, iniciadaEm: true, expiraEm: true, parte: true, usuarioId: true, empresa: { select: { nome: true, nomeFantasia: true } } },
  });
  if (!e) throw new ErroExportacao("Exportação não encontrada. Exporte de novo.", 404);
  const completa = e.parte === PARTE_COMPLETA;
  // Quem gerou confirmou a senha; outro administrador gera a dele
  if (completa && e.usuarioId !== o.usuario.id) throw new ErroExportacao(MSG_SO_QUEM_GEROU, 403);
  const s = situacaoNaTela(e, agora);
  if (s === "VENCIDA") throw new ErroExportacao(MSG_VENCIDA, 410);
  if (s !== "PRONTA") throw new ErroExportacao(MSG_NAO_PRONTA, 409);
  const partes = await prisma.exportacaoDadosParte.findMany({ where: { exportacaoId: e.id, empresaId: o.empresaId }, orderBy: { ordem: "asc" }, select: { id: true, tamanho: true, chaveArquivo: true } });
  if (!partes.length) throw new ErroExportacao(MSG_VENCIDA, 410);
  await prisma.$transaction(async (tx) => {
    await tx.exportacaoDadosDownload.create({
      data: { exportacaoId: e.id, empresaId: o.empresaId, usuarioId: o.usuario.id, usuarioNome: o.usuario.nome, ip: o.ip?.slice(0, 64) ?? null, navegador: o.navegador?.slice(0, 300) ?? null, criadoEm: agora },
    });
    if (completa) await historicoDaCompleta(tx, { empresaId: o.empresaId, usuarioId: o.usuario.id, acao: "Baixou o Backup da conta" });
  });
  const a = await armazenamento();
  let i = 0;
  const corpo = new ReadableStream<Uint8Array>({
    async pull(controle) {
      if (i >= partes.length) { controle.close(); return; }
      const p = partes[i++];
      let bytes: Uint8Array | null = null;
      if (p.chaveArquivo) bytes = a ? await a.ler(p.chaveArquivo) : null;
      else bytes = (await prisma.exportacaoDadosParte.findUnique({ where: { id: p.id }, select: { conteudo: true } }))?.conteudo ?? null;
      if (!bytes) { controle.error(new Error("Parte do arquivo indisponível agora.")); return; }
      controle.enqueue(new Uint8Array(bytes));
    },
  });
  const tamanho = partes.reduce((s, p) => s + p.tamanho, 0);
  return { corpo, tamanho, nome: nomeDoZip(e.empresa.nomeFantasia || e.empresa.nome, e.parte as ParteDoPedido, e.criadoEm) };
}
