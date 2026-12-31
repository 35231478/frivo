// O retrato de uma tela: a ordem dos blocos, os quadros, as colunas, os botões, os menus, o que cada clique abre,
// o que fica preso ao rolar e o estado depois de voltar. As funções ler* rodam dentro da página.

/** Rótulos à vista, de cima para baixo e da esquerda para a direita, sem os dados (número e data viram #). */
export function lerPecas() {
  const raiz = [...document.querySelectorAll('[role="dialog"]')].filter((e) => e.getBoundingClientRect().width > 0).at(-1) ?? document.querySelector("main") ?? document.body;
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none"; };
  const seco = (s) => (s ?? "").replace(/\s+/g, " ").trim().replace(/\d[\d.,/:%-]*/g, "#");
  const tipo = (e) => {
    if (e.matches("h1,h2,h3,legend")) return "título";
    if (e.matches("label")) return "campo";
    if (e.matches("th")) return "coluna";
    if (e.matches("[role=tab]")) return "aba";
    if (e.matches("a")) return "link";
    return "botão";
  };
  const fora = "tbody, [data-linha], [data-cartao-conta], [data-cartao-linha], main ul > li, main ol > li, [role=menu], [role=tooltip], .leaflet-container, nav, aside, [aria-hidden=true]";
  return [...raiz.querySelectorAll("h1,h2,h3,legend,label,th,[role=tab],button,a[href]")]
    .filter((e) => vis(e) && !e.closest(fora) && !(e.matches("label,button,a") && e.closest("th")))
    .map((e) => { const r = e.getBoundingClientRect(); return { y: Math.round(r.top / 14), x: r.left, t: tipo(e), s: seco(e.innerText || e.getAttribute("aria-label") || e.title) }; })
    .filter((p) => p.s && p.s.length < 90 && !/R\$ #.{12}/.test(p.s)) // cartão da lista no celular é dado, não rótulo
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((p) => `${p.t}: ${p.s}`);
}

/** O que está preso (fixo ou grudado no alto ou embaixo) na posição de agora da rolagem. */
export function lerPresos() {
  const seco = (s) => (s ?? "").replace(/\s+/g, " ").trim().replace(/\d[\d.,/:%-]*/g, "#").slice(0, 120);
  const area = document.querySelector("main") ?? document.body;
  return [...area.querySelectorAll("*")].filter((e) => {
    const s = getComputedStyle(e);
    if (!/sticky|fixed/.test(s.position) || s.visibility === "hidden") return false;
    const r = e.getBoundingClientRect();
    return r.width > 60 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && !e.parentElement.closest("[data-preso-visto]") && (s.position === "fixed" || r.top < 220 || r.bottom > innerHeight - 120);
  }).map((e) => (e.closest("tbody, tfoot") ? "coluna presa na tabela" : seco(e.innerText))).filter(Boolean).filter((s, i, l) => l.indexOf(s) === i).slice(0, 8);
}

const NAO_CLICAR = /^(Excluir|Imprimir|Sair|Enviar|Salvar|Atualizar|Sincronizar|Emitir|Limpar)/;

/**
 * Tira o retrato. `r`: { rota, menus: [seletor], cliques: [[nome, seletor, texto?]], volta: { antes(t), abrir(t) }, celular }
 * Sem `cliques`, clica nos botões do topo da tela (fora os que gravam ou apagam).
 */
export async function tirarRetrato(t, r) {
  const seco = (s) => (s ?? "").replace(/\d[\d.,/:%-]*/g, "#");
  await t.ir(r.rota); if (r.antes) await r.antes(t);
  const f = { blocos: await t.pecas() };
  f.menus = {};
  for (const [nome, alvo, texto] of r.menus ?? []) {
    try { f.menus[nome] = (await t.menu(alvo, texto)).map(seco); } catch { f.menus[nome] = ["não abriu"]; }
    await t.esc();
    if (await t.janela()) await t.ir(r.rota);
  }
  f.cliques = {};
  for (const [nome, alvo, texto] of r.cliques ?? []) {
    if (NAO_CLICAR.test(nome)) continue;
    await t.ir(r.rota); if (r.antes) await r.antes(t);
    const antes = t.rota();
    try {
      await t.clicar(alvo, texto); await t.pronta(500);
      // a primeira ida a uma tela demora: dá tempo antes de dizer que nada abriu
      for (let i = 0; i < 10 && t.rota() === antes && !(await t.janela()) && !(await t.itensDoMenu()).length; i++) await t.pg.waitForTimeout(300);
      await t.pronta(300);
      const j = await t.janela(), rota = t.rota(), m = await t.itensDoMenu();
      f.cliques[nome] = [rota !== antes ? seco(rota.replace(/c[a-z0-9]{20,}/g, "…").replace(/\?.*/, "")) : "", j && `janela: ${seco(j)}`, m.length && `menu: ${seco(m.join(", "))}`].filter(Boolean).join(" + ") || "na própria tela";
    } catch { f.cliques[nome] = "não abriu"; }
  }
  if (r.preso !== false) {
    await t.ir(r.rota); if (r.antes) await r.antes(t);
    await t.rolar(700); f.preso = await t.presos();
  }
  if (r.volta) {
    await t.ir(r.rota); await r.volta.antes?.(t);
    const [rota, blocos] = [t.rota(), await t.pecas()];
    await r.volta.abrir(t); await t.pronta(400);
    // a janela sai com animação: espera ela sumir antes de concluir que o Esc não fecha
    if (await t.janela()) { await t.esc(); for (let i = 0; i < 8 && (await t.janela()); i++) await t.pg.waitForTimeout(250); }
    // a tela cheia no celular não fecha no Esc: volta pelo navegador, como a pessoa
    if (new URL(t.pg.url()).pathname !== rota.split("?")[0] || await t.janela()) await t.pg.goBack();
    // a pesquisa e a rolagem voltam um instante depois da página
    const igual = async () => t.rota() === rota && JSON.stringify(await t.pecas()) === JSON.stringify(blocos);
    for (let i = 0; i < 6 && (await t.pronta(500), !(await igual())); i++);
    const agora = await t.pecas(), novo = agora.find((x) => !blocos.includes(x)), some = blocos.find((x) => !agora.includes(x));
    f.volta = await igual() ? "como estava" : `mudou: ${seco(t.rota())}${t.rota() === rota ? `, ${novo ? `entrou "${seco(novo)}"` : `saiu "${seco(some ?? "a ordem")}"`}` : `, era ${seco(rota)}`}`;
  }
  return semMes(f);
}

const MES = /(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.?( de |\/| )#/gi;
/** O mês da vez e o sinal do valor não são mudança de tela: "Dezembro de #" vale o mesmo em janeiro, e o total muda de sinal com o dia */
export const semMes = (f) => JSON.parse(JSON.stringify(f).replace(MES, "mês$2#").replace(/ -#/g, " #"));

/** O título e o botão dele ficam na mesma altura: um pixel troca quem é lido primeiro, e isso não é mudança de ordem. Os números das páginas no pé variam com o dia */
const naFaixa = (l) => {
  const r = l.filter((x, i) => x !== "botão: #" || l[i - 1] !== x);
  for (let i = 0; i + 1 < r.length; i++) {
    const [x, y] = [r[i], r[i + 1]].map(String);
    if (x.startsWith("título: ") && y.startsWith("botão: ") && y.endsWith(`: ${x.slice(8)}`)) { [r[i], r[i + 1]] = [y, x]; i++; }
  }
  return r;
};

/** As diferenças entre o retrato guardado e o de agora, em frases. */
export function comparar(a, b, onde = "") {
  if (Array.isArray(a) && Array.isArray(b)) {
    const saiu = a.filter((x) => !b.includes(x)), entrou = b.filter((x) => !a.includes(x));
    const l = [...saiu.map((x) => `${onde}: saiu "${x}"`), ...entrou.map((x) => `${onde}: entrou "${x}"`)];
    if (!l.length && JSON.stringify(naFaixa(a)) !== JSON.stringify(naFaixa(b))) { const i = a.findIndex((x, k) => x !== b[k]); l.push(`${onde}: a ordem mudou a partir de "${a[i]}" (agora "${b[i]}")`); }
    return l;
  }
  if (a && b && typeof a === "object" && typeof b === "object") return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => comparar(a[k], b[k], onde ? `${onde}, ${k}` : k));
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [`${onde}: era ${JSON.stringify(a) ?? "nada"}, agora ${JSON.stringify(b) ?? "nada"}`];
}
