/**
 * FOTOS DE LADO: corrigir as fotos antigas da câmera do app que ficaram de lado (plano: docs/fotos-de-lado/plano.md).
 * ALTERA DADO só com `--aplicar`. Nunca roda sozinho: quem roda é o dono, por empresa, com a lista conferida.
 *
 * O problema: de 11/11/2026 (PR #173, câmera rápida) a 07/12/2026 (PR #473, "foto em pé"), a câmera do app desenhava o
 * quadro do vídeo como ele vinha. Com o app travado em retrato, o quadro é sempre retrato: com o celular deitado, o
 * conteúdo saiu de lado. O arquivo não guarda como o celular estava (canvas → JPEG não leva EXIF). Por isso:
 *   - a SIMULAÇÃO (padrão) separa as candidatas (retrato da câmera do app no período) e monta a folha de conferência
 *     (conferir.html): a pessoa marca, foto a foto, se está em pé ou para que lado girar;
 *   - o APLICAR gira só as fotos da lista conferida (`--decisoes`), em lotes pequenos e com limite.
 *
 * Três modos (sempre com `--empresa`; sem `--aplicar`, nada é gravado):
 *   (padrão)               simulação: lista o que mudaria em simulacao.csv / simulacao.json / conferir.html
 *   --aplicar --decisoes   gira as fotos da lista conferida (tabela,id,giro,sha256)
 *   --desfazer <manifesto> volta as fotos de uma execução para o original (com `--aplicar`; sem ele, só lista)
 *
 * Antes de regravar uma foto: a cópia byte a byte do original vai para uma chave NOVA no mesmo armazenamento e para a
 * pasta da execução (originais/), e o manifesto (manifesto.jsonl) registra os dois lados com o sha256. A chave antiga
 * continua lá (o armazenamento nunca sobrescreve). Nada é apagado, em nenhum modo.
 * Idempotente: a foto girada leva uma marca no próprio arquivo (comentário JPEG "frivo-foto-girada"); rodar de novo
 * vê a marca e não gira outra vez. A decisão também leva o sha256 da foto conferida: se a foto mudou, fica como está.
 *
 *   DATABASE_URL=… BLOB_READ_WRITE_TOKEN=… npx vite-node --config vitest.config.ts scripts/fotos-de-lado/corrigir.ts -- --empresa <id>
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import jsQR from "jsqr";
import { identificarTipo } from "@/lib/anexos";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { armazenamento, type Armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa, dataUrlDe, novaChave, sha256Hex, type TipoArquivo } from "@/lib/arquivos/chave";
import { reduzirMiniatura } from "@/lib/arquivos/foto-reduzir";
import { CACHE_MINIATURA_SEGUNDOS } from "@/lib/arquivos/servidor";
import { prisma } from "@/lib/prisma";

/* ───────────────────────── O período (do git) ───────────────────────── */

export const TABELAS = ["fotos_atendimento", "os_anexos", "os_comentarios_fotos"] as const;
export type Tabela = (typeof TABELAS)[number];

/** Desde quando a câmera ao vivo do app grava em cada tabela (merge na master, UTC) */
export const INICIO: Record<Tabela, { pr: number; sha: string; em: string }> = {
  // Câmera rápida (PR #173): fotos do equipamento (fotos_atendimento) e gerais da OS (os_anexos)
  fotos_atendimento: { pr: 173, sha: "487eeda3", em: "2026-11-11T15:24:28Z" },
  os_anexos: { pr: 173, sha: "487eeda3", em: "2026-11-11T15:24:28Z" },
  // A câmera do chat (PR #442, A21: várias fotos de uma vez); antes, o chat do app só abria a câmera do sistema
  os_comentarios_fotos: { pr: 442, sha: "d3ad75fe", em: "2026-12-07T01:45:17Z" },
};
/** A correção na origem (PR #473, "foto em pé") */
export const CORRECAO = { pr: 473, sha: "529eba6c", em: "2026-12-07T22:26:23Z" };
/** Depois da correção: app antigo ainda aberto no aparelho, ou fila sem sinal que subiu depois */
export const MARGEM_DIAS = 3;
export const FIM_PADRAO = new Date(Date.parse(CORRECAO.em) + MARGEM_DIAS * 86_400_000).toISOString();

/* ───────────────────────── A marca no arquivo girado ───────────────────────── */

const MARCA = "frivo-foto-girada";
export type Giro = 90 | 180 | 270;
const GIROS: readonly number[] = [90, 180, 270];

/** Os segmentos do cabeçalho JPEG até o começo da imagem (SOS) */
function segmentosJpeg(b: Uint8Array): { marcador: number; inicio: number; fim: number }[] {
  const r: { marcador: number; inicio: number; fim: number }[] = [];
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return r;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marcador = b[p + 1];
    if (marcador === 0xda || marcador === 0xd9) break;
    const tam = (b[p + 2] << 8) | b[p + 3];
    r.push({ marcador, inicio: p, fim: p + 2 + tam });
    p += 2 + tam;
  }
  return r;
}

/** A marca de foto já girada por este script (comentário JPEG), ou null */
export function lerMarca(b: Uint8Array): { giro: number; original: string } | null {
  for (const s of segmentosJpeg(b)) {
    if (s.marcador !== 0xfe) continue;
    const texto = Buffer.from(b.subarray(s.inicio + 4, s.fim)).toString("latin1");
    const m = new RegExp(`^${MARCA};giro=(\\d+);original=([0-9a-f]{64})`).exec(texto);
    if (m) return { giro: Number(m[1]), original: m[2] };
  }
  return null;
}

/** Põe a marca (comentário JPEG, que nenhum visualizador mostra) logo depois do cabeçalho JFIF */
export function marcar(b: Uint8Array, giro: Giro, originalSha: string): Uint8Array {
  const texto = Buffer.from(`${MARCA};giro=${giro};original=${originalSha}`, "latin1");
  const seg = Buffer.concat([Buffer.from([0xff, 0xfe, (texto.length + 2) >> 8, (texto.length + 2) & 0xff]), texto]);
  const app0 = segmentosJpeg(b)[0];
  const corte = app0 && app0.marcador === 0xe0 ? app0.fim : 2;
  return new Uint8Array(Buffer.concat([b.subarray(0, corte), seg, b.subarray(corte)]));
}

/* ───────────────────────── Olhar a foto ───────────────────────── */

export type Analise = { tipo: string | null; largura: number; altura: number; orientacaoExif: number | null; marca: { giro: number; original: string } | null };

export async function analisar(bytes: Uint8Array): Promise<Analise> {
  const tipo = identificarTipo(bytes);
  let largura = 0, altura = 0, orientacaoExif: number | null = null;
  try {
    const m = await sharp(bytes, { failOn: "error" }).metadata();
    largura = m.width ?? 0;
    altura = m.height ?? 0;
    orientacaoExif = m.orientation ?? null;
  } catch { /* ilegível: largura 0 */ }
  return { tipo, largura, altura, orientacaoExif, marca: tipo === "image/jpeg" ? lerMarca(bytes) : null };
}

/** 9:16 (1080×1920 → 900×1600 ou 720×1280): o quadro do vídeo da câmera ao vivo em retrato */
export const eh9x16 = (l: number, a: number) => a > l && Math.abs(l / a - 9 / 16) <= 0.02;

/**
 * Dica pelo QR da etiqueta: se a foto tem um QR legível, o giro que deixa o QR em pé. Etiqueta costuma estar colada em
 * pé, mas nem sempre: é só uma dica para a conferência, nunca decide sozinha. null = sem QR legível.
 */
export async function dicaDoQr(bytes: Uint8Array): Promise<0 | Giro | null> {
  try {
    const { data, info } = await sharp(bytes).resize(1000, 1000, { fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const qr = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, { inversionAttempts: "dontInvert" });
    if (!qr) return null;
    const { topLeftCorner: a, topRightCorner: b } = qr.location;
    // O QR aparece girado `angulo` graus no sentido horário; o giro que o põe em pé é o que falta para 360
    const angulo = (Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI / 90) * 90 + 360) % 360;
    return ((360 - angulo) % 360) as 0 | Giro;
  } catch {
    return null;
  }
}

/** Gira de verdade (pixels), JPEG sem metadados, com a marca */
export async function girar(bytes: Uint8Array, giro: Giro, originalSha: string): Promise<Uint8Array> {
  const saida = await sharp(bytes, { failOn: "error" }).rotate(giro).jpeg({ quality: 90 }).toBuffer();
  return marcar(new Uint8Array(saida), giro, originalSha);
}

/** Gira uma miniatura que já existe (a do chat, feita no aparelho): mesmo tamanho, sem marca */
async function girarMiniatura(bytes: Uint8Array, giro: Giro): Promise<Uint8Array> {
  return new Uint8Array(await sharp(bytes, { failOn: "error" }).rotate(giro).jpeg({ quality: 75 }).toBuffer());
}

/* ───────────────────────── As linhas ───────────────────────── */

/** Uma foto, de qualquer das três tabelas, com o que importa para ler, decidir e regravar */
export type Linha = {
  tabela: Tabela; id: string; empresaId: string; criadoEm: Date;
  /** `url` (fotos_atendimento) ou `conteudo` (os_anexos, chat): a data URL quando a foto mora no banco */
  texto: string;
  chaveArquivo: string | null; chaveMiniatura: string | null; sha256: string | null; tamanho: number | null;
  /** Só chat: a miniatura embutida (data URL) */
  miniatura: string | null;
  /** os_anexos: atividade (nula = escritório) e origem (GALERIA); chat: APP ou ESCRITORIO */
  atividadeId: string | null; origem: string | null;
};

const TIPO_FOTO: Record<Tabela, TipoArquivo> = { fotos_atendimento: "atendimento-foto", os_anexos: "os-anexo", os_comentarios_fotos: "chat" };
const TIPO_MINI: Record<Tabela, TipoArquivo> = { fotos_atendimento: "atendimento-miniatura", os_anexos: "os-anexo", os_comentarios_fotos: "chat-miniatura" };

const BASE = { id: true, criadoEm: true, chaveArquivo: true, chaveMiniatura: true, sha256: true, tamanho: true } as const;

/** Lê as linhas de uma tabela, SEMPRE de uma empresa só; por período (simulação) ou por ids (aplicar/desfazer) */
async function lerLinhas(tabela: Tabela, empresaId: string, f: { de?: Date; ate?: Date; ids?: string[]; depoisDe?: string; take?: number }): Promise<Linha[]> {
  const periodo = f.de || f.ate ? { criadoEm: { ...(f.de && { gte: f.de }), ...(f.ate && { lte: f.ate }) } } : {};
  const onde = { ...periodo, ...(f.ids && { id: { in: f.ids } }), ...(f.depoisDe !== undefined && { id: { gt: f.depoisDe } }) };
  const pag = { orderBy: { id: "asc" as const }, ...(f.take && { take: f.take }) };
  if (tabela === "fotos_atendimento") {
    const r = await prisma.fotoAtendimento.findMany({ where: { empresaId, ...onde }, select: { ...BASE, url: true }, ...pag });
    return r.map((x) => ({ tabela, empresaId, ...x, texto: x.url, miniatura: null, atividadeId: null, origem: null }));
  }
  if (tabela === "os_anexos") {
    const r = await prisma.osAnexo.findMany({
      where: { ordemServico: { empresaId }, tipo: { startsWith: "image/" }, ...onde },
      select: { ...BASE, conteudo: true, atividadeId: true, origem: true }, ...pag,
    });
    return r.map((x) => ({ tabela, empresaId, ...x, texto: x.conteudo, miniatura: null }));
  }
  const r = await prisma.osComentarioFoto.findMany({
    where: { empresaId, ...onde }, select: { ...BASE, conteudo: true, miniatura: true, comentario: { select: { origem: true } } }, ...pag,
  });
  return r.map(({ comentario, ...x }) => ({ tabela, empresaId, ...x, texto: x.conteudo, atividadeId: null, origem: comentario.origem }));
}

/** Os bytes da foto: do armazenamento (chave desta empresa) ou da data URL do banco */
async function bytesDaFoto(l: Linha, a: Armazenamento): Promise<Uint8Array | null> {
  if (l.chaveArquivo) {
    if (!chaveDaEmpresa(l.chaveArquivo, l.empresaId)) return null;
    try { return await a.ler(l.chaveArquivo); } catch { return null; }
  }
  return l.texto ? decodificarDataUrl(l.texto) : null;
}

/** Grava numa chave nova e confere (tamanho + sha256 lidos de volta). Nunca apaga: falhou, devolve null */
async function gravarConferido(a: Armazenamento, empresaId: string, tipo: TipoArquivo, bytes: Uint8Array, cache?: boolean): Promise<string | null> {
  const chave = novaChave(empresaId, tipo, "image/jpeg");
  try {
    await a.gravar(chave, bytes, "image/jpeg", cache ? { cacheSegundos: CACHE_MINIATURA_SEGUNDOS } : undefined);
    const volta = await a.ler(chave);
    return volta && volta.length === bytes.length && sha256Hex(volta) === sha256Hex(bytes) ? chave : null;
  } catch {
    return null;
  }
}

/* ───────────────────────── Classificar ───────────────────────── */

export type Classe = "candidata" | "duvidosa" | "fora";
export type Classificacao = { classe: Classe; motivo: string };

/**
 * O que é CERTO fica "fora" (não é deste problema); retrato 9:16 da câmera do app no período é "candidata"; outro
 * retrato do app no período é "duvidosa" (a câmera ao vivo de alguns aparelhos entrega 3:4; a do sistema também).
 * Candidata NÃO quer dizer de lado: a foto tirada em pé também é retrato 9:16. Quem decide é a conferência.
 */
export function classificar(l: Linha, an: Analise | null, periodo: { de: Date; ate: Date }): Classificacao {
  if (l.tabela === "os_anexos" && !l.atividadeId) return { classe: "fora", motivo: "enviada pelo escritório" };
  if (l.tabela === "os_anexos" && l.origem === "GALERIA") return { classe: "fora", motivo: "da galeria do celular (já sai em pé)" };
  if (l.tabela === "os_comentarios_fotos" && l.origem !== "APP") return { classe: "fora", motivo: "enviada pelo escritório" };
  const de = Math.max(periodo.de.getTime(), Date.parse(INICIO[l.tabela].em));
  if (l.criadoEm.getTime() < de || l.criadoEm.getTime() > periodo.ate.getTime()) return { classe: "fora", motivo: "fora do período" };
  if (!an) return { classe: "fora", motivo: "sem leitura (arquivo indisponível ou de outra empresa)" };
  if (an.marca) return { classe: "fora", motivo: `já corrigida (girada ${an.marca.giro}°)` };
  if (an.tipo !== "image/jpeg") return { classe: "fora", motivo: an.tipo ? "não é JPEG (o app só grava JPEG)" : "não é imagem" };
  if (!an.largura || !an.altura) return { classe: "fora", motivo: "imagem ilegível" };
  if (an.orientacaoExif && an.orientacaoExif !== 1) return { classe: "fora", motivo: `tem marca de orientação (EXIF ${an.orientacaoExif}): não é deste problema` };
  if (an.largura >= an.altura) return { classe: "fora", motivo: "paisagem: a câmera do app só gravava paisagem com a tela girada junto, e aí já saía em pé" };
  if (eh9x16(an.largura, an.altura)) return { classe: "candidata", motivo: "retrato 9:16 da câmera do app no período" };
  return { classe: "duvidosa", motivo: "retrato fora de 9:16 no período (mais provável câmera do sistema)" };
}

/* ───────────────────────── CSV ───────────────────────── */

const celula = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const paraCsv = (cab: string[], linhas: Record<string, unknown>[]) => [cab.join(","), ...linhas.map((l) => cab.map((c) => celula(l[c])).join(","))].join("\n") + "\n";

export function lerCsv(texto: string): Record<string, string>[] {
  const linhas: string[][] = [];
  let campo = "", linha: string[] = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.some((x) => x !== "")) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); if (linha.some((x) => x !== "")) linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return cab ? resto.map((l) => Object.fromEntries(cab.map((c, i) => [c.trim(), (l[i] ?? "").trim()]))) : [];
}

/* ───────────────────────── Simulação ───────────────────────── */

export type ItemSimulacao = {
  tabela: Tabela; id: string; empresa_id: string; criado_em: string; onde: "armazenamento" | "banco"; referencia: string;
  largura: number; altura: number; proporcao: string; exif_orientacao: number | ""; classe: Classe; motivo: string;
  periodo: "antes da correção" | "margem" | ""; dica_qr: string; giro: string; sha256: string;
};
const CAB_SIMULACAO = ["tabela", "id", "empresa_id", "criado_em", "onde", "referencia", "largura", "altura", "proporcao", "exif_orientacao", "classe", "motivo", "periodo", "dica_qr", "giro", "sha256"];

export type Opcoes = {
  modo: "simular" | "aplicar" | "desfazer";
  empresa: string;
  aplicar: boolean;
  de?: Date; ate?: Date;
  tabelas?: Tabela[];
  decisoes?: string; manifesto?: string;
  limite?: number; lote?: number;
  saida?: string;
  semMiniaturas?: boolean;
  log?: (s: string) => void;
};

export type Resumo = { modo: Opcoes["modo"]; aplicar: boolean; empresa: string; saida: string; vistas: number; feitas: number; puladas: number; falhas: number; porClasse: Record<string, number> };

const proporcao = (l: number, a: number) => (l && a ? (l / a).toFixed(4) : "");
const agoraArquivo = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
export const LOTE_PADRAO = 10;
export const LIMITE_PADRAO_APLICAR = 20;
export const LIMITE_MAX_APLICAR = 200;

function pastaDeSaida(op: Opcoes): string {
  const p = op.saida ?? path.join("fotos-de-lado-saida", `${op.empresa}-${agoraArquivo()}-${op.modo}${op.aplicar ? "" : "-simulacao"}`);
  fs.mkdirSync(p, { recursive: true });
  return p;
}

async function exigirArmazenamento(): Promise<Armazenamento> {
  const a = await armazenamento();
  if (!a) throw new Error("Armazenamento desligado (sem BLOB_READ_WRITE_TOKEN): nada foi feito.");
  return a;
}

async function simular(op: Opcoes, a: Armazenamento, saida: string, log: (s: string) => void): Promise<Resumo> {
  const de = op.de ?? new Date(Math.min(...TABELAS.map((t) => Date.parse(INICIO[t].em))));
  const ate = op.ate ?? new Date(FIM_PADRAO);
  const lote = op.lote ?? 20;
  const itens: ItemSimulacao[] = [];
  const miniaturas = new Map<string, string>();
  const resumo: Resumo = { modo: "simular", aplicar: false, empresa: op.empresa, saida, vistas: 0, feitas: 0, puladas: 0, falhas: 0, porClasse: {} };
  for (const tabela of op.tabelas ?? TABELAS) {
    const deTabela = new Date(Math.max(de.getTime(), Date.parse(INICIO[tabela].em)));
    let depoisDe = "";
    while (!op.limite || resumo.vistas < op.limite) {
      const linhas = await lerLinhas(tabela, op.empresa, { de: deTabela, ate, depoisDe, take: op.limite ? Math.min(lote, op.limite - resumo.vistas) : lote });
      if (!linhas.length) break;
      for (const l of linhas) {
        depoisDe = l.id;
        resumo.vistas++;
        const bytes = await bytesDaFoto(l, a);
        const an = bytes ? await analisar(bytes) : null;
        const c = classificar(l, an, { de, ate });
        const dica = c.classe !== "fora" && bytes ? await dicaDoQr(bytes) : null;
        itens.push({
          tabela, id: l.id, empresa_id: l.empresaId, criado_em: l.criadoEm.toISOString(),
          onde: l.chaveArquivo ? "armazenamento" : "banco", referencia: l.chaveArquivo ?? "banco",
          largura: an?.largura ?? 0, altura: an?.altura ?? 0, proporcao: proporcao(an?.largura ?? 0, an?.altura ?? 0),
          exif_orientacao: an?.orientacaoExif ?? "", classe: c.classe, motivo: c.motivo,
          periodo: c.classe === "fora" ? "" : l.criadoEm.getTime() <= Date.parse(CORRECAO.em) ? "antes da correção" : "margem",
          dica_qr: dica === null ? "" : String(dica), giro: "", sha256: bytes ? sha256Hex(bytes) : "",
        });
        resumo.porClasse[c.classe] = (resumo.porClasse[c.classe] ?? 0) + 1;
        if (c.classe !== "fora" && bytes && !op.semMiniaturas) {
          const m = await sharp(bytes).resize(240, 240, { fit: "inside" }).jpeg({ quality: 60 }).toBuffer().catch(() => null);
          if (m) miniaturas.set(`${tabela}:${l.id}`, dataUrlDe("image/jpeg", new Uint8Array(m)));
        }
        log(`${tabela} ${l.id} ${c.classe}: ${c.motivo}${dica !== null ? ` (dica do QR: ${dica}°)` : ""}`);
      }
    }
  }
  fs.writeFileSync(path.join(saida, "simulacao.csv"), paraCsv(CAB_SIMULACAO, itens));
  fs.writeFileSync(path.join(saida, "simulacao.json"), JSON.stringify({ empresa: op.empresa, de: de.toISOString(), ate: ate.toISOString(), itens }, null, 2));
  fs.writeFileSync(path.join(saida, "conferir.html"), folhaDeConferencia(op.empresa, itens.filter((i) => i.classe !== "fora"), miniaturas));
  return resumo;
}

/** A folha de conferência: um arquivo local, sem nada de fora. Marca-se o giro de cada foto e baixa-se decisoes.csv */
export function folhaDeConferencia(empresa: string, itens: ItemSimulacao[], miniaturas: Map<string, string>): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cartao = (i: ItemSimulacao) => {
    const k = `${i.tabela}:${i.id}`;
    const opcoes: [string, string][] = [["0", "Em pé"], ["270", "Girar para a esquerda"], ["90", "Girar para a direita"], ["180", "De ponta-cabeça"]];
    return `<figure data-k="${esc(k)}" data-tabela="${esc(i.tabela)}" data-id="${esc(i.id)}" data-sha="${esc(i.sha256)}">
<div class="quadro">${miniaturas.has(k) ? `<img src="${miniaturas.get(k)}" alt="">` : "<span>sem miniatura</span>"}</div>
<figcaption>${esc(i.tabela)} ${esc(i.id)}<br>${esc(i.criado_em.slice(0, 16).replace("T", " "))} · ${i.largura}×${i.altura}${i.dica_qr ? ` · QR: ${esc(i.dica_qr)}°` : ""}</figcaption>
${opcoes.map(([v, t]) => `<label><input type="radio" name="${esc(k)}" value="${v}"${v === "0" ? " checked" : ""}> ${t}</label>`).join("")}
</figure>`;
  };
  const secao = (titulo: string, lista: ItemSimulacao[]) => (lista.length ? `<h2>${titulo} (${lista.length})</h2><div class="grade">${lista.map(cartao).join("\n")}</div>` : "");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fotos de lado: conferência</title>
<style>:root{--fundo:#fff;--texto:#1b1f24;--linha:#d0d7de;--destaque:#0b5cad}@media (prefers-color-scheme:dark){:root{--fundo:#16191d;--texto:#e6e8eb;--linha:#3a4048;--destaque:#6cb0ff}}
body{margin:0;padding:16px;background:var(--fundo);color:var(--texto);font:14px system-ui,sans-serif}h1{font-size:18px}h2{font-size:16px;margin-top:24px}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}figure{margin:0;border:1px solid var(--linha);border-radius:8px;padding:8px}
.quadro{height:200px;display:flex;align-items:center;justify-content:center;overflow:hidden}.quadro img{max-width:180px;max-height:180px;transition:transform .15s}
figcaption{font-size:12px;margin:6px 0;word-break:break-all}label{display:block;padding:2px 0}button{font:inherit;padding:8px 14px;border:1px solid var(--destaque);color:var(--destaque);background:none;border-radius:6px}
.barra{position:sticky;top:0;background:var(--fundo);padding:8px 0;border-bottom:1px solid var(--linha)}</style></head><body>
<h1>Fotos de lado: conferência da empresa ${esc(empresa)}</h1>
<div class="barra"><button type="button" id="baixar">Baixar decisoes.csv</button> <span id="conta"></span></div>
${secao("Retrato 9:16 da câmera do app", itens.filter((i) => i.classe === "candidata"))}
${secao("Outro retrato do app no período", itens.filter((i) => i.classe === "duvidosa"))}
<script>
(function(){
  var chave="fotos-de-lado:${esc(empresa)}";var salvo={};try{salvo=JSON.parse(localStorage.getItem(chave)||"{}")}catch(e){}
  function giro(f){var r=f.querySelector("input:checked");return r?r.value:"0"}
  function mostrar(f){var img=f.querySelector("img");if(img)img.style.transform="rotate("+giro(f)+"deg)"}
  function contar(){var n=0;document.querySelectorAll("figure").forEach(function(f){if(giro(f)!=="0")n++});document.getElementById("conta").textContent=n+" para girar"}
  document.querySelectorAll("figure").forEach(function(f){var v=salvo[f.dataset.k];if(v){var r=f.querySelector('input[value="'+v+'"]');if(r)r.checked=true}mostrar(f);
    f.addEventListener("change",function(){salvo[f.dataset.k]=giro(f);try{localStorage.setItem(chave,JSON.stringify(salvo))}catch(e){}mostrar(f);contar()})});
  contar();
  document.getElementById("baixar").addEventListener("click",function(){var l=["tabela,id,giro,sha256"];
    document.querySelectorAll("figure").forEach(function(f){var g=giro(f);if(g!=="0")l.push([f.dataset.tabela,f.dataset.id,g,f.dataset.sha].join(","))});
    var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([l.join("\\n")+"\\n"],{type:"text/csv"}));a.download="decisoes.csv";a.click()});
})();
</script></body></html>
`;
}

/* ───────────────────────── Aplicar ───────────────────────── */

export type Decisao = { tabela: Tabela; id: string; giro: Giro; sha256: string };

export function lerDecisoes(texto: string): Decisao[] {
  const vistas = new Set<string>();
  const r: Decisao[] = [];
  for (const d of lerCsv(texto)) {
    const giro = Number(d.giro);
    if (!d.giro || giro === 0) continue;
    if (!(TABELAS as readonly string[]).includes(d.tabela)) throw new Error(`Tabela desconhecida na lista: ${d.tabela}`);
    if (!GIROS.includes(giro)) throw new Error(`Giro inválido para ${d.id}: ${d.giro} (use 90, 180 ou 270)`);
    if (!/^[0-9a-f]{64}$/.test(d.sha256 ?? "")) throw new Error(`Sem o sha256 da foto conferida: ${d.id}`);
    const k = `${d.tabela}:${d.id}`;
    if (vistas.has(k)) throw new Error(`Foto repetida na lista: ${d.id}`);
    vistas.add(k);
    r.push({ tabela: d.tabela as Tabela, id: d.id, giro: giro as Giro, sha256: d.sha256 });
  }
  return r;
}

/** O retrato do original guardado na pasta da execução: tudo o que a linha tinha nos campos que mudam */
type Retrato = Pick<Linha, "texto" | "chaveArquivo" | "chaveMiniatura" | "sha256" | "tamanho" | "miniatura">;
const retratoDe = (l: Linha): Retrato => ({ texto: l.texto, chaveArquivo: l.chaveArquivo, chaveMiniatura: l.chaveMiniatura, sha256: l.sha256, tamanho: l.tamanho, miniatura: l.miniatura });

/** Os campos da linha que não são texto grande (o texto e a miniatura do chat ficam no retrato, na pasta) */
type Campos = { chaveArquivo: string | null; chaveMiniatura: string | null; sha256: string | null; tamanho: number | null };
const camposDe = (r: Campos): Campos => ({ chaveArquivo: r.chaveArquivo, chaveMiniatura: r.chaveMiniatura, sha256: r.sha256, tamanho: r.tamanho });

export type LinhaManifesto = {
  acao: "girou"; tabela: Tabela; id: string; empresaId: string; giro: Giro; em: string;
  antes: Campos & {
    /** O texto (url/conteudo) estava vazio: a foto morava só no armazenamento */
    textoVazio: boolean;
    fotoSha256: string;
    /** A cópia byte a byte do original numa chave nova do armazenamento, e na pasta da execução */
    copiaChave: string; copiaLocal: string;
    /** Todos os campos que mudam, como estavam (JSON na pasta da execução) e o sha256 desse arquivo */
    retratoLocal: string; retratoSha256: string;
    /** A data URL do banco se refaz idêntica a partir da cópia (volta mesmo sem a pasta) */
    refazIgual: boolean;
  };
  depois: Campos & { fotoSha256: string };
};

/** Troca a linha SÓ se ela ainda está como foi lida (senão, ninguém mexe nela) */
async function trocarSeIgual(l: Linha, de: Retrato, para: Retrato): Promise<boolean> {
  const igual = { chaveArquivo: de.chaveArquivo, chaveMiniatura: de.chaveMiniatura, sha256: de.sha256 };
  const novos = { chaveArquivo: para.chaveArquivo, chaveMiniatura: para.chaveMiniatura, sha256: para.sha256 };
  if (l.tabela === "fotos_atendimento") {
    const { count } = await prisma.fotoAtendimento.updateMany({
      where: { id: l.id, empresaId: l.empresaId, ...igual, url: de.texto },
      data: { ...novos, url: para.texto, tamanho: para.tamanho },
    });
    return count === 1;
  }
  if (l.tabela === "os_anexos") {
    const { count } = await prisma.osAnexo.updateMany({
      where: { id: l.id, ordemServico: { empresaId: l.empresaId }, ...igual, conteudo: de.texto },
      data: { ...novos, conteudo: para.texto, tamanho: para.tamanho ?? 0 },
    });
    return count === 1;
  }
  const { count } = await prisma.osComentarioFoto.updateMany({
    where: { id: l.id, empresaId: l.empresaId, ...igual, conteudo: de.texto, miniatura: de.miniatura ?? "" },
    data: { ...novos, conteudo: para.texto, tamanho: para.tamanho ?? 0, miniatura: para.miniatura ?? "" },
  });
  return count === 1;
}

const anexar = (arquivo: string, obj: unknown) => fs.appendFileSync(arquivo, JSON.stringify(obj) + "\n");

async function girarUma(d: Decisao, l: Linha, a: Armazenamento, saida: string, periodo: { de: Date; ate: Date }): Promise<["feita" | "pulada" | "falhou", string, LinhaManifesto?]> {
  const bytes = await bytesDaFoto(l, a);
  if (!bytes) return ["falhou", "não deu para ler a foto agora"];
  const an = await analisar(bytes);
  if (an.marca) return ["pulada", `já girada (${an.marca.giro}°)`];
  const shaOriginal = sha256Hex(bytes);
  if (shaOriginal !== d.sha256) return ["pulada", "a foto mudou desde a conferência (sha256 diferente)"];
  const c = classificar(l, an, periodo);
  if (c.classe === "fora") return ["pulada", c.motivo];

  // 1. O original, byte a byte: na pasta da execução e numa chave nova do mesmo armazenamento
  fs.mkdirSync(path.join(saida, "originais"), { recursive: true });
  const base = `${l.tabela}-${l.id}`;
  const copiaLocal = path.join("originais", `${base}.jpg`);
  const retratoLocal = path.join("originais", `${base}.json`);
  fs.writeFileSync(path.join(saida, copiaLocal), bytes);
  const retrato = retratoDe(l);
  const retratoTexto = JSON.stringify(retrato);
  fs.writeFileSync(path.join(saida, retratoLocal), retratoTexto);
  const copiaChave = await gravarConferido(a, l.empresaId, TIPO_FOTO[l.tabela], bytes);
  if (!copiaChave) return ["falhou", "a cópia do original no armazenamento não conferiu; nada mudou"];

  // 2. A foto girada e as miniaturas que existem guardadas
  const nova = await girar(bytes, d.giro, shaOriginal);
  const novo: Retrato = { ...retrato, tamanho: retrato.tamanho == null ? null : nova.length };
  // A data URL do banco, quando existe, acompanha (a foto copiada e ainda não limpa pela migração R1 tem as duas)
  if (l.texto) novo.texto = dataUrlDe("image/jpeg", nova);
  if (l.chaveArquivo) {
    const chave = await gravarConferido(a, l.empresaId, TIPO_FOTO[l.tabela], nova, true);
    if (!chave) return ["falhou", "a foto girada não conferiu no armazenamento; nada mudou"];
    Object.assign(novo, { chaveArquivo: chave, sha256: sha256Hex(nova), tamanho: nova.length });
  } else if (l.tabela !== "fotos_atendimento") novo.tamanho = nova.length;
  if (l.tabela === "os_comentarios_fotos") {
    // A miniatura do chat foi feita no aparelho: gira a mesma (no banco e, se houver, a cópia no armazenamento)
    const mini = l.miniatura ? decodificarDataUrl(l.miniatura) : null;
    const girada = mini && identificarTipo(mini) ? await girarMiniatura(mini, d.giro) : null;
    if (girada) {
      novo.miniatura = dataUrlDe("image/jpeg", girada);
      if (l.chaveMiniatura) {
        const chave = await gravarConferido(a, l.empresaId, TIPO_MINI[l.tabela], girada, true);
        if (!chave) return ["falhou", "a miniatura girada não conferiu no armazenamento; nada mudou"];
        novo.chaveMiniatura = chave;
      }
    }
  } else if (l.chaveMiniatura) {
    // A miniatura guardada é refeita da foto girada, pelo mesmo caminho da gravação (reduzirMiniatura)
    const mini = await reduzirMiniatura(nova);
    const chave = mini ? await gravarConferido(a, l.empresaId, TIPO_MINI[l.tabela], mini, true) : null;
    if (!chave) return ["falhou", "a miniatura nova não conferiu no armazenamento; nada mudou"];
    novo.chaveMiniatura = chave;
  }

  // 3. A linha, só se ainda está como foi lida
  if (!(await trocarSeIgual(l, retrato, novo))) return ["pulada", "a linha mudou no meio; os arquivos novos ficaram sem uso"];
  const m: LinhaManifesto = {
    acao: "girou", tabela: l.tabela, id: l.id, empresaId: l.empresaId, giro: d.giro, em: new Date().toISOString(),
    antes: {
      ...camposDe(retrato), textoVazio: !l.texto, fotoSha256: shaOriginal, copiaChave, copiaLocal, retratoLocal,
      retratoSha256: sha256Hex(Buffer.from(retratoTexto)), refazIgual: !!l.texto && dataUrlDe("image/jpeg", bytes) === l.texto,
    },
    depois: { ...camposDe(novo), fotoSha256: sha256Hex(nova) },
  };
  return ["feita", `girada ${d.giro}°${l.chaveArquivo ? ` ${novo.chaveArquivo}` : " (no banco)"}; original em ${copiaChave}`, m];
}

async function aplicarDecisoes(op: Opcoes, a: Armazenamento, saida: string, log: (s: string) => void): Promise<Resumo> {
  if (!op.decisoes) throw new Error("--aplicar precisa de --decisoes <arquivo.csv> (a lista conferida).");
  const todas = lerDecisoes(fs.readFileSync(op.decisoes, "utf8"));
  const limite = Math.min(op.limite ?? LIMITE_PADRAO_APLICAR, LIMITE_MAX_APLICAR);
  const lote = Math.max(1, Math.min(50, op.lote ?? LOTE_PADRAO));
  const periodo = { de: op.de ?? new Date(0), ate: op.ate ?? new Date(FIM_PADRAO) };
  const manifesto = path.join(saida, "manifesto.jsonl");
  anexar(manifesto, { acao: "inicio", empresa: op.empresa, decisoes: path.basename(op.decisoes), limite, em: new Date().toISOString() });
  const resumo: Resumo = { modo: "aplicar", aplicar: true, empresa: op.empresa, saida, vistas: 0, feitas: 0, puladas: 0, falhas: 0, porClasse: {} };
  const fila = todas.slice(0, limite);
  for (let i = 0; i < fila.length; i += lote) {
    for (const tabela of TABELAS) {
      const doLote = fila.slice(i, i + lote).filter((d) => d.tabela === tabela);
      if (!doLote.length) continue;
      const linhas = new Map((await lerLinhas(tabela, op.empresa, { ids: doLote.map((d) => d.id) })).map((l) => [l.id, l]));
      for (const d of doLote) {
        resumo.vistas++;
        const l = linhas.get(d.id);
        let r: ["feita" | "pulada" | "falhou", string, LinhaManifesto?];
        try { r = l ? await girarUma(d, l, a, saida, periodo) : ["pulada", "não achei nesta empresa"]; } catch (e) { r = ["falhou", `erro: ${(e as Error).message}`]; }
        if (r[2]) anexar(manifesto, r[2]);
        if (r[0] === "feita") resumo.feitas++; else if (r[0] === "pulada") resumo.puladas++; else resumo.falhas++;
        log(`${tabela} ${d.id} ${r[0]}: ${r[1]}`);
      }
    }
  }
  if (todas.length > fila.length) log(`limite de ${limite}: ${todas.length - fila.length} da lista ficaram para a próxima rodada`);
  return resumo;
}

/* ───────────────────────── Desfazer ───────────────────────── */

async function desfazer(op: Opcoes, a: Armazenamento, saida: string, log: (s: string) => void): Promise<Resumo> {
  if (!op.manifesto) throw new Error("--desfazer precisa do caminho do manifesto.jsonl.");
  const pasta = path.dirname(op.manifesto);
  const entradas = fs.readFileSync(op.manifesto, "utf8").split("\n").filter(Boolean).map((s) => JSON.parse(s) as LinhaManifesto | { acao: string })
    .filter((x): x is LinhaManifesto => x.acao === "girou");
  const registro = path.join(saida, "desfazer.jsonl");
  const resumo: Resumo = { modo: "desfazer", aplicar: op.aplicar, empresa: op.empresa, saida, vistas: 0, feitas: 0, puladas: 0, falhas: 0, porClasse: {} };
  for (const m of entradas) {
    resumo.vistas++;
    let r: ["feita" | "pulada" | "falhou", string];
    try { r = await desfazerUma(m, op, a, pasta); } catch (e) { r = ["falhou", `erro: ${(e as Error).message}`]; }
    if (r[0] === "feita") resumo.feitas++; else if (r[0] === "pulada") resumo.puladas++; else resumo.falhas++;
    if (op.aplicar && r[0] === "feita") anexar(registro, { acao: "desfez", tabela: m.tabela, id: m.id, em: new Date().toISOString() });
    log(`${m.tabela} ${m.id} ${r[0]}: ${r[1]}`);
  }
  return resumo;
}

async function desfazerUma(m: LinhaManifesto, op: Opcoes, a: Armazenamento, pasta: string): Promise<["feita" | "pulada" | "falhou", string]> {
  if (m.empresaId !== op.empresa) return ["pulada", "de outra empresa"];
  const [l] = await lerLinhas(m.tabela, op.empresa, { ids: [m.id] });
  if (!l) return ["pulada", "não achei nesta empresa"];
  const atual = await bytesDaFoto(l, a);
  const shaAtual = atual ? sha256Hex(atual) : null;
  if (shaAtual === m.antes.fotoSha256) return ["pulada", "já está como o original"];
  if (shaAtual !== m.depois.fotoSha256 || l.chaveArquivo !== m.depois.chaveArquivo) return ["pulada", "a foto mudou depois da correção; fica como está"];
  // O original: o retrato guardado na pasta (conferido pelo sha256); sem ele, o manifesto e a cópia no armazenamento
  let original: Retrato | null = null;
  const arq = path.join(pasta, m.antes.retratoLocal);
  if (fs.existsSync(arq)) {
    const t = fs.readFileSync(arq, "utf8");
    if (sha256Hex(Buffer.from(t)) === m.antes.retratoSha256) original = JSON.parse(t) as Retrato;
  }
  // Sem a pasta: só as fotos de fotos_atendimento/os_anexos, que o manifesto e a cópia refazem por inteiro
  const semTextoGrande = m.tabela !== "os_comentarios_fotos";
  if (!original && semTextoGrande && m.antes.chaveArquivo && m.antes.textoVazio) original = { ...camposDe(m.antes), texto: "", miniatura: null };
  if (!original && semTextoGrande && !m.antes.chaveArquivo && m.antes.refazIgual) {
    const copia = await a.ler(m.antes.copiaChave).catch(() => null);
    if (copia && sha256Hex(copia) === m.antes.fotoSha256) original = { ...camposDe(m.antes), texto: dataUrlDe("image/jpeg", copia), miniatura: null };
  }
  if (!original) return ["falhou", "sem o original conferido (pasta originais/ ausente ou alterada)"];
  // A foto original ainda está lá (chave antiga) e é a mesma?
  if (original.chaveArquivo) {
    const b = await a.ler(original.chaveArquivo).catch(() => null);
    if (!b || sha256Hex(b) !== m.antes.fotoSha256) {
      if (!m.antes.copiaChave) return ["falhou", "o arquivo original não confere e não há cópia"];
      original = { ...original, chaveArquivo: m.antes.copiaChave };
    }
  }
  if (!op.aplicar) return ["feita", "voltaria ao original"];
  if (!(await trocarSeIgual(l, retratoDe(l), original))) return ["pulada", "a linha mudou no meio"];
  const [depois] = await lerLinhas(m.tabela, op.empresa, { ids: [m.id] });
  const volta = depois ? await bytesDaFoto(depois, a) : null;
  return volta && sha256Hex(volta) === m.antes.fotoSha256 ? ["feita", "original de volta (sha256 conferido)"] : ["falhou", "voltou, mas o sha256 lido não confere"];
}

/* ───────────────────────── Entrada ───────────────────────── */

/** Roda um modo. Simulação por padrão; o detalhe de cada foto vai para `log` e para os arquivos da pasta de saída */
export async function corrigirFotosDeLado(op: Opcoes): Promise<Resumo> {
  const log = op.log ?? ((s: string) => console.log(s));
  if (!op.empresa) throw new Error("Diga a empresa: --empresa <id> (uma por vez).");
  const a = await exigirArmazenamento();
  const saida = pastaDeSaida(op);
  log(`${new Date().toISOString()} início: ${op.modo}${op.aplicar ? " (APLICANDO)" : " (simulação, nada é gravado)"} empresa=${op.empresa} saída=${saida}`);
  const resumo = op.modo === "aplicar" ? await aplicarDecisoes(op, a, saida, log) : op.modo === "desfazer" ? await desfazer(op, a, saida, log) : await simular(op, a, saida, log);
  fs.writeFileSync(path.join(saida, "resumo.json"), JSON.stringify(resumo, null, 2));
  log(`${new Date().toISOString()} fim: ${JSON.stringify(resumo)}`);
  return resumo;
}

/** Os argumentos da linha de comando */
export function lerArgumentos(argv: string[]): Opcoes {
  const valores = (nome: string) => argv.flatMap((x, i) => (x === nome && argv[i + 1] && !argv[i + 1].startsWith("--") ? [argv[i + 1]] : []));
  const um = (nome: string) => {
    const v = valores(nome);
    if (argv.includes(nome) && !v.length) throw new Error(`${nome} precisa de um valor.`);
    return v[0];
  };
  const numero = (nome: string) => {
    const v = um(nome);
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`${nome} precisa ser um número inteiro maior que zero.`);
    return n;
  };
  const data = (nome: string) => {
    const v = um(nome);
    if (v === undefined) return undefined;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new Error(`${nome}: data inválida (${v}).`);
    return d;
  };
  const empresas = valores("--empresa");
  if (empresas.length !== 1 || empresas[0].includes(",")) throw new Error("Diga UMA empresa: --empresa <id>.");
  const decisoes = um("--decisoes");
  const manifesto = um("--desfazer");
  const aplicar = argv.includes("--aplicar");
  if (decisoes && manifesto) throw new Error("--decisoes e --desfazer juntos: escolha um.");
  if (aplicar && !decisoes && !manifesto) throw new Error("--aplicar precisa de --decisoes <arquivo.csv> (a lista conferida) ou de --desfazer <manifesto>.");
  if (decisoes && !aplicar) throw new Error("--decisoes só vale com --aplicar. Para simular, rode sem os dois.");
  const tabelas = valores("--tabela").flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  for (const t of tabelas) if (!(TABELAS as readonly string[]).includes(t)) throw new Error(`Tabela desconhecida: ${t} (use ${TABELAS.join(", ")}).`);
  return {
    modo: manifesto ? "desfazer" : decisoes ? "aplicar" : "simular",
    empresa: empresas[0], aplicar, decisoes, manifesto,
    de: data("--de"), ate: data("--ate"), tabelas: tabelas.length ? (tabelas as Tabela[]) : undefined,
    limite: numero("--limite"), lote: numero("--lote"), saida: um("--saida"), semMiniaturas: argv.includes("--sem-miniaturas"),
  };
}

async function principal() {
  if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL no ambiente: nada foi feito.");
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("Falta BLOB_READ_WRITE_TOKEN no ambiente: nada foi feito.");
  const resumo = await corrigirFotosDeLado(lerArgumentos(process.argv.slice(2)));
  await prisma.$disconnect();
  process.exitCode = resumo.falhas ? 1 : 0;
}

// Rodado pela linha de comando (vite-node com ESTE arquivo); importado pelos testes ou por outro arquivo, não roda
if (!process.env.VITEST && /vite-node/.test(process.argv[1] ?? "") && process.argv.some((x) => /scripts[\\/]fotos-de-lado[\\/]corrigir\.ts$/.test(x))) {
  principal().catch(async (e) => {
    console.error((e as Error).message);
    await prisma.$disconnect().catch(() => {});
    process.exitCode = 1;
  });
}
