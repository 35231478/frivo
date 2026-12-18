/**
 * PC2-19: o orçamento e o relatório da OS abertos pelo portal.
 *
 * Antes, as duas páginas mostravam o logo do Frivo no topo, e o relatório oferecia PT/EN/ES e "Enviar por
 * E-mail/WhatsApp" (com "Prezados"), que são ações de quem manda o relatório, não de quem o recebe. Agora os links
 * do portal levam `?origem=portal` (o mesmo marcador da fatura, PC2-12) e, com ele, o topo mostra o logo e o nome da
 * empresa prestadora e só "Imprimir / PDF". O link que o escritório manda por e-mail ou WhatsApp continua como era.
 */
/** O parâmetro que marca a página pública aberta pelo portal (a fatura, o orçamento e o relatório da OS) */
export const ORIGEM_PORTAL = "portal";

/** A página pública foi aberta pelo portal? (`?origem=portal`) */
export function abertaPeloPortal(sp: Record<string, string | string[] | undefined> | undefined): boolean {
  const v = sp?.origem;
  return (Array.isArray(v) ? v[0] : v) === ORIGEM_PORTAL;
}

/**
 * Um caminho público com a origem do portal. O dado guardado ou enviado por e-mail fica com o caminho puro (o e-mail
 * vai também para quem não usa o portal); só a tela do portal acrescenta a origem.
 */
export const comOrigemDoPortal = (caminho: string) => `${caminho}${caminho.includes("?") ? "&" : "?"}origem=${ORIGEM_PORTAL}`;

/** O orçamento (ou a proposta) aberto pelo portal */
export const linkDoOrcamentoNoPortal = (token: string) => comOrigemDoPortal(`/orcamento/${token}`);

/** O relatório da OS aberto pelo portal */
export const linkDoRelatorioNoPortal = (token: string) => comOrigemDoPortal(`/relatorio/os/${token}`);

/** O único botão do topo quando a página veio do portal */
export const ROTULO_IMPRIMIR_PORTAL = "Imprimir / PDF";
