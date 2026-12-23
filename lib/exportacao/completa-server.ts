/**
 * LGPD: a EXPORTAÇÃO COMPLETA da empresa, no servidor (as regras do que entra e do que fica de fora: ./completa).
 *
 * Os arquivos nascem um a um, enquanto o ZIP é escrito (lib/zip-stream): cada tabela vira uma planilha e, logo depois,
 * saem os arquivos que as linhas dela apontam. A memória fica do tamanho de um lote:
 *  - a planilha lê o começo do arquivo gravado no banco (só o tipo), nunca o arquivo; a célula leva o caminho dele;
 *  - cada arquivo é lido sozinho, na vez dele, do banco ou do armazenamento (só chave desta empresa).
 *
 * Multiempresa: toda leitura leva a condição da tabela até a empresa ($1), inclusive a do arquivo.
 */
import { prisma } from "@/lib/prisma";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa } from "@/lib/arquivos/chave";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { PREFIXO_ARQUIVO } from "@/lib/arquivos/foto-equipamento-ref";
import { baixarNfse } from "@/lib/nfse/plugnotas";
import { BOM, FIM_LINHA, linhaCsv, numero, type ArquivoId } from "@/lib/exportacao/arquivos";
import { arquivosDoPacote, LOTE, type Contagem } from "@/lib/exportacao/servidor";
import { extensaoDaFoto, trechoDeNome } from "@/lib/exportacao/segundo-plano-regras";
import {
  leiaMeCompleta, tabelasDaCompleta, TABELAS_DE_FOTO, type ColunaExportada, type TabelaExportada,
} from "@/lib/exportacao/completa";
import type { ArquivoStream } from "@/lib/zip-stream";

const codificador = new TextEncoder();
const bytesDe = (s: string) => codificador.encode(s);
const aspas = (s: string) => `"${s.replace(/"/g, '""')}"`;
const so = async function* (b: Uint8Array) { yield b; };

/** O cabeçalho da data URL ("data:<tipo>;base64,") cabe nisto */
const CABECALHO = 200;
const DATA_URL = /^data:([^;,]*)[^,]*;base64,/i;
/** O XML e o PDF das notas vêm de fora, um a um: passado este tempo, o resto vai para a lista do que não entrou */
const TEMPO_DAS_NOTAS_MS = 120_000;
const AVISOS_MAX = 200;

/* ───────── a leitura de uma tabela ───────── */

type Valor = string | string[] | null;
type LinhaLida = { chave: string[]; valores: Valor[] };

const semArquivo = (v: string) => `CASE WHEN left(${v}, ${CABECALHO}) LIKE 'data:%;base64,%' THEN split_part(left(${v}, ${CABECALHO}), ',', 1) || ',' ELSE ${v} END`;

/** As colunas como texto. A data URL vai cortada: a planilha só precisa saber que há um arquivo e de que tipo */
function selecao(c: ColunaExportada): string {
  const q = aspas(c.nome);
  switch (c.tipo) {
    case "texto": return semArquivo(`${q}::text`);
    case "xml": return `CASE WHEN coalesce(${q}, '') = '' THEN NULL ELSE 'xml' END`;
    case "lista": return `ARRAY(SELECT ${semArquivo("v::text")} FROM unnest(${q}) WITH ORDINALITY AS u(v, i) ORDER BY i)`;
    case "json": return `regexp_replace(${q}::text, '"(data:[^",]{0,${CABECALHO}};base64,)[^"]*"', '"\\1"', 'g')`;
    case "data": return `replace(${q}::text, ' ', 'T')`;
    default: return `${q}::text`;
  }
}

async function* linhasDaTabela(t: TabelaExportada, empresaId: string): AsyncGenerator<LinhaLida[]> {
  const chave = t.chave.map(aspas).join(", ");
  const colunas = [`ARRAY[${t.chave.map((c) => `${aspas(c)}::text`).join(", ")}] AS "k"`, ...t.colunas.map((c, i) => `${selecao(c)} AS "c${i}"`)].join(", ");
  let depois: string[] | null = null;
  for (;;) {
    const pagina: string = depois ? ` AND (${chave}) > (${depois.map((_, i) => `$${i + 2}`).join(", ")})` : "";
    const linhas: Record<string, unknown>[] = await prisma.$queryRawUnsafe(
      `SELECT ${colunas} FROM ${aspas(t.tabela)} WHERE ${t.condicao}${pagina} ORDER BY ${chave} LIMIT ${LOTE}`, empresaId, ...(depois ?? []),
    );
    if (!linhas.length) return;
    yield linhas.map((l) => ({ chave: l.k as string[], valores: t.colunas.map((_, i) => l[`c${i}`] as Valor) }));
    if (linhas.length < LOTE) return;
    depois = linhas[linhas.length - 1].k as string[];
  }
}

/** O banco pode estar uma migração atrás do código: lê só as tabelas e colunas que existem nele */
async function soOQueExiste(tabelas: TabelaExportada[]): Promise<TabelaExportada[]> {
  const reais = await prisma.$queryRaw<{ t: string; c: string }[]>`
    SELECT table_name::text AS t, column_name::text AS c FROM information_schema.columns WHERE table_schema = current_schema()`;
  const existe = new Set(reais.map((r) => `${r.t}.${r.c}`));
  return tabelas.filter((t) => t.chave.every((c) => existe.has(`${t.tabela}.${c}`)))
    .map((t) => ({ ...t, colunas: t.colunas.filter((c) => existe.has(`${t.tabela}.${c.nome}`)) }));
}

/* ───────── os arquivos que uma linha aponta ───────── */

type Origem = { chaveArquivo: string } | { coluna: ColunaExportada; chave: string[]; indice: number };
interface ArquivoDaLinha { nome: string; origem: Origem; oQue: string }

/** Senha e token dentro de um JSON livre: o nome do campo decide, como na coluna */
const CAMPO_SECRETO = /senha|token|segredo|secret|chavePrivada|apiKey/i;

/** Percorre o JSON: cada data URL vira o que `trocar` devolver (na mesma ordem em toda leitura) */
function percorrer(v: unknown, trocar: (dataUrl: string) => unknown): unknown {
  if (typeof v === "string") return DATA_URL.test(v) ? trocar(v) : v;
  if (Array.isArray(v)) return v.map((x) => percorrer(x, trocar));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, CAMPO_SECRETO.test(k) ? "(não incluído)" : percorrer(x, trocar)]));
  return v;
}

const EXTENSAO: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic",
  "image/svg+xml": "svg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "video/mp4": "mp4", "text/plain": "txt", "text/csv": "csv",
  "application/xml": "xml", "text/xml": "xml", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};
const EXTENSOES_DE_FOTO = new Set(["jpg", "png", "webp", "gif", "heic", "heif"]);
const extensaoDaDataUrl = (v: string) => EXTENSAO[(DATA_URL.exec(v)?.[1] ?? "").toLowerCase()] ?? "bin";

class Exportador {
  readonly avisos: string[] = [];
  readonly faltaram: string[] = [];
  linhas = 0;
  private nomes = new Map<string, string>();

  constructor(private empresaId: string, private comFotos: boolean) {}

  faltou(oQue: string) {
    this.faltaram.push(oQue);
    if (this.avisos.length < AVISOS_MAX) this.avisos.push(oQue);
  }

  /** A pasta de cada colaborador: "Joao-Silva-<fim do id>" (dois com o mesmo nome não se misturam) */
  async carregarColaboradores() {
    const ts = await prisma.tecnico.findMany({ where: { empresaId: this.empresaId }, select: { id: true, nome: true } });
    for (const t of ts) this.nomes.set(t.id, `${trechoDeNome(t.nome, "colaborador")}-${trechoDeNome(t.id.slice(-8), "id")}`);
  }

  /** As células da linha, e os arquivos que ela aponta */
  private celulas(t: TabelaExportada, l: LinhaLida, arquivos: ArquivoDaLinha[]): unknown[] {
    const dono = t.colaborador ? l.valores[t.colunas.findIndex((c) => c.nome === t.colaborador)] : null;
    const pasta = typeof dono === "string" ? `colaboradores/${this.nomes.get(dono) ?? trechoDeNome(dono, "colaborador")}` : `anexos/${t.tabela}`;
    const base = `${pasta}/${typeof dono === "string" ? `${t.tabela}-` : ""}${l.chave.map((c) => trechoDeNome(c, "id")).join("-")}`;
    const arquivo = (coluna: string, extensao: string, origem: Origem, n: number | null = null) => {
      if (!this.comFotos && TABELAS_DE_FOTO.has(t.modelo) && EXTENSOES_DE_FOTO.has(extensao)) return "(foto não incluída)";
      const nome = `${base}-${coluna}${n === null ? "" : `-${n + 1}`}.${extensao}`;
      arquivos.push({ nome, origem, oQue: `${t.tabela} ${l.chave.join(" ")} (${coluna})` });
      return nome;
    };
    const texto = (c: ColunaExportada, v: string, n: number | null): string => {
      if (DATA_URL.test(v)) return arquivo(c.nome, extensaoDaDataUrl(v), { coluna: c, chave: l.chave, indice: n ?? 0 }, n);
      const chaveArquivo = v.startsWith(PREFIXO_ARQUIVO) ? v.slice(PREFIXO_ARQUIVO.length) : v;
      if (!chaveDaEmpresa(chaveArquivo, this.empresaId)) return v;
      // A miniatura é a mesma foto, menor
      if (/miniatura/i.test(c.nome)) return "";
      const ponto = chaveArquivo.lastIndexOf(".");
      return arquivo(c.nome, ponto > 0 ? chaveArquivo.slice(ponto + 1) : extensaoDaFoto(chaveArquivo), { chaveArquivo }, n);
    };
    return t.colunas.map((c, i) => {
      const v = l.valores[i];
      if (v === null || v === undefined) return "";
      if (Array.isArray(v)) return v.length ? JSON.stringify(v.map((x, n) => (x === null ? null : texto(c, x, n)))) : "";
      switch (c.tipo) {
        case "xml": return arquivo(c.nome, "xml", { coluna: c, chave: l.chave, indice: 0 });
        case "json": {
          let n = 0;
          return JSON.stringify(percorrer(JSON.parse(v), (d) => arquivo(c.nome, extensaoDaDataUrl(d), { coluna: c, chave: l.chave, indice: n }, n++)));
        }
        case "numero": return numero(v);
        case "simnao": return v === "true" ? "Sim" : "Não";
        // Dia civil (date) fica só com a data; o instante sai em horário universal
        case "data": return v.includes("T") ? `${v.replace(/\.\d+$/, "")}Z` : v;
        default: return texto(c, v, null);
      }
    });
  }

  /** Os bytes de um arquivo, lido na vez dele. null = indisponível agora */
  private async ler(t: TabelaExportada, o: Origem): Promise<Uint8Array | null> {
    if ("chaveArquivo" in o) {
      const a = await armazenamento();
      return a ? a.ler(o.chaveArquivo) : null;
    }
    const q = aspas(o.coluna.nome);
    const valor = o.coluna.tipo === "lista" ? `${q}[${o.indice + 1}]::text` : `${q}::text`;
    const onde = t.chave.map((c, i) => `${aspas(c)} = $${i + 2}`).join(" AND ");
    const r = await prisma.$queryRawUnsafe<{ v: string | null }[]>(`SELECT ${valor} AS v FROM ${aspas(t.tabela)} WHERE ${t.condicao} AND ${onde}`, this.empresaId, ...o.chave);
    let v = r[0]?.v ?? null;
    if (v === null) return null;
    if (o.coluna.tipo === "xml") return bytesDe(v);
    if (o.coluna.tipo === "json") {
      let n = 0, achado: string | null = null;
      percorrer(JSON.parse(v), (d) => { if (n++ === o.indice) achado = d; return null; });
      v = achado;
    }
    return v === null ? null : decodificarDataUrl(v);
  }

  async *tabela(t: TabelaExportada): AsyncGenerator<ArquivoStream> {
    const lotes = linhasDaTabela(t, this.empresaId);
    const primeiro = await lotes.next();
    if (primeiro.done) return;
    const arquivos: ArquivoDaLinha[] = [];
    const csv = (ls: LinhaLida[]) => {
      this.linhas += ls.length;
      return bytesDe(ls.map((l) => linhaCsv(this.celulas(t, l, arquivos))).join(""));
    };
    yield {
      nome: `dados/${t.tabela}.csv`,
      partes: async function* () {
        yield bytesDe(BOM + linhaCsv(t.colunas.map((c) => c.nome)));
        yield csv(primeiro.value);
        for await (const l of lotes) yield csv(l);
      },
    };
    for (const a of arquivos) {
      const bytes = await this.ler(t, a.origem).catch((e) => { console.error("[exportacao-completa] arquivo", t.tabela, (e as Error)?.name); return null; });
      if (!bytes) { this.faltou(a.oQue); continue; }
      yield { nome: a.nome, partes: () => so(bytes) };
    }
  }

  /** O XML e o PDF das NFS-e emitidas do PlugNotas (o XML das recebidas já está no banco: anexos/) */
  async *notas(): AsyncGenerator<ArquivoStream> {
    const ate = Date.now() + TEMPO_DAS_NOTAS_MS;
    const emitidas = await prisma.notaFiscal.findMany({
      where: { empresaId: this.empresaId, status: { in: ["CONCLUIDO", "CANCELADO"] }, plugnotasId: { not: null } },
      select: { id: true, numero: true, status: true, ambiente: true, plugnotasId: true }, orderBy: { criadoEm: "desc" },
    });
    for (let i = 0; i < emitidas.length; i += 4) {
      const lote = emitidas.slice(i, i + 4).flatMap((n) => (["xml", "pdf"] as const).map((tipo) => ({ n, tipo })));
      const semTempo = Date.now() > ate;
      const lidos = await Promise.all(lote.map(({ n, tipo }) => (semTempo ? null
        : baixarNfse(n.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO", tipo, n.plugnotasId!).then((a) => a.bytes, () => null))));
      for (const [j, { n, tipo }] of lote.entries()) {
        const bytes = lidos[j];
        if (!bytes) { this.faltou(`NFS-e ${n.numero ?? n.id} (${tipo.toUpperCase()})`); continue; }
        yield { nome: `notas/emitidas/nfse-${trechoDeNome(n.numero, "sem-numero")}${n.status === "CANCELADO" ? "-cancelada" : ""}-${n.id}.${tipo}`, partes: () => so(bytes) };
      }
    }
  }
}

export interface PacoteCompleto {
  arquivos: AsyncGenerator<ArquivoStream>;
  /** Só valem depois de o ZIP terminar */
  resumo: () => { linhas: number; avisos: string[] };
}

export function pacoteCompleto(o: { empresaId: string; comFotos: boolean; geradoEm: Date; geradoPor: string; empresa: string; cnpj: string | null }): PacoteCompleto {
  const x = new Exportador(o.empresaId, o.comFotos);
  async function* arquivos(): AsyncGenerator<ArquivoStream> {
    yield { nome: "LEIA-ME.txt", partes: () => so(bytesDe(BOM + leiaMeCompleta(o))) };
    // As planilhas com os nomes por extenso são as da exportação comum (menos o LEIA-ME dela)
    const contagens = new Map<ArquivoId, Contagem>();
    for (const a of arquivosDoPacote(o.empresaId, "tudo", o, contagens).slice(1)) yield { ...a, nome: `planilhas/${a.nome}` };
    await x.carregarColaboradores();
    for (const t of await soOQueExiste(tabelasDaCompleta())) yield* x.tabela(t);
    yield* x.notas();
    if (x.faltaram.length) {
      yield { nome: "nao-incluidos.txt", partes: () => so(bytesDe([`${BOM}Indisponíveis na hora da exportação:`, ...x.faltaram.map((f) => `- ${f}`), ""].join(FIM_LINHA))) };
    }
  }
  return { arquivos: arquivos(), resumo: () => ({ linhas: x.linhas, avisos: x.avisos }) };
}
