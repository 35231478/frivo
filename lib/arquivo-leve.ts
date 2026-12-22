/**
 * O arquivo antes de sair do navegador. O corpo de um envio na hospedagem para em ~4,5 MB e a foto de celular passa disso
 * com facilidade: ela vai reduzida; o PDF, que não dá para reduzir aqui, é recusado na hora com o limite na mensagem.
 */
import { reduzirImagem } from "@/lib/imagem-cliente";

/** Foto até isto vai como está */
const FOTO_LEVE = 1024 * 1024;

/** A foto grande vira JPEG menor; o resto (PDF, foto já leve, imagem que o navegador não abre) volta como veio. */
export async function arquivoLeve(arquivo: File, ladoMax = 2000, reduzir: typeof reduzirImagem = reduzirImagem): Promise<File> {
  if (!/^image\//.test(arquivo.type) || arquivo.size <= FOTO_LEVE) return arquivo;
  try {
    const { imagem } = await reduzir(arquivo, ladoMax, 0.82);
    // atob e não fetch(data:): a política de segurança da página não deixa o fetch abrir endereço data:
    const bytes = Uint8Array.from(atob(imagem.dataUrl.slice(imagem.dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    return bytes.length < arquivo.size ? new File([bytes], `${arquivo.name.replace(/\.\w+$/, "")}.jpg`, { type: "image/jpeg" }) : arquivo;
  } catch { return arquivo; }
}
