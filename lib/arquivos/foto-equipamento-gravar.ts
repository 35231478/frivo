/**
 * FOTO DO EQUIPAMENTO — a GRAVAÇÃO (servidor). Toda foto nova de equipamento passa por aqui, venha de onde vier
 * (cadastro do escritório, cadastro por foto, cadastro em campo do técnico, importação "Fotos dos equipamentos"):
 *
 *  1. o tipo é decidido pelos BYTES (só imagem);
 *  2. reduzida no servidor para IDENTIFICAÇÃO: lado maior até 800 px, JPEG em degraus de qualidade até ~60 KB, com a
 *     orientação do celular aplicada e os metadados (GPS, aparelho) retirados. JPEG e não WebP: os PDFs (pdf-lib)
 *     só leem JPEG/PNG, e o JPEG abre em qualquer aparelho. O que o servidor não consegue reduzir (ex.: HEIC) entra
 *     como veio — ninguém perde a foto;
 *  3. guardada pelo lib/arquivos (fora do banco, Vercel Blob privado) → a lista recebe `arquivo:<chave>`. Sem o
 *     armazenamento (sem token) ou se ele falhar → a lista recebe a data URL, no banco, como sempre foi.
 *
 * Editar o equipamento: a lista que volta da tela mistura fotos que já estavam (nos dois formatos) e fotos novas
 * (data URL). As que já estavam ficam EXATAMENTE como estavam (nada é convertido por baixo); só as novas passam por
 * aqui. Referência "arquivo:" que não é deste equipamento é recusada (nunca se pega a foto de outro cadastro).
 */
import { identificarTipo, TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl, validarFoto } from "@/lib/anexos-server";
import { dataUrlDe } from "@/lib/arquivos/chave";
import { formatoDaFoto, fotoDaChave } from "@/lib/arquivos/foto-equipamento-ref";
import { reduzirFoto } from "@/lib/arquivos/foto-reduzir";
import { apagarNuncaReferenciado, guardar, type Guardado } from "@/lib/arquivos/servidor";

/** Fotos "arquivo:" nunca mudam (chave nova a cada uma): cache longo no armazenamento */
const CACHE_FOTO_SEGUNDOS = 365 * 24 * 3600;

const ehImagem = (t: string | null): t is string => !!t && (TIPOS_IMAGEM as readonly string[]).includes(t);

export type FotoGuardada = { valor: string; guardado: Guardado | null; reduzida: boolean };

/**
 * Uma foto nova (bytes já conferidos como imagem por quem chama, ou conferidos aqui): reduz e guarda.
 * Devolve o valor para a lista (`arquivo:<chave>` ou a data URL) e o que foi enviado ao armazenamento (para quem cria
 * a linha apagar se a gravação no banco falhar — `criarComArquivo`).
 */
export async function guardarFotoEquipamento(empresaId: string, bytes: Uint8Array): Promise<FotoGuardada | null> {
  const tipo = identificarTipo(bytes);
  if (!ehImagem(tipo)) return null;
  const reduzida = await reduzirFoto(bytes);
  const final = reduzida ?? bytes;
  const mime = reduzida ? "image/jpeg" : tipo;
  const g = await guardar(empresaId, "equipamento-foto", final, mime, { cacheSegundos: CACHE_FOTO_SEGUNDOS });
  return g.ok
    ? { valor: fotoDaChave(g.chave), guardado: g, reduzida: !!reduzida }
    : { valor: dataUrlDe(mime, final), guardado: null, reduzida: !!reduzida };
}

export type FotosPreparadas = { ok: true; fotos: string[]; guardados: Guardado[] } | { ok: false; erro: string };

/**
 * A lista de fotos que a tela (ou o app) mandou, pronta para gravar.
 *  - `atuais`: as fotos que o equipamento tem hoje (vazio ao criar);
 *  - foto que já estava (data URL ou arquivo) → fica igual;
 *  - foto nova (data URL) → validada pelos bytes, reduzida e guardada;
 *  - "arquivo:" que não estava neste equipamento, ou qualquer outra coisa → erro (nada é gravado).
 */
export async function prepararFotosEquipamento(empresaId: string, enviadas: readonly string[] | undefined, atuais: readonly string[] = []): Promise<FotosPreparadas> {
  const jaTinha = new Set(atuais);
  const fotos: string[] = [];
  const guardados: Guardado[] = [];
  const lista = enviadas ?? [];
  // Deu erro numa foto: o que já foi enviado das anteriores (nunca referenciado) sai do armazenamento
  const falha = async (erro: string): Promise<FotosPreparadas> => {
    for (const g of guardados) await apagarNuncaReferenciado(g.chave);
    return { ok: false, erro };
  };
  for (let i = 0; i < lista.length; i++) {
    const v = lista[i];
    if (jaTinha.has(v)) { fotos.push(v); continue; }
    if (formatoDaFoto(v) === "arquivo") return falha(`Foto ${i + 1}: esta foto não é deste equipamento. Recarregue a tela e tente de novo.`);
    const r = validarFoto(v);
    if (!r.ok) return falha(`Foto ${i + 1}: ${r.erro}`);
    const g = await guardarFotoEquipamento(empresaId, decodificarDataUrl(r.arquivo.conteudo)!);
    if (!g) return falha(`Foto ${i + 1}: envie apenas imagens (JPG, PNG, WEBP ou HEIC).`);
    fotos.push(g.valor);
    if (g.guardado) guardados.push(g.guardado);
  }
  return { ok: true, fotos, guardados };
}
