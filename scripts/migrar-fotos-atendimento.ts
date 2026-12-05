/**
 * MIGRAÇÃO DAS FOTOS DO ATENDIMENTO ANTIGAS (fotos_atendimento) para o armazenamento de arquivos (teste de campo 05/12,
 * PR R1). Plano, prévia e volta atrás: docs/migracao-fotos-atendimento.md. ALTERA DADO: só roda com o OK do dono.
 *
 * Três passos, cada um rodado à parte e SEMPRE primeiro sem `--aplicar` (o padrão é só simular, nada é gravado):
 *   --copiar    (Fase 2, reversível) a linha sem chave: envia a foto (os MESMOS bytes da `url`) e a miniatura, confere
 *               (tamanho + sha256 lidos de volta) e grava a chave na linha. A `url` CONTINUA no banco.
 *   --limpar    (Fase 3, libera o espaço) a linha com chave e `url` ainda cheia: lê a foto do armazenamento de novo,
 *               confere tamanho e sha256 com a linha E com os bytes da `url`, e que a `url` se refaz idêntica a partir
 *               do armazenamento; só então esvazia a `url` (''). Qualquer diferença: a linha fica como está.
 *   --restaurar (volta atrás) a linha com chave: devolve a foto para a `url` (lida do armazenamento e conferida pelo
 *               sha256 quando a `url` está vazia) e tira as chaves. Os arquivos ficam no armazenamento.
 *
 * Opções: --aplicar (grava; sem ele é a simulação, o mesmo que --dry-run) · --empresa <id>[,<id>] (repetível) ·
 * --limite <n> (no máximo n linhas nesta rodada) · --lote <n> (linhas lidas por vez; padrão 20, cada uma ~300 KB).
 * Retomável e idempotente: quem decide o que falta é o estado da linha (chave, `url`), então rodar de novo continua de
 * onde parou e não refaz o que já foi feito; a linha que mudou no meio (apagada, já migrada) não é tocada. Cada linha
 * sai no log (sem conteúdo de foto); no fim, o resumo por empresa. Falha em uma linha não para as outras.
 *
 *   DATABASE_URL=… BLOB_READ_WRITE_TOKEN=… npx vite-node --config vitest.config.ts scripts/migrar-fotos-atendimento.ts -- --copiar --empresa <id>
 */
import { identificarTipo, TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa, dataUrlDe, sha256Hex } from "@/lib/arquivos/chave";
import { reduzirMiniatura } from "@/lib/arquivos/foto-reduzir";
import { apagarNuncaReferenciado, CACHE_MINIATURA_SEGUNDOS, guardar, type Guardado } from "@/lib/arquivos/servidor";
import { prisma } from "@/lib/prisma";

export type Modo = "copiar" | "limpar" | "restaurar";
export interface OpcoesMigracao {
  modo: Modo;
  /** false (padrão) = simulação: lê e confere, não grava nada (nem no banco nem no armazenamento) */
  aplicar?: boolean;
  empresas?: string[];
  limite?: number;
  lote?: number;
  log?: (linha: string) => void;
}
export type ResultadoLinha = "feita" | "pulada" | "falhou";
export interface ResumoEmpresa { vistas: number; feitas: number; puladas: number; falhas: number; bytes: number }
export interface ResumoMigracao extends ResumoEmpresa { modo: Modo; aplicar: boolean; porEmpresa: Record<string, ResumoEmpresa> }

export const LOTE_PADRAO = 20;
const CACHE = { cacheSegundos: CACHE_MINIATURA_SEGUNDOS };
const ehImagem = (t: string | null): t is string => !!t && (TIPOS_IMAGEM as readonly string[]).includes(t);

type Linha = { id: string; empresaId: string; url: string; chaveArquivo: string | null; chaveMiniatura: string | null; sha256: string | null; tamanho: number | null };
const SELECT = { id: true, empresaId: true, url: true, chaveArquivo: true, chaveMiniatura: true, sha256: true, tamanho: true } as const;

/** O que cada passo ainda tem a fazer: é o estado da linha que decide (retomável e idempotente) */
function ondeFalta(modo: Modo) {
  if (modo === "copiar") return { chaveArquivo: null, url: { startsWith: "data:" } };
  if (modo === "limpar") return { chaveArquivo: { not: null }, NOT: { url: "" } };
  return { chaveArquivo: { not: null } };
}

/** Os bytes de imagem da `url` (data URL), e se a `url` se refaz idêntica a partir deles (a volta atrás exata) */
function bytesDaUrl(url: string): { bytes: Uint8Array; tipo: string; refazIgual: boolean } | null {
  const bytes = decodificarDataUrl(url);
  const tipo = bytes?.length ? identificarTipo(bytes) : null;
  return bytes && ehImagem(tipo) ? { bytes, tipo, refazIgual: dataUrlDe(tipo, bytes) === url } : null;
}

const kb = (n: number) => `${Math.round(n / 1024)} KB`;

async function copiar(l: Linha, aplicar: boolean): Promise<[ResultadoLinha, string, number]> {
  const f = bytesDaUrl(l.url);
  if (!f) return ["pulada", "a url não é uma imagem em data URL; fica no banco", 0];
  if (!aplicar) return ["feita", `copiaria ${kb(f.bytes.length)}`, f.bytes.length];
  const g = await guardar(l.empresaId, "atendimento-foto", f.bytes, f.tipo, CACHE);
  if (!g.ok) return ["falhou", `armazenamento ${g.motivo}`, 0];
  const mini = await reduzirMiniatura(f.bytes);
  const gm = mini ? await guardar(l.empresaId, "atendimento-miniatura", mini, "image/jpeg", CACHE) : null;
  const enviados: Guardado[] = gm?.ok ? [g, gm] : [g];
  try {
    // Só a linha que ainda está como foi lida (sem chave): apagada ou migrada por outra rodada no meio, não toca
    const { count } = await prisma.fotoAtendimento.updateMany({
      where: { id: l.id, empresaId: l.empresaId, chaveArquivo: null },
      data: { chaveArquivo: g.chave, chaveMiniatura: gm?.ok ? gm.chave : null, sha256: g.sha256, tamanho: g.tamanho, arquivoPendente: false },
    });
    if (count === 1) return ["feita", `copiada ${kb(g.tamanho)} ${g.chave}`, g.tamanho];
    for (const e of enviados) await apagarNuncaReferenciado(e.chave);
    return ["pulada", "a linha mudou no meio (apagada ou já copiada)", 0];
  } catch (e) {
    for (const x of enviados) await apagarNuncaReferenciado(x.chave);
    return ["falhou", `banco: ${(e as Error).message}`, 0];
  }
}

async function limpar(l: Linha, aplicar: boolean): Promise<[ResultadoLinha, string, number]> {
  if (!chaveDaEmpresa(l.chaveArquivo, l.empresaId)) return ["pulada", "chave fora do padrão desta empresa; fica no banco", 0];
  if (!l.sha256 || l.tamanho == null) return ["pulada", "sem sha256/tamanho na linha; fica no banco", 0];
  const f = bytesDaUrl(l.url);
  if (!f) return ["pulada", "a url não é uma imagem em data URL; fica no banco", 0];
  if (!f.refazIgual) return ["pulada", "a url não se refaz idêntica a partir do arquivo; fica no banco", 0];
  if (f.bytes.length !== l.tamanho || sha256Hex(f.bytes) !== l.sha256) return ["pulada", "a url difere do arquivo copiado; fica no banco", 0];
  const a = await armazenamento();
  if (!a) return ["falhou", "armazenamento desligado", 0];
  let volta: Uint8Array | null;
  try { volta = await a.ler(l.chaveArquivo!); } catch { return ["falhou", "armazenamento não respondeu", 0]; }
  if (!volta || volta.length !== l.tamanho || sha256Hex(volta) !== l.sha256) return ["falhou", "o arquivo lido de volta não confere (tamanho/sha256); fica no banco", 0];
  const liberados = l.url.length;
  if (!aplicar) return ["feita", `liberaria ${kb(liberados)} (conferido)`, liberados];
  const { count } = await prisma.fotoAtendimento.updateMany({
    where: { id: l.id, empresaId: l.empresaId, chaveArquivo: l.chaveArquivo, sha256: l.sha256, NOT: { url: "" } },
    data: { url: "" },
  });
  return count === 1 ? ["feita", `url esvaziada, ${kb(liberados)}`, liberados] : ["pulada", "a linha mudou no meio", 0];
}

async function restaurar(l: Linha, aplicar: boolean): Promise<[ResultadoLinha, string, number]> {
  let url = l.url;
  if (url) {
    if (!bytesDaUrl(url)) return ["pulada", "a url não é uma imagem em data URL; mantém a chave", 0];
  } else {
    if (!chaveDaEmpresa(l.chaveArquivo, l.empresaId)) return ["falhou", "chave fora do padrão desta empresa", 0];
    const a = await armazenamento();
    if (!a) return ["falhou", "armazenamento desligado", 0];
    let bytes: Uint8Array | null;
    try { bytes = await a.ler(l.chaveArquivo!); } catch { return ["falhou", "armazenamento não respondeu", 0]; }
    const tipo = bytes ? identificarTipo(bytes) : null;
    if (!bytes || !ehImagem(tipo)) return ["falhou", "arquivo ausente ou não é imagem", 0];
    if (l.sha256 && sha256Hex(bytes) !== l.sha256) return ["falhou", "sha256 do arquivo não confere", 0];
    url = dataUrlDe(tipo, bytes);
  }
  if (!aplicar) return ["feita", l.url ? "tiraria a chave (a foto já está no banco)" : `devolveria ${kb(url.length)} ao banco`, url.length];
  const { count } = await prisma.fotoAtendimento.updateMany({
    where: { id: l.id, empresaId: l.empresaId, chaveArquivo: l.chaveArquivo, url: l.url },
    data: { url, chaveArquivo: null, chaveMiniatura: null, sha256: null, arquivoPendente: false },
  });
  return count === 1 ? ["feita", l.url ? "chave retirada" : `devolvida ao banco, ${kb(url.length)}`, url.length] : ["pulada", "a linha mudou no meio", 0];
}

const PASSOS: Record<Modo, (l: Linha, aplicar: boolean) => Promise<[ResultadoLinha, string, number]>> = { copiar, limpar, restaurar };

/** Roda um passo da migração (simulação por padrão). Devolve o resumo; o detalhe de cada linha vai para `log`. */
export async function migrarFotosAtendimento(op: OpcoesMigracao): Promise<ResumoMigracao> {
  const aplicar = !!op.aplicar;
  const log = op.log ?? ((s: string) => console.log(s));
  const lote = Math.max(1, Math.min(200, op.lote ?? LOTE_PADRAO));
  const limite = op.limite && op.limite > 0 ? op.limite : Infinity;
  if (aplicar && !(await armazenamento())) throw new Error("Armazenamento desligado (sem BLOB_READ_WRITE_TOKEN): nada foi feito.");
  const resumo: ResumoMigracao = { modo: op.modo, aplicar, vistas: 0, feitas: 0, puladas: 0, falhas: 0, bytes: 0, porEmpresa: {} };
  const filtroEmpresa = op.empresas?.length ? { empresaId: { in: op.empresas } } : {};
  let depoisDe = "";
  log(`${new Date().toISOString()} início: ${op.modo}${aplicar ? " (APLICANDO)" : " (simulação, nada é gravado)"}${op.empresas?.length ? ` empresas=${op.empresas.join(",")}` : " todas as empresas"}`);
  while (resumo.vistas < limite) {
    const linhas: Linha[] = await prisma.fotoAtendimento.findMany({
      where: { ...ondeFalta(op.modo), ...filtroEmpresa, id: { gt: depoisDe } },
      orderBy: { id: "asc" }, take: Math.min(lote, limite - resumo.vistas), select: SELECT,
    });
    if (!linhas.length) break;
    for (const l of linhas) {
      depoisDe = l.id;
      let r: [ResultadoLinha, string, number];
      try { r = await PASSOS[op.modo](l, aplicar); } catch (e) { r = ["falhou", `erro: ${(e as Error).message}`, 0]; }
      const [res, texto, bytes] = r;
      const e = (resumo.porEmpresa[l.empresaId] ??= { vistas: 0, feitas: 0, puladas: 0, falhas: 0, bytes: 0 });
      for (const alvo of [resumo, e]) {
        alvo.vistas++;
        alvo.bytes += bytes;
        if (res === "feita") alvo.feitas++; else if (res === "pulada") alvo.puladas++; else alvo.falhas++;
      }
      log(`${new Date().toISOString()} ${op.modo} fa=${l.id} empresa=${l.empresaId} ${res}: ${texto}`);
    }
  }
  log(`${new Date().toISOString()} fim: ${JSON.stringify(resumo)}`);
  return resumo;
}

/** Os argumentos da linha de comando. Sem `--aplicar`, é simulação. */
export function lerArgumentos(argv: string[]): OpcoesMigracao {
  const modos = (["copiar", "limpar", "restaurar"] as const).filter((m) => argv.includes(`--${m}`));
  if (modos.length !== 1) throw new Error("Diga um passo: --copiar, --limpar ou --restaurar.");
  if (argv.includes("--aplicar") && argv.includes("--dry-run")) throw new Error("--aplicar e --dry-run juntos: escolha um.");
  const valores = (nome: string) => argv.flatMap((a, i) => (a === nome && argv[i + 1] ? [argv[i + 1]] : []));
  const numero = (nome: string) => {
    const v = valores(nome)[0];
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`${nome} precisa ser um número inteiro maior que zero.`);
    return n;
  };
  const empresas = valores("--empresa").flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  return { modo: modos[0], aplicar: argv.includes("--aplicar"), empresas, limite: numero("--limite"), lote: numero("--lote") };
}

async function principal() {
  const op = lerArgumentos(process.argv.slice(2));
  const resumo = await migrarFotosAtendimento(op);
  await prisma.$disconnect();
  process.exitCode = resumo.falhas ? 1 : 0;
}

// Rodado pela linha de comando (vite-node); importado pelos testes, não roda sozinho
if (!process.env.VITEST && /vite-node/.test(process.argv[1] ?? "")) {
  principal().catch(async (e) => {
    console.error((e as Error).message);
    await prisma.$disconnect().catch(() => {});
    process.exitCode = 1;
  });
}
