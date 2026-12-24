/**
 * IMPORTAÇÕES › um arquivo com vários lançamentos (auditoria de 23/12, linha 257): o PDF com várias notas ou a fatura do
 * cartão, como no Conta Azul. A mesma leitura do "Ler documento" (documento-despesa-ia.ts), numa lista: cada item passa
 * pela mesma conferência de dígitos, datas e valores. O que não passa fica vazio, nunca inventado.
 */
import { chamarClaudeArquivo, conferirLeitura, texto, type ArquivoOcr, type ClienteOcr, type UsoOcr } from "@/lib/ocr-ia";
import { ErroDocumento, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { PROMPT_DOCUMENTO, SCHEMA_DOCUMENTO, TAMANHO_MAX_FOTO, TAMANHO_MAX_PDF, sanearLeituraIa, tipoImagem } from "@/lib/financeiro/documento-despesa-ia";
import { cnpjValido, cpfValido } from "@/lib/documento";
import { MAX_LANCAMENTOS_POR_ARQUIVO } from "@/lib/importacoes/tipos-lancamento";
import { paginaDoLancamento, semSegundaVia, textosDoPdf } from "@/lib/importacoes/pagina-lancamento";

const { legivel, problema_imagem, ...CAMPOS } = SCHEMA_DOCUMENTO.properties;

export const SCHEMA_VARIOS = {
  type: "object",
  additionalProperties: false,
  required: ["legivel", "problema_imagem", "documentos"],
  properties: {
    legivel, problema_imagem,
    documentos: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: [...SCHEMA_DOCUMENTO.required.filter((c) => c !== "legivel" && c !== "problema_imagem"), "destinatario_nome", "descricao", "pagina"],
        properties: { ...CAMPOS, destinatario_nome: texto, descricao: texto, pagina: { anyOf: [{ type: "integer" }, { type: "null" }] } },
      },
    },
  },
} as const;

export const PROMPT_VARIOS = `${PROMPT_DOCUMENTO}

O arquivo pode ter UM ou VÁRIOS lançamentos. Devolva em "documentos" um item por lançamento, na ordem em que aparecem:
- Um documento só (mesmo com várias páginas ou parcelas): um item. As parcelas ficam em "parcelas", nunca em itens separados.
- Várias notas, boletos ou recibos no mesmo arquivo: um item para cada um.
- Nota e boleto da MESMA cobrança: um item só, com o número da nota e a linha digitável do boleto.
- Fatura de cartão: um item por compra ou tarifa, com o nome do estabelecimento em "fornecedor_nome", a data da compra em "data_emissao", o valor da compra em "valor_total" e o vencimento da FATURA em "vencimento". Não inclua o total da fatura, o pagamento da fatura anterior nem estornos.
- Página repetida, 2ª via e comprovante de entrega não são outro lançamento.
- No máximo ${MAX_LANCAMENTOS_POR_ARQUIVO} itens.
Campos a mais em cada item:
  - destinatario_nome: o nome ou a razão social do destinatário/tomador/pagador.
  - descricao: o serviço, o produto principal ou a compra, em até 100 letras, como está escrito. null se não houver.
  - pagina: a página do arquivo em que o lançamento começa, contando do 1 (na foto, 1). Não use o número impresso no rodapé.`;

const curto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) || null : null);

/** A resposta da IA → as leituras conferidas. O item que não serve para uma conta fica de fora; sem nenhum, erro claro.
 * `pdf`: o texto das páginas, para conferir de onde cada um saiu */
export function sanearVarios(bruto: unknown, hoje: Date = new Date(), pdf: { textos: readonly string[]; total: number } = { textos: [], total: 0 }): LeituraDocumento[] {
  const r = bruto as { legivel?: unknown; problema_imagem?: unknown; documentos?: unknown } | null;
  if (!r || typeof r.legivel !== "boolean" || !Array.isArray(r.documentos)) throw new ErroDocumento("Não foi possível ler o documento agora. Tente de novo.", 502);
  if (!r.legivel) throw new ErroDocumento(`Não foi possível ler este documento${curto(r.problema_imagem, 120) ? ` (${curto(r.problema_imagem, 120)})` : ""}. Tente outra foto ou preencha à mão.`, 422);
  const lidos: LeituraDocumento[] = [];
  let erro: ErroDocumento | null = null;
  for (const item of r.documentos.slice(0, MAX_LANCAMENTOS_POR_ARQUIVO)) {
    try {
      const l = sanearLeituraIa({ ...(item as object), legivel: true, problema_imagem: null }, hoje);
      const x = item as { fornecedor_documento?: unknown; destinatario_nome?: unknown; descricao?: unknown; pagina?: unknown };
      const doc = l.destinatarioDocumento, emitente = typeof x.fornecedor_documento === "string" ? x.fornecedor_documento.replace(/\D/g, "") : "";
      lidos.push({
        ...l, destinatarioNome: curto(x.destinatario_nome, 150), descricao: curto(x.descricao, 100),
        destinatarioDocumento: doc && (cnpjValido(doc) || cpfValido(doc)) ? doc : null,
        pagina: paginaDoLancamento(l, x.pagina, pdf.textos, pdf.total),
        ...(!l.fornecedorDocumento && emitente.length === 14 && { emitenteLido: emitente }),
      });
    } catch (e) {
      if (!(e instanceof ErroDocumento)) throw e;
      erro ??= e;
    }
  }
  if (!lidos.length) throw erro ?? new ErroDocumento("O documento não tem os dados de uma conta (fornecedor, valor ou vencimento). Envie outra foto ou preencha à mão.", 422);
  return semSegundaVia(lidos);
}

export interface LeiturasComIa { leituras: LeituraDocumento[]; uso: UsoOcr; modelo: string }

/** Lê a foto ou o PDF e devolve um ou mais lançamentos. O cliente da API é injetável nos testes */
export async function lerDocumentosComIa(entrada: { bytes: Uint8Array; tipo: "imagem" | "pdf" }, opts: { cliente?: ClienteOcr; hoje?: Date } = {}): Promise<LeiturasComIa> {
  const { bytes, tipo } = entrada;
  if (tipo === "imagem" && bytes.length > TAMANHO_MAX_FOTO) throw new ErroDocumento("Foto maior que 5 MB. Envie um arquivo menor.", 413);
  if (tipo === "pdf" && bytes.length > TAMANHO_MAX_PDF) throw new ErroDocumento("PDF maior que 10 MB.", 413);
  const base64 = Buffer.from(bytes).toString("base64");
  const arquivo: ArquivoOcr = tipo === "pdf" ? { tipo: "pdf", base64 } : { tipo: "imagem", mediaType: tipoImagem(bytes), base64 };
  // Uma fatura inteira responde bem mais que uma nota: mais texto e mais tempo (a rota tem 120 s, até 2 tentativas)
  const [r, pdf] = await Promise.all([
    chamarClaudeArquivo(PROMPT_VARIOS, SCHEMA_VARIOS, arquivo, { cliente: opts.cliente, timeoutMs: 55_000, maxTokens: 16_000 }),
    tipo === "pdf" ? textosDoPdf(bytes) : { textos: [], total: 1 },
  ]);
  return { leituras: conferirLeitura(r, () => sanearVarios(r.dados, opts.hoje, pdf)), uso: r.uso, modelo: r.modelo };
}
