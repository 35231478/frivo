/**
 * PC2-19: o orçamento e o relatório da OS abertos pelo portal.
 *
 * Antes, as duas páginas mostravam o logo do Frivo no topo, e o relatório oferecia PT/EN/ES e "Enviar por
 * E-mail/WhatsApp" (com "Prezados"), que são ações de quem manda o relatório, não de quem o recebe. Agora os links
 * do portal levam `?origem=portal` (o mesmo marcador da fatura, PC2-12) e, com ele, o topo mostra o logo e o nome da
 * empresa prestadora e só "Imprimir / PDF". O link que o escritório manda por e-mail ou WhatsApp continua como era.
 */
import { ORIGEM_PORTAL } from "@/lib/portal/fatura-portal";

export { abertaPeloPortal } from "@/lib/portal/fatura-portal";

const comOrigem = (caminho: string) => `${caminho}?origem=${ORIGEM_PORTAL}`;

/** O orçamento (ou a proposta) aberto pelo portal */
export const linkDoOrcamentoNoPortal = (token: string) => comOrigem(`/orcamento/${token}`);

/** O relatório da OS aberto pelo portal */
export const linkDoRelatorioNoPortal = (token: string) => comOrigem(`/relatorio/os/${token}`);

/** O único botão do topo quando a página veio do portal */
export const ROTULO_IMPRIMIR_PORTAL = "Imprimir / PDF";
