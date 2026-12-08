/**
 * FIN-106: o nome do modelo de encargos na tela. Os modelos padrão nascem com " (padrão)" no nome (MODELOS_PADRAO, em
 * lib/folha/calculo.ts, que fica intocado), e a estrela já diz que é o padrão do tipo: a tela mostra só "CLT".
 * O nome gravado não muda.
 */
export const nomeModelo = (nome: string) => nome.replace(/\s*\(padrão\)\s*$/i, "");
