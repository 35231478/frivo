/**
 * A recusa que ninguém via (caçada, 40ª volta): num formulário comprido, a faixa de erro nasce no topo (ou atrás do rodapé
 * fixo) enquanto a pessoa está no fim, no botão Salvar. Parecia que o botão não fazia nada.
 *
 * Uso: `{erro && <div ref={aVista} role="alert">{erro}</div>}`. O React chama a função quando a faixa entra na tela; se ela
 * nasceu fora da parte visível, a tela rola até ela. À vista, nada se mexe.
 */

/** A pessoa vê a faixa? Inteira dentro da janela e sem nada por cima (o cabeçalho ou o rodapé fixo) no começo e no fim dela */
export function estaAVista(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) return false;
  const x = r.left + Math.min(r.width / 2, 24);
  return [r.top + 2, r.bottom - 2].every((y) => { const em = document.elementFromPoint(x, y); return !!em && el.contains(em); });
}

export function aVista(el: HTMLElement | null) {
  if (!el || estaAVista(el)) return;
  try { el.scrollIntoView?.({ block: "center", behavior: "smooth" }); } catch { el.scrollIntoView?.(); }
}
