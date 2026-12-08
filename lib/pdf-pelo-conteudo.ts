/**
 * DOC-83 — PDF GUARDADO PELO CONTEÚDO (documento e relatório mensal do PMOC). O PDF sai de um modelo que já é só
 * conteúdo (o "gerado em" é o dia, não a hora): a mesma versão do modelo dá o mesmo PDF. Aqui:
 *  - `versaoDoConteudo`: o sha256 do gerador, do modelo e dos anexos (a ART). Mudou qualquer coisa do documento (um
 *    equipamento, uma execução, o dia), muda a versão;
 *  - `pdfPeloConteudo`: gera uma vez e guarda na memória do servidor as últimas versões (até `MAX_ITENS` e `MAX_BYTES`);
 *    dois pedidos ao mesmo tempo esperam a mesma geração. Falhou, nada fica guardado;
 *  - a versão vira o ETag da resposta (lib/pmoc-documento-server › respostaPdf): o navegador que já tem o arquivo
 *    recebe 304, sem baixar de novo.
 * Nada é gravado no banco nem no armazenamento; o servidor que reinicia gera de novo na primeira abertura.
 */
import { createHash } from "node:crypto";

const MAX_ITENS = 40;
const MAX_BYTES = 80 * 1024 * 1024;

type Guardado = { bytes: Uint8Array };
const guardados = new Map<string, Promise<Guardado>>();
const tamanhos = new Map<string, number>();

/** A versão do conteúdo: o gerador (muda quando o layout muda), o modelo e os anexos */
export function versaoDoConteudo(gerador: string, modelo: unknown, anexos: (Uint8Array | null | undefined)[] = []): string {
  const h = createHash("sha256").update(gerador).update("\0").update(JSON.stringify(modelo));
  for (const a of anexos) h.update("\0").update(a ?? new Uint8Array());
  return h.digest("hex");
}

function liberarEspaco() {
  let total = [...tamanhos.values()].reduce((s, n) => s + n, 0);
  // Map guarda a ordem de inserção: o primeiro é o usado há mais tempo (o uso move a versão para o fim)
  for (const chave of guardados.keys()) {
    if (guardados.size <= MAX_ITENS && total <= MAX_BYTES) break;
    total -= tamanhos.get(chave) ?? 0;
    guardados.delete(chave);
    tamanhos.delete(chave);
  }
}

/** O PDF da versão: o guardado, ou gera agora e guarda */
export async function pdfPeloConteudo<T extends Guardado>(versao: string, gerar: () => Promise<T>): Promise<T> {
  const ja = guardados.get(versao) as Promise<T> | undefined;
  if (ja) {
    guardados.delete(versao);
    guardados.set(versao, ja); // o mais usado vai para o fim (sai por último)
    return ja;
  }
  const gerando = gerar();
  guardados.set(versao, gerando);
  try {
    const pdf = await gerando;
    tamanhos.set(versao, pdf.bytes.length);
    liberarEspaco();
    return pdf;
  } catch (e) {
    guardados.delete(versao);
    tamanhos.delete(versao);
    throw e;
  }
}

/** Só para os testes: esvazia o guardado */
export function esquecerPdfsGuardados(): void {
  guardados.clear();
  tamanhos.clear();
}
