/**
 * O sino do cabeçalho relê os avisos a cada minuto com a tela à vista e assim que a pessoa volta para ela. Quando uma tela acaba de dar um aviso por
 * visto (ex.: abriu a OS que o cliente confirmou), ela chama `atualizarSino()` e o sino relê na hora.
 */
export const EVENTO_SINO = "frivo:sino";
/** O sino acabou de ler quantas notificações há por ler: a lista aberta (painel ou Central) confere se tem novidade */
export const EVENTO_NAO_LIDAS = "frivo:nao-lidas";
export const SINO_A_VISTA_MS = 60_000;
/** Com a aba escondida o sino vai mais devagar, sem parar: é ele que dispara a conferência das atividades esquecidas */
export const SINO_ESCONDIDO_MS = 5 * 60_000;
/** Já é hora de reler? `voltou`: a pessoa acabou de voltar para a aba (relê o que tem mais de 15 segundos) */
export const horaDeRelerSino = (passou: number, aVista: boolean, voltou = false) => passou >= (voltou ? 15_000 : aVista ? SINO_A_VISTA_MS : SINO_ESCONDIDO_MS) - 500;
/** QA-66: o nome do botão do sino para o leitor de tela: as notificações por ler (o número) e as pendências (o ponto) */
export const rotuloDoSino = (naoLidas: number, pendencias = 0) => ["Notificações",
  naoLidas > 0 && `${naoLidas} não ${naoLidas === 1 ? "lida" : "lidas"}`,
  pendencias > 0 && `${pendencias} ${pendencias === 1 ? "pendência" : "pendências"}`].filter(Boolean).join(", ");
export const atualizarSino = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_SINO)); };
