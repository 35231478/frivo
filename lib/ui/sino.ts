/**
 * O sino do cabeçalho relê os avisos a cada 2 minutos. Quando uma tela acaba de dar um aviso por
 * visto (ex.: abriu a OS que o cliente confirmou), ela chama `atualizarSino()` e o sino relê na hora.
 */
export const EVENTO_SINO = "frivo:sino";
/** QA-66: o nome do botão do sino para o leitor de tela ("Alertas, 51 novos"); o contador sozinho não diz o que é */
export const rotuloDoSino = (total: number) => (total > 0 ? `Alertas, ${total} ${total === 1 ? "novo" : "novos"}` : "Alertas");
export const atualizarSino = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_SINO)); };
