/**
 * Duas falhas do React ao montar por cima do HTML do servidor, as duas no mesmo instante: o filho de um elemento chega
 * bem na hora de montar, e o React para e refaz esse elemento.
 *
 * 1. Erro 418 ("Hydration failed") com o HTML do servidor IGUAL ao do navegador. Ao montar a tela, quando o filho de um elemento (<div>, <main>…) ainda está chegando do servidor, o React para
 * e refaz esse mesmo elemento logo depois. Até a versão 19.2 ele não voltava o ponteiro da leitura do HTML: comparava o
 * elemento com o próprio filho, acusava diferença e jogava fora a tela pronta. Só acontece quando o dado chega nesse
 * instante, por isso aparecia em poucas aberturas, em telas diferentes.
 *
 * 2. Identificador (useId) diferente no servidor e no navegador. Ao refazer o elemento, o React apagava a marca de
 * posição entre os irmãos (Forked, 1048576), e todo useId dali para dentro perdia um nível.
 *
 * O React corrigiu as duas na 19.3 (react-dom: replayBeginWork/replaySuspendedUnitOfWork, caso 5; e a máscara de
 * resetWorkInProgress, que passou a manter a marca). O Next 15.5 traz uma cópia própria do React, anterior a isso. Este
 * loader aplica os mesmos trechos nessa cópia, na compilação. Quando o Next instalado já trouxer as correções, o arquivo
 * passa sem mudança e este loader pode sair.
 */
const SEM_CORRECAO = /case 5:\s*resetHooksOnUnwind\((\w+)\);\s*default:\s*unwindInterruptedWork\(/g;
const JA_CORRIGIDO = /resetHooksOnUnwind\((\w+)\);\s*var (\w+) = \1;\s*\2 === hydrationParentFiber/;

/** A marca de posição entre os irmãos, e o que resetWorkInProgress mantém ao refazer um elemento */
const POSICAO = 1048576;
const MASCARA = /(function resetWorkInProgress\((\w+), \w+\) \{\s*\2\.flags &= )(\d+);/g;

function corrigirIdentificador(fonte) {
  const achados = [...fonte.matchAll(MASCARA)];
  if (achados.length !== 1) {
    throw new Error("scripts/react-hidratacao.cjs: o React embutido no Next mudou e a correção do identificador (useId) não se aplica mais. Confira se a versão nova já traz a correção (React 19.3).");
  }
  return fonte.replace(MASCARA, (_, antes, _fibra, mascara) => `${antes}${Number(mascara) | POSICAO};`);
}

function corrigirHidratacao(fonte) {
  if (JA_CORRIGIDO.test(fonte)) return fonte;
  const achados = fonte.match(SEM_CORRECAO) ?? [];
  if (achados.length !== 1) {
    throw new Error("scripts/react-hidratacao.cjs: o React embutido no Next mudou e a correção do erro 418 não se aplica mais. Confira se a versão nova já traz a correção (React 19.3).");
  }
  return fonte.replace(SEM_CORRECAO, (trecho, fibra) => trecho.replace(/default:/, `${fibra} === hydrationParentFiber &&
        (isHydrating
          ? (popToNextHostParent(${fibra}), null != ${fibra}.stateNode && (nextHydratableInstance = ${fibra}.stateNode))
          : (popToNextHostParent(${fibra}), (isHydrating = !0)));
    default:`));
}

module.exports = function loader(fonte) { return corrigirIdentificador(corrigirHidratacao(String(fonte))); };
module.exports.corrigirHidratacao = corrigirHidratacao;
module.exports.corrigirIdentificador = corrigirIdentificador;
/** Os arquivos do Next que recebem a correção: o React do navegador, de produção e de desenvolvimento */
module.exports.ARQUIVOS = /[\\/]next[\\/]dist[\\/]compiled[\\/]react-dom[\\/]cjs[\\/]react-dom-client\.(production|development)\.js$/;
