/**
 * FOTO DO ATENDIMENTO (fotos_atendimento) — gravar e ler, nos DOIS lugares (teste de campo 05/12, PR R1). Servidor.
 *
 * GRAVAR (`guardarFotoAtendimento`): a foto nova (bytes já validados como imagem por quem chama) vai ao armazenamento
 * de arquivos com uma miniatura:
 *  - a FOTO vai como chegou (o app e a tela já reduzem no aparelho: 1280 px, ~150–400 KB). Não é reduzida para o
 *    tamanho de impressão porque quem lê a foto cheia precisa dela inteira: o zoom do escritório (galeria, execução,
 *    histórico do equipamento), a descrição por IA, a cópia para a proposta e o anexo da ocorrência do PMOC. O PDF e
 *    a página do link reduzem na hora com `reduzirFoto` (800 px). Gravar os mesmos bytes também deixa a migração das
 *    antigas conferível byte a byte (scripts/migrar-fotos-atendimento.ts);
 *  - a MINIATURA (`reduzirMiniatura`, ~320 px, ~20 KB) vai junto, para a grade da página do relatório. Se o servidor não
 *    abre a imagem (ex.: HEIC) ou a miniatura falha, fica sem: quem pede a miniatura recebe uma gerada na hora.
 *  Armazenamento DESLIGADO ou com FALHA: a foto vai para o banco (`url`), como sempre, e a linha fica marcada
 *  `arquivoPendente`. A pessoa nunca perde a foto.
 *
 *   const g = await guardarFotoAtendimento(empresaId, bytes);
 *   await criarComArquivo(g.guardados, () => prisma.fotoAtendimento.create({ data: { ...outros, ...g.campos } }));
 *
 * LER: toda leitura da foto passa por aqui (`lerFotoAtendimento`, `conteudoFotoAtendimento`, `resolverFotosAtendimento`,
 * `respostaFotoAtendimento`). Com chave, do armazenamento, e SÓ se a chave for da empresa de quem pede (chave de outra
 * empresa nunca é lida); sem chave, a `url` do banco, como hoje. O tipo sai dos BYTES e só imagem é servida.
 */
import { identificarTipo, TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa, dataUrlDe } from "@/lib/arquivos/chave";
import { reduzirMiniatura } from "@/lib/arquivos/foto-reduzir";
import { CACHE_MINIATURA_SEGUNDOS, enderecoAssinado, guardar, LIMITE_REPASSAR_BYTES, MSG_INDISPONIVEL, type Guardado } from "@/lib/arquivos/servidor";

/** A foto e a miniatura nunca mudam (chave nova a cada uma): cache longo no armazenamento */
const CACHE_ARMAZENAMENTO = { cacheSegundos: CACHE_MINIATURA_SEGUNDOS };

const ehImagem = (t: string | null): t is string => !!t && (TIPOS_IMAGEM as readonly string[]).includes(t);

/** Os campos da linha de fotos_atendimento que dizem onde a foto mora */
export type CamposFotoAtendimento = {
  url: string; chaveArquivo: string | null; chaveMiniatura: string | null; sha256: string | null; tamanho: number; arquivoPendente: boolean;
};

export type FotoAtendimentoGuardada = {
  campos: CamposFotoAtendimento;
  /** O que foi enviado ao armazenamento: para `criarComArquivo` apagar se a linha não for criada */
  guardados: Guardado[];
};

/**
 * Guarda uma foto NOVA do atendimento (e a miniatura) e devolve os campos para a linha. null = os bytes não são de
 * imagem (quem chama já validou; é só a última trava).
 */
export async function guardarFotoAtendimento(empresaId: string, bytes: Uint8Array): Promise<FotoAtendimentoGuardada | null> {
  const tipo = identificarTipo(bytes);
  if (!ehImagem(tipo)) return null;
  const g = await guardar(empresaId, "atendimento-foto", bytes, tipo, CACHE_ARMAZENAMENTO);
  if (!g.ok) {
    return {
      campos: { url: dataUrlDe(tipo, bytes), chaveArquivo: null, chaveMiniatura: null, sha256: null, tamanho: bytes.length, arquivoPendente: true },
      guardados: [],
    };
  }
  const mini = await reduzirMiniatura(bytes);
  const gm = mini ? await guardar(empresaId, "atendimento-miniatura", mini, "image/jpeg", CACHE_ARMAZENAMENTO) : null;
  return {
    campos: { url: "", chaveArquivo: g.chave, chaveMiniatura: gm?.ok ? gm.chave : null, sha256: g.sha256, tamanho: g.tamanho, arquivoPendente: false },
    guardados: gm?.ok ? [g, gm] : [g],
  };
}

/* ───────────────────────── Leitura ───────────────────────── */

/** O que a leitura precisa da linha (os selects pedem estes campos) */
export type LinhaFotoAtendimento = { url: string; chaveArquivo?: string | null; chaveMiniatura?: string | null; tamanho?: number | null };

/** Para os selects do Prisma: tudo o que a leitura usa */
export const SELECT_LEITURA_FOTO_ATENDIMENTO = { url: true, chaveArquivo: true, chaveMiniatura: true, tamanho: true } as const;

export type LeituraFotoAtendimento =
  | { ok: true; bytes: Uint8Array; tipo: string }
  /** sem-foto: vazia, não é imagem, ou chave de outra empresa (→ 404); indisponivel: o armazenamento está desligado ou
   *  falhou agora (→ 503; a foto continua lá) */
  | { ok: false; motivo: "sem-foto" | "indisponivel" };

const SEM_FOTO = { ok: false, motivo: "sem-foto" } as const;
const INDISPONIVEL = { ok: false, motivo: "indisponivel" } as const;

/** Lê uma chave do armazenamento, só desta empresa e só se for imagem */
async function lerChave(empresaId: string, chave: string): Promise<LeituraFotoAtendimento> {
  if (!chaveDaEmpresa(chave, empresaId)) return SEM_FOTO;
  const a = await armazenamento();
  if (!a) return INDISPONIVEL;
  let bytes: Uint8Array | null;
  try { bytes = await a.ler(chave); } catch { return INDISPONIVEL; }
  const tipo = bytes ? identificarTipo(bytes) : null;
  return bytes && ehImagem(tipo) ? { ok: true, bytes, tipo } : SEM_FOTO;
}

/**
 * A foto (ou a miniatura) de uma linha de fotos_atendimento, nos dois lugares. `empresaId`: a empresa de quem pede (da
 * sessão, ou do relatório no link público), nunca a da própria linha.
 * Miniatura: a do armazenamento quando existe; senão é gerada agora a partir da foto (linha antiga, no banco, ou
 * imagem que não deu para reduzir ao gravar — aí vai a própria foto).
 */
export async function lerFotoAtendimento(empresaId: string, l: LinhaFotoAtendimento, op: { miniatura?: boolean } = {}): Promise<LeituraFotoAtendimento> {
  if (op.miniatura && l.chaveMiniatura) {
    const m = await lerChave(empresaId, l.chaveMiniatura);
    if (m.ok || m.motivo === "indisponivel") return m;
  }
  let foto: LeituraFotoAtendimento;
  if (l.chaveArquivo) foto = await lerChave(empresaId, l.chaveArquivo);
  else {
    const bytes = l.url ? decodificarDataUrl(l.url) : null;
    const tipo = bytes ? identificarTipo(bytes) : null;
    foto = bytes && ehImagem(tipo) ? { ok: true, bytes, tipo } : SEM_FOTO;
  }
  if (!op.miniatura || !foto.ok) return foto;
  const mini = await reduzirMiniatura(foto.bytes);
  return mini ? { ok: true, bytes: mini, tipo: "image/jpeg" } : foto;
}

/**
 * A foto como data URL (o formato que o resto do sistema usa: relatório, PDF, proposta, IA, ocorrência do PMOC).
 * Sem chave, é a `url` de sempre (nada é lido nem convertido). Com chave, lê do armazenamento. null: sem foto ou
 * indisponível agora.
 */
export async function conteudoFotoAtendimento(empresaId: string, l: LinhaFotoAtendimento): Promise<string | null> {
  if (!l.chaveArquivo) return l.url || null;
  const r = await lerFotoAtendimento(empresaId, l);
  return r.ok ? dataUrlDe(r.tipo, r.bytes) : null;
}

/**
 * Preenche a `url` das linhas que moram no armazenamento (para quem consome data URL). As que estão no banco não são
 * tocadas; as indisponíveis agora ficam de fora (nunca quebra quem chamou).
 */
export async function resolverFotosAtendimento<T extends LinhaFotoAtendimento>(empresaId: string, linhas: T[]): Promise<T[]> {
  if (!linhas.some((l) => l.chaveArquivo)) return linhas;
  const prontas = await Promise.all(linhas.map(async (l) => {
    if (!l.chaveArquivo) return l;
    const url = await conteudoFotoAtendimento(empresaId, l);
    return url ? { ...l, url } : null;
  }));
  return prontas.filter((l): l is Awaited<T> => !!l) as T[];
}

const CACHE_FOTO_ARQUIVO = "private, max-age=2592000, immutable";
const CACHE_FOTO_BANCO = "private, max-age=86400";

/**
 * A resposta da rota que JÁ conferiu a permissão: a imagem com o tipo decidido pelos bytes, `nosniff` e CSP sandbox.
 * Foto no armazenamento maior que o limite de resposta: vai ao endereço assinado de poucos minutos. Sem foto (ou chave
 * de outra empresa) → 404; armazenamento fora do ar → 503 (tente de novo).
 */
export async function respostaFotoAtendimento(empresaId: string, l: LinhaFotoAtendimento, op: { miniatura?: boolean } = {}): Promise<Response> {
  if (!op.miniatura && l.chaveArquivo && chaveDaEmpresa(l.chaveArquivo, empresaId) && (l.tamanho ?? 0) > LIMITE_REPASSAR_BYTES) {
    const url = await enderecoAssinado(empresaId, l.chaveArquivo);
    return url
      ? new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } })
      : Response.json({ erro: MSG_INDISPONIVEL }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const r = await lerFotoAtendimento(empresaId, l, op);
  if (!r.ok) {
    return r.motivo === "indisponivel"
      ? Response.json({ erro: MSG_INDISPONIVEL }, { status: 503, headers: { "Cache-Control": "no-store" } })
      : Response.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  }
  return new Response(Buffer.from(r.bytes), {
    headers: {
      "Content-Type": r.tipo,
      "Content-Length": String(r.bytes.length),
      "Content-Disposition": "inline",
      "Cache-Control": l.chaveArquivo ? CACHE_FOTO_ARQUIVO : CACHE_FOTO_BANCO,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
