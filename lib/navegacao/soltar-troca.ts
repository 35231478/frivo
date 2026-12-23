/**
 * A troca de tela que fica presa. O React que vem no Next 15.5 às vezes perde o aviso de que a tela nova terminou de
 * carregar: o clique busca tudo, o endereço não muda, clicar de novo não resolve e a pessoa só sai recarregando.
 * Uma atualização qualquer do React solta a troca. Aqui, a hora de fazer essa atualização: depois que chega um pedaço
 * da tela nova (os dados ou o código). Medido na base local com a máquina ocupada: 20 presas em 105 trocas sem isto, 0 em 123 com isto.
 */

/** Os momentos, em ms, depois do último pedaço que chegou. Vários: o aviso pode se perder um pouco depois da chegada */
export const ESPERAS_SOLTAR = [100, 400, 1200, 3000];

/** O que chega numa troca de tela: os dados dela (_rsc) e o código (chunks) */
export const ehPedacoDeTela = (endereco: string) => /[?&]_rsc=/.test(endereco) || endereco.includes("/_next/static/chunks/");

/** Chama `soltar` nas esperas acima a cada pedaço que chega; um pedaço novo recomeça a contagem. Devolve como parar */
export function vigiarPedacos(soltar: () => void): () => void {
  if (typeof PerformanceObserver === "undefined") return () => {};
  let marcados: ReturnType<typeof setTimeout>[] = [];
  const limpar = () => { marcados.forEach(clearTimeout); marcados = []; };
  const vigia = new PerformanceObserver((lista) => {
    if (!lista.getEntries().some((e) => ehPedacoDeTela(e.name))) return;
    limpar();
    marcados = ESPERAS_SOLTAR.map((ms) => setTimeout(soltar, ms));
  });
  try { vigia.observe({ type: "resource" }); } catch { return () => {}; }
  return () => { vigia.disconnect(); limpar(); };
}
