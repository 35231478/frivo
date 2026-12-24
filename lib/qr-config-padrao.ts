/**
 * A parte do QR Code que a tela do navegador usa (sem o banco de dados): a tela de Configurações importava lib/qr-config
 * e levava o Prisma junto, que não roda no navegador, e a página dava erro.
 */

/** Configurações da página pública de QR Code (armazenadas em Configuracao.qrConfig como JSON). */
export type QrConfig = {
  // Acesso público
  paginaPublicaAtiva: boolean;
  mostrarHistorico: boolean;
  mostrarProximaManutencao: boolean;
  mostrarDadosEquipamento: boolean;
  mostrarLocalizacao: boolean;
  /** PMOC PR C (C2): a situação do PMOC do equipamento (coberto até, RT, última e próxima do plano) */
  mostrarPmoc: boolean;
  // Botões de contato
  botaoWhatsapp: boolean;
  botaoOrcamento: boolean;
  botaoChamado: boolean;
  whatsappNumero: string;
  linkSite: string;
  mensagemBoasVindas: string;
  // Restrições
  chamadoSomenteLogado: boolean;
  historicoSomenteLogado: boolean;
  orcamentoSomenteLogado: boolean;
};

export const QR_CONFIG_PADRAO: QrConfig = {
  paginaPublicaAtiva: true,
  mostrarHistorico: true,
  mostrarProximaManutencao: true,
  mostrarDadosEquipamento: true,
  mostrarLocalizacao: true,
  // padrão ligado: o que já está gravado não tem a chave e lê "ligado" pela mescla (nenhum UPDATE)
  mostrarPmoc: true,
  botaoWhatsapp: true,
  botaoOrcamento: false,
  botaoChamado: true,
  whatsappNumero: "",
  linkSite: "",
  mensagemBoasVindas: "",
  chamadoSomenteLogado: false,
  historicoSomenteLogado: false,
  orcamentoSomenteLogado: false,
};

/** Mescla os valores salvos com os padrões, garantindo um objeto completo. */
export function mesclarQrConfig(salvo: unknown): QrConfig {
  if (!salvo || typeof salvo !== "object") return { ...QR_CONFIG_PADRAO };
  return { ...QR_CONFIG_PADRAO, ...(salvo as Partial<QrConfig>) };
}

/**
 * Decisão D5 (05/12): WhatsApp e site do QR têm como padrão os Dados da empresa (celular e site). O campo do QR
 * preenchido vale por cima; vazio, vale o da empresa. Nada é copiado para a configuração gravada: mudar os Dados da
 * empresa muda o QR que está vazio.
 */
export interface ContatoQr { whatsapp: string; site: string }

/** Os contatos dos Dados da empresa que servem de padrão ao QR */
export function contatoDaEmpresaQr(empresa: { celular?: string | null; site?: string | null } | null | undefined): ContatoQr {
  return { whatsapp: (empresa?.celular ?? "").trim(), site: (empresa?.site ?? "").trim() };
}

/** Site com endereço completo (o "www.exemplo.com.br" digitado sem https:// vira link quebrado na página pública) */
const comProtocolo = (site: string) => (!site || /^https?:\/\//i.test(site) ? site : `https://${site}`);

/** O que a página pública usa: o campo do QR, ou o da empresa quando ele está vazio */
export function contatoDoQr(cfg: Pick<QrConfig, "whatsappNumero" | "linkSite">, empresa: ContatoQr): ContatoQr {
  return {
    whatsapp: (cfg.whatsappNumero ?? "").trim() || empresa.whatsapp,
    site: comProtocolo((cfg.linkSite ?? "").trim() || empresa.site),
  };
}
