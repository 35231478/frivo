// Relatórios: a página inicial (109 a 115 e 705) e o que todo relatório aberto tem (116 a 121 e 123).
const INICIO = "/financeiro/relatorios";
const grupo = (id) => `[data-grupo-relatorios="${id}"]`;

/** Os nomes dos grupos, sem o selo, na ordem da tela */
const nomesDosGrupos = (t) => t.pg.locator("[data-abrir-grupo]").evaluateAll((l) => l.map((e) => e.innerText.replace("Configurável", "").trim()));

/** Marca ou desmarca a estrela de um relatório na lista em que ele está à vista */
const estrela = (t, nome) => t.clicar(`button[aria-label$="${nome} como favorito"], button[aria-label="Tirar ${nome} dos favoritos"]`);
const marcado = (t, nome) => t.ha(`button[aria-label="Tirar ${nome} dos favoritos"]`);
/** Os favoritos são gravados um instante depois do clique */
const gravou = (t) => t.pg.waitForResponse((r) => r.request().method() !== "GET" && /prefer|filtros/.test(r.url()), { timeout: 4000 }).catch(() => {});

/** Abre o grupo se ele está fechado */
const abrirGrupo = async (t, g) => { const b = `[data-abrir-grupo="${g}"][aria-expanded=false]`; if (await t.ha(b)) await t.clicar(b); };

/** Os relatórios do catálogo: abre todos os grupos e lê os links */
async function catalogo(t) {
  await t.ir(INICIO);
  await t.pg.locator("[data-abrir-grupo][aria-expanded=false]").evaluateAll((l) => l.forEach((b) => b.click()));
  await t.pg.waitForFunction(() => !document.querySelector("[data-abrir-grupo][aria-expanded=false]"));
  return t.pg.locator("[data-relatorio] a").evaluateAll((l) => l.map((a) => ({ id: a.dataset.abrirRelatorio, nome: a.innerText.trim(), href: a.getAttribute("href") })));
}

/** O que a página do relatório mostra, lido dentro dela */
function lerRelatorio() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const seco = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const main = document.querySelector("main");
  const h1 = [...main.querySelectorAll("h1")].find(vis);
  const acoes = [...main.querySelectorAll("a, button")].filter(vis);
  const com = (re) => acoes.filter((e) => re.test(seco(e.innerText)) || re.test(e.getAttribute("aria-label") ?? ""));
  const caixa = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; };
  const volta = acoes.find((e) => e.matches("a") && /^Relatórios$|^Voltar/.test(seco(e.innerText)));
  // Traço em coluna de dinheiro. Fica de fora o que não é zero e sim dado que não existe: o custo não informado do
  // movimento, a conta sem rateio (Valor da conta) e o colaborador sem dados de folha
  const tracos = new Set();
  for (const tb of main.querySelectorAll("table")) {
    if (!vis(tb)) continue;
    const cab = [...(tb.querySelector("thead tr:last-child")?.children ?? [])].map((e) => seco(e.innerText));
    if (cab.includes("Custo unitário")) continue;
    for (const tr of tb.querySelectorAll("tbody tr, tfoot tr")) if (!/Sem dados/.test(tr.innerText)) [...tr.children].forEach((td, i) => {
      if (/^[—–-]$/.test(seco(td.innerText)) && /valor|receitas|despesas|saldo|aberto|vencid|vencer|recebid|pago|juros|multa|desconto|tarifa|perda|custo|consumo|ajuste|base|adicion|encargo|benef/i.test(cab[i] ?? "") && !/^Centro|^Valor da conta|^%/.test(cab[i])) tracos.add(cab[i]);
    });
  }
  return {
    titulo: seco(h1?.innerText), lugar: h1 && caixa(h1), volta: volta && { texto: seco(volta.innerText), href: volta.getAttribute("href"), ...caixa(volta) },
    outro: com(/^Acessar outro relatório$/).length, estrela: com(/como favorito$|dos favoritos$/).length, atualizar: com(/^Atualizar/).length,
    cheia: com(/^Tela cheia$/).length, editar: com(/^Editar$/).length, tracos: [...tracos],
  };
}

/** Rola a maior tabela da página e diz se o título das colunas ficou no alto dela; null = a tabela cabe na tela */
function prendeCabecalho() {
  const tb = [...document.querySelectorAll("main table")].sort((a, b) => b.offsetHeight - a.offsetHeight)[0];
  if (!tb) return null;
  let q = tb.parentElement;
  while (q && !(q.scrollHeight > q.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(q).overflowY))) q = q.parentElement;
  q ??= document.scrollingElement;
  const noQuadro = q !== document.scrollingElement && q.tagName !== "MAIN";
  if (!noQuadro && tb.offsetHeight < innerHeight) return null;
  if (noQuadro) q.scrollIntoView({ block: "start" });
  const antes = q.scrollTop;
  q.scrollTop = noQuadro ? 300 : antes + tb.getBoundingClientRect().top + 300;
  return new Promise((ok) => setTimeout(() => {
    const th = [...tb.querySelectorAll("thead th")].find((e) => e.innerText.trim() && e.getBoundingClientRect().width > 20), r = th.getBoundingClientRect(), topo = noQuadro ? q.getBoundingClientRect().top : 0;
    ok(q.scrollTop - antes > 30 && r.top >= topo - 2 && r.bottom <= innerHeight && tb.getBoundingClientRect().top < r.top - 30);
  }, 350));
}

/** Um relatório: o que ele tem, a tela cheia, o Atualizar e o cabeçalho preso */
async function visitar(x, r) {
  await x.ir(r.href);
  const o = { ...r, ...(await x.pg.evaluate(lerRelatorio)) };
  if (o.cheia) {
    await x.pg.locator("main button[aria-label='Tela cheia']").filter({ visible: true }).first().click();
    // a camada da página, ou a tela cheia do navegador (Relação de contas)
    const cheia = () => [document.fullscreenElement, ...document.querySelectorAll("[role=dialog]")].some((e) => e && e.getBoundingClientRect().width >= innerWidth - 2 && e.getBoundingClientRect().height >= innerHeight - 2);
    o.encheu = await x.pg.waitForFunction(cheia, null, { timeout: 5000 }).then(() => true, () => false);
    await x.pg.keyboard.press("Escape");
    o.saiu = await x.pg.waitForFunction(() => !document.fullscreenElement && ![...document.querySelectorAll("[role=dialog]")].some((e) => e.getBoundingClientRect().width > 0), null, { timeout: 5000 }).then(() => true, () => false);
  }
  if (o.atualizar) {
    const pediu = x.pg.waitForRequest((q) => !q.headers()["next-router-prefetch"] && /fetch|xhr|document/.test(q.resourceType()) && !/novidades/.test(q.url()), { timeout: 5000 }).then(() => true, () => false);
    await x.pg.locator("main button").filter({ visible: true }).and(x.pg.locator("[aria-label^=Atualizar], :text-is('Atualizar')")).first().click();
    o.recarregou = await pediu; await x.pronta(50);
  }
  o.preso = await x.pg.evaluate(prendeCabecalho);
  return o;
}

/** Abre os relatórios do catálogo um a um, duas páginas por vez, e guarda o que cada um tem: uma vez por rodada */
let passeio;
const todos = (t) => (passeio ??= (async () => {
  const fila = await catalogo(t), feitos = [];
  t.certo(fila.length >= 45, `o catálogo tem só ${fila.length} relatórios`);
  await Promise.all([0, 1].map(async () => {
    const x = await t.constructor.abrir(null, 1440, 900, t);
    x.pg.setDefaultTimeout(30_000);
    for (let r; (r = fila.shift());) feitos.push(await visitar(x, r).catch(() => visitar(x, r)).catch((e) => ({ ...r, quebrou: String(e.message).split("\n")[0], tracos: [], preso: null })));
    await x.fecharPagina().catch(() => {});
  }));
  return feitos;
})().catch((e) => { passeio = undefined; throw e; }));
/** Exige de todos: `falta` devolve o que está errado num relatório, ou nada */
const emTodos = (falta) => async (t) => {
  const ruins = (await todos(t)).map((r) => [r.nome, r.quebrou ? `não abriu (${r.quebrou})` : falta(r)]).filter(([, f]) => f);
  t.certo(!ruins.length, ruins.map(([n, f]) => `${n}: ${f}`).join("; "));
};

export default [{
  id: "relatorios", nome: "Relatórios (página inicial)", rota: INICIO,
  retrato: {
    cliques: [["DRE", '[data-abrir-grupo="dre"]'], ["Análise financeira", '[data-abrir-grupo="analise-financeira"]'], ["Favoritos", "main [data-aba]", "Favoritos"], ["Personalizados", "main [data-aba]", "Personalizados"], ["Configurar DRE", "[data-configurar-grupo=dre]"], ["Novo relatório personalizado", "[data-novo-personalizado]"]],
    volta: { abrir: async (t) => { await t.clicar('[data-abrir-grupo="dre"]'); await t.clicar('[data-abrir-relatorio="dre"]'); } },
  },
  linhas: {
    109: { confere: "Novo relatório personalizado (principal) antes de Agendador de relatórios, e cada um abre a sua tela", decisao: "botões do topo à direita (Edione, 23/12)", faz: async (t) => {
      const [novo, agenda] = [await t.caixa("main a", "Novo relatório personalizado"), await t.caixa("main a", "Agendador de relatórios")];
      t.certo(novo.x < agenda.x && Math.abs(novo.y - agenda.y) < 8, `Novo em x=${novo.x}, Agendador em x=${agenda.x}: a ordem não é a do CA`);
      t.certo(agenda.x > 700, "os botões não estão à direita");
      t.certo(await t.estilo("[data-novo-personalizado]", "backgroundColor") !== await t.estilo("[data-abrir-agendador]", "backgroundColor"), "Novo relatório personalizado não é o botão principal");
      await t.clicar("[data-novo-personalizado]"); await t.pg.waitForURL(/relatorios\/novo/); await t.temTexto(/Tipo de relatório/);
      await t.ir(INICIO); await t.clicar("[data-abrir-agendador]"); await t.pg.waitForURL(/financeiro\/agendador/); await t.temTexto(/Agendador de relatórios/);
    } },
    110: { confere: "Três abas sem número: Favoritos, Padrão e Personalizados; abre na Padrão", decisao: "sem a aba Antigos, já com o Edione", faz: async (t) => {
      t.igual(await t.textos("main [data-aba]"), ["Favoritos", "Padrão", "Personalizados"], "abas");
      t.igual(await t.textos("main [data-aba][aria-current=page]"), ["Padrão"], "aba aberta");
    } },
    111: { confere: "Os favoritos aparecem dentro dos grupos, que abrem e fecham", faz: async (t) => {
      const alvos = [["dre", "DRE Gerencial"], ["estoque", "Giro de estoque"]], novos = [];
      for (const [g, nome] of alvos) { await t.clicar(`[data-abrir-grupo="${g}"]`); if (!(await marcado(t, nome))) { const g1 = gravou(t); await estrela(t, nome); await g1; novos.push([g, nome]); } }
      try {
        await t.clicar("main [data-aba]", "Favoritos");
        for (const [g, nome] of alvos) t.certo(await t.ha(`${grupo(g)} [data-relatorio] a`, nome), `${nome} não está dentro do grupo ${g} em Favoritos`);
        await t.clicar('[data-abrir-grupo="dre"]');
        t.certo(!(await t.ha(`${grupo("dre")} [data-relatorio]`)), "o grupo DRE não fecha em Favoritos");
      } finally { await t.ir(INICIO); for (const [g, nome] of novos) { await t.clicar(`[data-abrir-grupo="${g}"]`); const g1 = gravou(t); await estrela(t, nome); await g1; } }
    } },
    112: { confere: "O relatório personalizado tem estrela e aparece em Favoritos", faz: async (t) => {
      const nome = "Vendas mês a mês da diretoria";
      await t.clicar("main [data-aba]", "Personalizados");
      t.certo(await t.ha("main a", nome), "o relatório personalizado da semente não está na aba Personalizados");
      const antes = await marcado(t, nome);
      if (!antes) { const g1 = gravou(t); await estrela(t, nome); await g1; }
      try { await t.clicar("main [data-aba]", "Favoritos"); t.certo(await t.ha(`${grupo("personalizados")} a`, nome), "marcado com a estrela, não aparece em Favoritos"); }
      finally { if (!antes) { const g1 = gravou(t); await estrela(t, nome); await g1; } }
    } },
    113: { confere: "O título do grupo é só o nome, sem contagem", faz: async (t) => {
      const ruins = (await t.textos("[data-abrir-grupo]")).filter((s) => /\d/.test(s));
      t.certo(!ruins.length, `grupo com número: ${ruins.join(", ")}`);
    } },
    114: { confere: "DRE e Visão de caixa têm o selo Configurável e a engrenagem que abre a configuração", faz: async (t) => {
      t.igual(await t.pg.locator("[data-grupo-relatorios]:has([data-selo-configuravel])").evaluateAll((l) => l.map((e) => e.dataset.grupoRelatorios)), ["dre", "visao-caixa"], "grupos com o selo");
      for (const [g, titulo] of [["dre", "Configurar DRE"], ["visao-caixa", "Configurar Visão de caixa"]]) {
        await t.ir(INICIO); await t.clicar(`[data-configurar-grupo="${g}"]`); await t.pg.waitForURL(/configurar/); await t.pronta();
        t.certo((await t.textos("h1, h2")).includes(titulo), `a engrenagem de ${g} abre ${JSON.stringify(await t.textos("h1, h2"))}`);
      }
    } },
    115: { confere: "Os grupos na ordem do CA; os que só o Frivo tem ficam no fim", faz: async (t) => {
      const nomes = await nomesDosGrupos(t);
      t.igual(nomes.slice(0, 7), ["DRE", "Fluxo de caixa", "Visão de caixa", "Análise financeira", "Vendas", "Compras", "Estoque"], "grupos");
    } },
    705: { confere: "A engrenagem vem antes da seta, e as setas de todos os grupos ficam alinhadas à direita", faz: async (t) => {
      const setas = await t.pg.locator("[data-abrir-grupo] > svg").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().left)));
      t.certo(new Set(setas).size === 1, `setas em posições diferentes: ${setas.join(", ")}`);
      for (const g of ["dre", "visao-caixa"]) { const e = await t.caixa(`[data-configurar-grupo="${g}"]`); t.certo(e.x + e.width <= setas[0] + 2 && e.x > setas[0] - 80, `${g}: engrenagem em x=${e.x} e seta em x=${setas[0]}`); }
    } },
  },
}, {
  id: "relatorio-aberto", nome: "Relatório aberto (todos)", rota: INICIO,
  linhas: {
    116: { confere: "Relatórios à esquerda, abaixo do título, em todo relatório aberto (Inadimplentes e Faturamento de contratos são itens do menu)", decisao: "o link diz Relatórios, já com o Edione", faz: emTodos((r) => {
      if (/^(inadimplentes|faturamento-contratos)$/.test(r.id)) return null;
      if (!r.volta) return "sem o link de volta";
      return r.volta.texto === "Relatórios" && r.volta.href === INICIO && r.volta.y > r.lugar.y && Math.abs(r.volta.x - r.lugar.x) < 12 ? null : `volta ${JSON.stringify(r.volta)}, título ${JSON.stringify(r.lugar)}`;
    }) },
    117: { confere: "Acessar outro relatório em todos: abre a lista com pesquisa e grupos e troca de relatório", faz: async (t) => {
      await emTodos((r) => (r.outro ? null : "sem Acessar outro relatório"))(t);
      for (const rota of ["/financeiro/relatorios/dre", "/financeiro/custo-pessoal"]) {
        await t.ir(rota); await t.clicar("[data-acessar-outro]");
        const lista = "[data-lista-relatorios]";
        await t.pg.locator(`${lista} [data-ir-relatorio]`).first().waitFor();
        t.ordem(await t.textos(`${lista} p`), ["DRE", "Fluxo de caixa", "Visão de caixa", "Análise financeira", "Vendas", "Compras", "Estoque"], "grupos da lista");
        await t.pg.fill("[data-pesquisar-relatorio]", "curva");
        t.igual(await t.textos(`${lista} [data-ir-relatorio]`), ["Curva ABC"], "pesquisa por curva");
        await t.clicar(`${lista} [data-ir-relatorio]`); await t.pg.waitForURL(/visao=abc/); await t.pronta();
        t.certo((await t.texto("main h1")).startsWith("Curva ABC"), `abriu ${await t.texto("main h1")}`);
      }
    } },
    118: { confere: "Dinheiro zerado sai 0,00, nunca traço, em todos", faz: emTodos((r) => (r.tracos.length ? `traço em ${r.tracos.join(", ")}` : null)) },
    119: { confere: "Tela cheia enche a tela e o Esc sai, em todos", faz: emTodos((r) => (!r.cheia ? "sem Tela cheia" : !r.encheu ? "Tela cheia não enche a tela" : !r.saiu ? "o Esc não sai da tela cheia" : null)) },
    120: { confere: "Atualizar busca os dados de novo, em todos", faz: emTodos((r) => (!r.atualizar ? "sem Atualizar" : !r.recarregou ? "Atualizar não busca nada" : null)) },
    121: { confere: "Estrela no relatório aberto, em todos; marcada ali, aparece em Favoritos", faz: async (t) => {
      await emTodos((r) => (r.estrela ? null : "sem estrela"))(t);
      await t.ir("/financeiro/relatorios/vendas-relacao");
      const antes = await marcado(t, "Relação de vendas");
      if (!antes) { const g = gravou(t); await estrela(t, "Relação de vendas"); await g; }
      try { await t.ir(INICIO); await t.clicar("main [data-aba]", "Favoritos"); await abrirGrupo(t, "vendas"); t.certo(await t.ha(`${grupo("vendas")} a`, "Relação de vendas"), "marcada no relatório, não aparece em Favoritos"); }
      finally { if (!antes) { const g = gravou(t); await estrela(t, "Relação de vendas"); await g; } }
    } },
    123: { confere: "Ao descer, o título das colunas fica preso no alto, em todo relatório com tabela longa", faz: async (t) => {
      const r = await todos(t), longas = r.filter((x) => x.preso !== null);
      t.certo(longas.length >= 5, `só ${longas.length} relatórios têm tabela longa: falta dado na semente`);
      const soltos = longas.filter((x) => !x.preso).map((x) => x.nome);
      t.certo(!soltos.length, `o cabeçalho sobe com a página em ${soltos.join(", ")}`);
    } },
  },
}];
