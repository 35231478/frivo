/**
 * ANOTAÇÕES INTERNAS — a imagem anexada, NO NAVEGADOR (Anotações 02/12): ler o que foi colado (Ctrl+V), reduzir antes
 * de enviar e enviar para a rota da anotação. Só a ferramenta do dono importa este arquivo.
 *
 * A redução é a mesma das outras fotos do sistema (`reduzirImagem` de lib/imagem-cliente: orientação certa, lado
 * maior limitado, JPEG com fundo branco), descendo pelos degraus até caber no alvo. Sempre sai JPEG — o print de tela
 * colado (PNG) também: fica de 3 a 10 vezes menor e o texto continua legível no 1º degrau.
 */
import { bytesDataUrl, dataUrlParaArquivo, reduzirImagem } from "@/lib/imagem-cliente";
import {
  DEGRAUS_IMAGEM, IMAGEM_ALVO_BYTES, IMAGEM_MAX_BYTES, MSG_IMAGEM_GRANDE, MSG_IMAGENS_LIMITE, nomeDaImagem,
} from "@/lib/anotacoes/regras";

export interface ImagemPronta { dataUrl: string; largura: number; altura: number; nome: string }
export type ImagemPreparada = ({ ok: true } & ImagemPronta) | { ok: false; erro: string };
type Redutor = (f: Blob, lado: number, q: number) => Promise<{ imagem: { dataUrl: string; largura: number; altura: number } }>;

/**
 * As imagens de um colar (Ctrl+V). TEXTO VENCE: se a área de transferência tem texto, o colar é de texto e segue
 * normal — o Excel e o Word levam uma figura junto com o texto copiado, e colar texto não pode virar imagem.
 */
export function imagensDoColar(dados: DataTransfer | null | undefined): File[] {
  if (!dados) return [];
  if ((dados.getData?.("text/plain") ?? "").trim()) return [];
  const daLista = [...(dados.items ?? [])]
    .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f);
  if (daLista.length) return daLista;
  return [...(dados.files ?? [])].filter((f) => f.type.startsWith("image/"));
}

/** Reduz pelos degraus até caber no alvo; nem o menor coube no teto do servidor: recusa aqui mesmo, sem enviar. */
export async function prepararImagem(arquivo: Blob & { name?: string }, reduzir: Redutor = reduzirImagem): Promise<ImagemPreparada> {
  if (!arquivo.type.startsWith("image/")) return { ok: false, erro: "Escolha uma imagem (PNG, JPG ou WEBP)." };
  try {
    let atual: { dataUrl: string; largura: number; altura: number } | null = null;
    for (const [lado, q] of DEGRAUS_IMAGEM) {
      atual = (await reduzir(arquivo, lado, q)).imagem;
      if (bytesDataUrl(atual.dataUrl) <= IMAGEM_ALVO_BYTES) break;
    }
    if (!atual || bytesDataUrl(atual.dataUrl) > IMAGEM_MAX_BYTES) return { ok: false, erro: MSG_IMAGEM_GRANDE };
    return { ok: true, dataUrl: atual.dataUrl, largura: atual.largura, altura: atual.altura, nome: nomeDaImagem(arquivo.name) };
  } catch {
    return { ok: false, erro: "Não foi possível ler esta imagem. Tente outra." };
  }
}

/** Envia UMA imagem já reduzida para a anotação. Devolve o erro do servidor (tipo, tamanho, limite) para a tela. */
export async function enviarImagem(anotacaoId: string, img: ImagemPronta): Promise<{ ok: true } | { ok: false; erro: string }> {
  const fd = new FormData();
  fd.append("arquivo", dataUrlParaArquivo(img.dataUrl, img.nome));
  fd.append("largura", String(img.largura));
  fd.append("altura", String(img.altura));
  try {
    const r = await fetch(`/api/anotacoes/${encodeURIComponent(anotacaoId)}/imagens`, { method: "POST", body: fd });
    if (r.ok) return { ok: true };
    const d = await r.json().catch(() => ({}));
    return { ok: false, erro: d.erro ?? "Não foi possível anexar a imagem. Tente de novo." };
  } catch {
    return { ok: false, erro: "Sem conexão. Tente de novo." };
  }
}

/**
 * Prepara e envia, uma por vez, as imagens escolhidas para uma anotação JÁ salva (pin e lista), respeitando o que
 * ainda cabe. Devolve quantas entraram e a 1ª mensagem de erro (para um aviso só).
 */
export async function anexarNaAnotacao(
  anotacaoId: string, arquivos: File[], cabem: number, reduzir?: Redutor,
): Promise<{ enviadas: number; erro: string | null }> {
  let enviadas = 0;
  let erro: string | null = arquivos.length > Math.max(0, cabem) ? MSG_IMAGENS_LIMITE : null;
  for (const f of arquivos.slice(0, Math.max(0, cabem))) {
    const p = await prepararImagem(f, reduzir);
    const r = p.ok ? await enviarImagem(anotacaoId, p) : p;
    if (r.ok) enviadas++;
    else erro ??= r.erro;
  }
  return { enviadas, erro };
}

/** O endereço de UMA imagem anexada (servida pela rota da anotação, que confere o dono). */
export const urlDaImagem = (anotacaoId: string, imagemId: string) =>
  `/api/anotacoes/${encodeURIComponent(anotacaoId)}/imagens/${encodeURIComponent(imagemId)}`;
