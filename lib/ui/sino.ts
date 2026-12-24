/**
 * O sino do cabeçalho relê os avisos a cada 2 minutos. Quando uma tela acaba de dar um aviso por
 * visto (ex.: abriu a OS que o cliente confirmou), ela chama `atualizarSino()` e o sino relê na hora.
 */
export const EVENTO_SINO = "frivo:sino";
/** QA-66: o nome do botão do sino para o leitor de tela: as notificações por ler (o número) e as pendências (o ponto) */
export const rotuloDoSino = (naoLidas: number, pendencias = 0) => ["Notificações",
  naoLidas > 0 && `${naoLidas} não ${naoLidas === 1 ? "lida" : "lidas"}`,
  pendencias > 0 && `${pendencias} ${pendencias === 1 ? "pendência" : "pendências"}`].filter(Boolean).join(", ");
export const atualizarSino = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_SINO)); };
