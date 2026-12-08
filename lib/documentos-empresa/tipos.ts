/**
 * Documentos da empresa (Licitações, fase 1) — o catálogo dos tipos. Arquivo puro (tela, servidor e testes).
 *
 *  - Cada tipo diz o grupo (como o edital pede a habilitação), quantos dias a certidão costuma valer (para sugerir o
 *    "Válido até" a partir do "Emitido em") e o site oficial de emissão.
 *  - EMISSÃO MANUAL (decisão de 08/12): o botão Emitir só ABRE o site; a pessoa baixa, anexa e informa a validade.
 *    `emissao` já existe para uma fonte automática entrar depois (Serpro, API do órgão) sem mudar a tela.
 *  - O site do tipo que muda por UF e cidade (estadual, municipal, falência, conselho, alvará) não tem padrão: a
 *    empresa informa em "Sites de emissão". A empresa também pode trocar o site de qualquer tipo.
 *  - Os sites federais ficam na RAIZ do serviço (endereço mais estável que a página interna).
 *  - Sem vocabulário de ramo: o mesmo catálogo serve a qualquer empresa (o módulo pode ser vendido sozinho).
 */

export const GRUPOS_DOCUMENTO = ["JURIDICA", "FISCAL", "TECNICA", "ECONOMICA", "OUTROS"] as const;
export type GrupoDocumento = (typeof GRUPOS_DOCUMENTO)[number];
export const ROTULO_GRUPO: Record<GrupoDocumento, string> = {
  JURIDICA: "Habilitação jurídica",
  FISCAL: "Regularidade fiscal e trabalhista",
  TECNICA: "Qualificação técnica",
  ECONOMICA: "Qualificação econômico-financeira",
  OUTROS: "Outros",
};

export interface TipoDocumentoDef {
  id: string;
  nome: string;
  grupo: GrupoDocumento;
  /** Quantos dias a certidão costuma valer a partir da emissão (sugestão do "Válido até"); null: a pessoa informa */
  validadeDias: number | null;
  /** O site oficial padrão; null: muda por UF/cidade e a empresa informa */
  site: string | null;
  /** Como se emite hoje. Só "manual" por enquanto. */
  emissao: "manual";
  /** Aparece entre os "que faltam" (os que quase todo edital pede) */
  padrao: boolean;
}

export const TIPOS_DOCUMENTO: readonly TipoDocumentoDef[] = [
  { id: "CONTRATO_SOCIAL", nome: "Contrato social e alterações", grupo: "JURIDICA", validadeDias: null, site: null, emissao: "manual", padrao: true },
  { id: "ALVARA", nome: "Alvará de funcionamento", grupo: "JURIDICA", validadeDias: null, site: null, emissao: "manual", padrao: false },
  { id: "CNPJ", nome: "Comprovante do CNPJ", grupo: "FISCAL", validadeDias: null, site: "https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/", emissao: "manual", padrao: true },
  // Certidão conjunta RFB/PGFN: 180 dias (Portaria MF 358/2014). Portal novo da Receita.
  { id: "CND_FEDERAL", nome: "Certidão federal e dívida ativa da União", grupo: "FISCAL", validadeDias: 180, site: "https://servicos.receitafederal.gov.br/servico/certidoes/#/home", emissao: "manual", padrao: true },
  // CRF: 30 dias
  { id: "CRF_FGTS", nome: "Certificado de regularidade do FGTS", grupo: "FISCAL", validadeDias: 30, site: "https://consulta-crf.caixa.gov.br/", emissao: "manual", padrao: true },
  // CNDT: 180 dias (CLT, art. 642-A)
  { id: "CNDT", nome: "Certidão negativa de débitos trabalhistas", grupo: "FISCAL", validadeDias: 180, site: "https://cndt-certidao.tst.jus.br/", emissao: "manual", padrao: true },
  { id: "CND_ESTADUAL", nome: "Certidão estadual", grupo: "FISCAL", validadeDias: null, site: null, emissao: "manual", padrao: true },
  { id: "CND_MUNICIPAL", nome: "Certidão municipal", grupo: "FISCAL", validadeDias: null, site: null, emissao: "manual", padrao: true },
  { id: "REGISTRO_CONSELHO", nome: "Registro no conselho profissional", grupo: "TECNICA", validadeDias: null, site: null, emissao: "manual", padrao: false },
  { id: "BALANCO", nome: "Balanço patrimonial", grupo: "ECONOMICA", validadeDias: null, site: null, emissao: "manual", padrao: true },
  { id: "FALENCIA", nome: "Certidão de falência e recuperação judicial", grupo: "ECONOMICA", validadeDias: null, site: null, emissao: "manual", padrao: true },
  { id: "OUTRO", nome: "Outro documento", grupo: "OUTROS", validadeDias: null, site: null, emissao: "manual", padrao: false },
];

export const IDS_TIPO_DOCUMENTO = TIPOS_DOCUMENTO.map((t) => t.id);
const POR_ID = new Map(TIPOS_DOCUMENTO.map((t) => [t.id, t]));
export const tipoDocumento = (id: string | null | undefined): TipoDocumentoDef | null => (id ? POR_ID.get(id) ?? null : null);

/** Os tipos cujo site a empresa pode informar (todos, menos "Outro"; o contrato social e o balanço não se emitem em site) */
export const TIPOS_COM_SITE = TIPOS_DOCUMENTO.filter((t) => !["OUTRO", "CONTRATO_SOCIAL", "BALANCO"].includes(t.id)).map((t) => t.id);

/** O site do Emitir: o da empresa (quando informou) ou o padrão do catálogo; null: não há */
export function siteDeEmissao(tipo: string, sites: Record<string, string> | null | undefined): string | null {
  const proprio = sites?.[tipo]?.trim();
  if (proprio) return proprio;
  return tipoDocumento(tipo)?.site ?? null;
}

/** O endereço aceito em "Sites de emissão": http(s), até 500 caracteres, sem espaço */
export function siteValido(url: string): boolean {
  if (url.length > 500 || /\s/.test(url)) return false;
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}
