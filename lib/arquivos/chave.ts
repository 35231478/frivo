/**
 * ARQUIVOS FORA DO BANCO — as regras puras da chave do arquivo (o "endereço" dele no armazenamento).
 *
 *  - Sempre começa pelo id da EMPRESA (isolamento: uma empresa nunca recebe endereço de arquivo de outra — ver
 *    `chaveDaEmpresa`), depois o tipo, o ano e o mês, e um nome NÃO adivinhável (128 bits aleatórios).
 *    Ex.: `emp_123/chat/2027/03/9f2c…e1.jpg`.
 *  - Neutra de fornecedor: trocar o Vercel Blob por R2/S3 é copiar as mesmas chaves (docs/armazenamento-fotos.md).
 */
import { createHash, randomBytes } from "node:crypto";

/** Anotações 01/12 (D): "art" — o arquivo da ART (e do item da ART múltipla). PMOC PR C: "pmoc-laudo" — o arquivo do laudo da qualidade do ar; Projetos O-1: "projeto-doc" — o documento da obra */
/** Fotos dos equipamentos: "equipamento-foto" (a foto reduzida para identificação; lib/arquivos/foto-equipamento) */
/** Anotações 02/12: "anotacao" — a imagem anexada à anotação interna do dono */
/** Atendimento WhatsApp: "whatsapp" — a foto, o áudio, o vídeo ou o documento da conversa (recebido ou enviado) */
/** R1 (teste de campo 05/12): "atendimento-foto" e "atendimento-miniatura" — a foto do atendimento (fotos_atendimento) e a miniatura dela */
/** R1: "relatorio-pdf" — o PDF do relatório da atividade (relatorio_pdfs; lib/relatorio-atividade-pdf-server) */
/** Licitações, fase 1: "licitacao-edital" — o PDF do edital no cartão (licitacoes) */
/** R1 "Executado por": "assinatura-tecnico" — o PNG da assinatura do colaborador (tecnicos e tecnico_assinaturas) */
/** Licitações, fase 1: "documento-empresa" — a certidão, o contrato social, o balanço… (documentos_empresa) */
/** Fotos fora do banco (b): "orcamento-anexo" — a foto ou o arquivo anexado à proposta (orcamento_anexos) */
/** Fotos fora do banco (b): "despesa-cupom" — a foto do cupom da despesa de campo (despesas_campo_fotos) */
/** Contas a receber, PR 5: "conta-receber-anexo" — o PDF ou a imagem anexada à receita (conta_receber_anexos) */
/** Contas a pagar, P5: "conta-pagar-anexo" — o PDF ou a imagem anexada à despesa (conta_pagar_anexos) */
/** Nova compra: "pedido-compra-anexo" — a proposta, o boleto ou a foto anexada à compra (pedido_compra_anexos) */
/** Transferência entre contas: "transferencia-anexo" — o comprovante (transferencia_conta_anexos) */
/** Cadastro do fornecedor: "fornecedor-anexo" — contrato, tabela de preços, certidão… (fornecedor_anexos) */
/** Cadastro do local: "unidade-anexo" — planta, autorização de entrada… (unidade_anexos) */
/** Cadastro do produto: "produto-foto" — as fotos do produto (produto_fotos) */
/** Frivo IA › manuais: "manual-equipamento" — o PDF do manual ou o CSV de códigos de erro (manuais_equipamento) */
/** Contrato público: "contrato-publico" — a nota de empenho (contrato_empenhos) ou o termo aditivo (contrato_aditivos) */
export type TipoArquivo = "contrato-publico" | "chat" | "chat-miniatura" | "os-anexo" | "pmoc-laudo" | "projeto-doc" | "art" | "equipamento-foto" | "anotacao" | "whatsapp" | "atendimento-foto" | "atendimento-miniatura" | "relatorio-pdf" | "assinatura-tecnico" | "documento-empresa" | "licitacao-edital" | "orcamento-anexo" | "despesa-cupom" | "conta-receber-anexo" | "conta-pagar-anexo" | "transferencia-anexo" | "fornecedor-anexo" | "unidade-anexo" | "produto-foto" | "pedido-compra-anexo" | "exportacao" | "manual-equipamento";

const EXTENSOES: Record<string, string> = {
  "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif",
  "image/gif": "gif", "application/pdf": "pdf", "text/plain": "txt", "text/csv": "csv",
  "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/zip": "zip",
  // O XML da NF-e anexado na conta a pagar (Frivo IA, Fase 2)
  "application/xml": "xml",
  // Atendimento WhatsApp: áudio e vídeo da conversa, e o PowerPoint
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/aac": "aac", "audio/amr": "amr", "audio/mp4": "m4a",
  "video/mp4": "mp4", "video/3gpp": "3gp", "video/quicktime": "mov", "video/webm": "webm",
  "application/vnd.ms-powerpoint": "ppt", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

/** A extensão pelo tipo (desconhecido → "bin"): só para quem olha o armazenamento; quem decide o tipo são os bytes */
export const extensaoDoTipo = (mime: string) => EXTENSOES[(mime || "").toLowerCase().split(";")[0].trim()] ?? "bin";

/** Id de empresa aceito na chave: o que o banco gera (letras, números, _ e -). Outro formato não vira caminho. */
const ID_SEGURO = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Uma chave nova para o arquivo: `empresa/tipo/aaaa/mm/<32 hex aleatórios>.<ext>`.
 * `aleatorio` só para teste (o normal são 16 bytes do gerador criptográfico).
 */
export function novaChave(empresaId: string, tipo: TipoArquivo, mime: string, agora: Date = new Date(), aleatorio?: string): string {
  if (!ID_SEGURO.test(empresaId)) throw new Error("Empresa inválida para a chave do arquivo.");
  const nome = aleatorio ?? randomBytes(16).toString("hex");
  const aaaa = String(agora.getUTCFullYear());
  const mm = String(agora.getUTCMonth() + 1).padStart(2, "0");
  return `${empresaId}/${tipo}/${aaaa}/${mm}/${nome}.${extensaoDoTipo(mime)}`;
}

/** A chave é desta empresa (e é uma chave nossa, sem truques de caminho)? Senão, nenhum endereço sai. */
export function chaveDaEmpresa(chave: string | null | undefined, empresaId: string): boolean {
  if (!chave || !ID_SEGURO.test(empresaId)) return false;
  if (chave.includes("..") || chave.includes("//") || chave.includes("\\") || /[\s?#%]/.test(chave)) return false;
  return /^[A-Za-z0-9_-]+\/(contrato-publico|chat|chat-miniatura|os-anexo|pmoc-laudo|projeto-doc|art|equipamento-foto|anotacao|whatsapp|atendimento-foto|atendimento-miniatura|relatorio-pdf|assinatura-tecnico|documento-empresa|licitacao-edital|orcamento-anexo|despesa-cupom|conta-receber-anexo|conta-pagar-anexo|transferencia-anexo|fornecedor-anexo|unidade-anexo|produto-foto|pedido-compra-anexo|manual-equipamento)\/\d{4}\/\d{2}\/[0-9a-f]{32}\.[a-z0-9]{1,5}$/.test(chave) && chave.startsWith(`${empresaId}/`);
}

/** sha256 em hexadecimal */
export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Os bytes viram data URL (o formato que o resto do sistema já usa quando o arquivo está no banco) */
export const dataUrlDe = (mime: string, bytes: Uint8Array) => `data:${mime || "application/octet-stream"};base64,${Buffer.from(bytes).toString("base64")}`;
