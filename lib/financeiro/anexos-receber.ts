/**
 * ANEXOS DA RECEITA (Contas a receber, PR 5; docs/contas-receber/proposta.md, 1.2 "Observações e Anexo"): as regras
 * puras, que a tela e o servidor usam. PDF e imagem, mais de um por conta, com os limites que o Frivo já usa nos
 * anexos (lib/anexos.ts): 5 MB por arquivo e o tipo decidido pelos BYTES no servidor. A tela confere antes pelo tipo
 * que o navegador declara e pela extensão, só para dizer no campo o que não vai entrar.
 */
import { LIMITE_ENVIO_ANEXO, MSG_VIDEO, msgArquivoGrande, TAMANHO_MAX_ANEXO, TIPOS_IMAGEM } from "@/lib/anexos";

/** PDF e as imagens que os anexos do Frivo aceitam (JPG, PNG, WEBP, HEIC, GIF) */
export const TIPOS_ANEXO_RECEBER: readonly string[] = ["application/pdf", ...TIPOS_IMAGEM];
/** O `accept` do seletor de arquivos */
export const ACCEPT_ANEXO_RECEBER = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.gif,application/pdf,image/png,image/jpeg,image/webp,image/heic,image/gif";
export const TAMANHO_MAX_ANEXO_RECEBER = TAMANHO_MAX_ANEXO;
export const MSG_TIPO_ANEXO_RECEBER = "Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP).";
export const MSG_TAMANHO_ANEXO_RECEBER = `Arquivo muito grande. Tamanho máximo: ${Math.round(TAMANHO_MAX_ANEXO_RECEBER / 1024 / 1024)} MB.`;

const EXTENSOES = ["pdf", "png", "jpg", "jpeg", "webp", "heic", "gif"];

/** O motivo de a tela não aceitar o arquivo (null = pode ir; o servidor confere de novo pelos bytes) */
export function motivoAnexoRecusado(a: { name: string; type?: string | null; size: number }): string | null {
  if (a.size === 0) return "Arquivo vazio. Envie outro.";
  const ext = a.name.includes(".") ? a.name.slice(a.name.lastIndexOf(".") + 1).toLowerCase() : "";
  const tipo = (a.type ?? "").toLowerCase();
  const tipoOk = tipo === "application/pdf" || (tipo.startsWith("image/") && TIPOS_ANEXO_RECEBER.includes(tipo === "image/jpg" ? "image/jpeg" : tipo));
  // O tipo declarado manda; sem ele (alguns celulares), vale a extensão
  if (tipo ? !tipoOk : !EXTENSOES.includes(ext)) return tipo.startsWith("video/") ? `${MSG_VIDEO} Envie PDF ou imagem (JPG, PNG, WEBP).` : MSG_TIPO_ANEXO_RECEBER;
  // A foto grande é reduzida na hora de enviar (lib/anexos-enviar); o PDF precisa caber no envio
  if (a.size > LIMITE_ENVIO_ANEXO && (tipo === "application/pdf" || ext === "pdf")) return msgArquivoGrande(a.size);
  return null;
}

/** "“nota.pdf”: Arquivo muito grande…" — o nome na frente, para a pessoa saber qual */
export const erroDoArquivo = (nome: string, motivo: string) => `“${nome}”: ${motivo}`;

/**
 * O aviso quando a conta foi criada e algum arquivo não foi anexado depois: a conta fica, e o aviso diz quais
 * arquivos não foram e onde anexar de novo.
 */
export function avisoAnexosNaoEnviados(avisoConta: string, falhas: readonly { nome: string; erro: string }[]): string {
  if (!falhas.length) return avisoConta;
  if (falhas.length === 1) return `${avisoConta} O arquivo “${falhas[0].nome}” não foi anexado (${semPonto(falhas[0].erro)}). Anexe de novo em Editar.`;
  const nomes = falhas.map((f) => `“${f.nome}”`);
  return `${avisoConta} Os arquivos ${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]} não foram anexados. Anexe de novo em Editar.`;
}
const semPonto = (s: string) => s.trim().replace(/\.$/, "");

/** O que a lista, a gaveta e o Editar mostram de cada anexo */
export interface AnexoReceberView {
  id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  criadoEm: string | Date;
  /** A conta dona do anexo (na parcela, o lançamento): o endereço de baixar sai dela */
  contaId: string;
  /** Na gaveta da parcela: o anexo é do lançamento (a conta que foi dividida) */
  doLancamento?: boolean;
}

/** A rota das contas de cada lado: os anexos moram em `${rota}/[id]/anexos` (receita e despesa, P5 do pagar) */
export type RotaContas = "/api/contas-receber" | "/api/contas-pagar" | "/api/pedidos-compra" | "/api/financeiro/transferencias";
export const ROTA_RECEBER: RotaContas = "/api/contas-receber";
/** O comprovante da transferência entre contas (o mesmo componente de anexos) */
export const ROTA_TRANSFERENCIA: RotaContas = "/api/financeiro/transferencias";

/** O endereço que baixa o anexo (a rota confere a empresa e a permissão) */
export const hrefAnexo = (rota: RotaContas, contaId: string, anexoId: string) => `${rota}/${contaId}/anexos/${anexoId}`;
export const hrefAnexoReceber = (contaId: string, anexoId: string) => hrefAnexo(ROTA_RECEBER, contaId, anexoId);
export const hrefAnexoPagar = (contaId: string, anexoId: string) => hrefAnexo("/api/contas-pagar", contaId, anexoId);
