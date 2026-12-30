// Contas a receber e Contas a pagar: a lista. A faixa de totais, os filtros, a barra presa, as colunas, as linhas e o menu Ações.
// Os dados vêm de sementes/a.ts. Os ajudantes daqui servem também a lote, lancamento e inadimplentes.
export const RECEBER = "/financeiro/contas-receber?periodo=todos", PAGAR = "/financeiro/contas-pagar?periodo=todos";
/** Repete a conferência nas duas listas; `q` já abre pesquisado: { receber, pagar } */
export const nasDuas = (faz, q = {}) => Object.assign(async (t) => {
  for (const [r, lado] of [[RECEBER, "receber"], [PAGAR, "pagar"]]) { await abrir(t, r, q[lado]); await faz(t, `Contas a ${lado}`, lado); }
}, { abreSozinha: true });
/** Abre a lista (pesquisada ou não), com o mouse longe do menu lateral */
export async function abrir(t, rota, q) {
  t.pg.setDefaultNavigationTimeout(45000); t.pg.setDefaultTimeout(15000);
  await t.ir(q ? `${rota}&${/contas-pagar/.test(rota) ? "fornecedor" : "q"}=${encodeURIComponent(q)}` : rota);
  await t.pg.mouse.move(t.largura * 0.6, t.pg.viewportSize().height - 2);
  await t.pg.waitForTimeout(150);
}
/** Quem abre a rota é a linha, com o prazo de abrir(), e não o robô; a que já abre as suas (nasDuas) não abre duas vezes */
export const cadaUmaAbre = (tela) => ({ ...tela, linhas: Object.fromEntries(Object.entries(tela.linhas).map(([n, c]) => {
  const rota = c.faz?.abreSozinha || c.rota === null ? null : c.rota ?? tela.rota;
  return [n, { ...c, rota: null, ...(rota && { faz: async (t) => { await abrir(t, rota); await c.faz(t); } }) }];
})) });
/** Espera até valer (a tela demora mais com a máquina cheia); devolve se valeu */
export async function ate(t, vale, ms = 5000) {
  for (const fim = Date.now() + ms; ;) { if (await vale()) return true; if (Date.now() > fim) return false; await t.pg.waitForTimeout(120); }
}
/** Para o retrato: espera a parte que chega por último antes de ler a tela */
export const chegou = (alvo) => (t) => t.achar(alvo).first().waitFor({ timeout: 20000 }).then(() => t.pronta(300));
async function pesquisar(t, texto) { await t.pg.fill("[data-busca]", texto); await t.pg.keyboard.press("Enter"); await ate(t, async () => t.rota().includes(`=${texto}`), 12000); await t.pronta(800); }
/** Rola e espera a barra presa chegar */
async function rolarLista(t, lista, y = 900) { await t.rolar(y); t.certo(await ate(t, () => t.aVista("[data-barra-presa]")), `${lista}: nada fica preso ao rolar`); }
/** As linhas de conta (o total do filtro também é linha da tabela) */
export const linhas = (t, texto) => t.achar("tbody tr[data-linha]", texto);
export async function linha(t, texto) { const l = linhas(t, texto).first(); t.certo(await l.count(), `a lista não tem a linha "${texto}" (rode a semente A)`); return l; }
/** Abre a lista pesquisada, abre o menu Ações da linha e devolve os itens */
export async function acoes(t, rota, q, texto = q) { await abrir(t, rota, q); return t.menu((await linha(t, texto)).locator("button[data-acao=menu]")); }
/** Abre a janela, gaveta ou tela cheia pelo item do menu Ações da linha, e espera ela chegar */
export async function abrirPelaLinha(t, rota, q, item, texto = q) {
  await acoes(t, rota, q, texto); await escolher(t, item);
  t.certo(await ate(t, () => t.janela(), 8000), `${item} não abre nada em "${q}"`); await t.pronta(300);
}
/** Marca as linhas que têm os textos */
export async function marcar(t, ...textos) { for (const x of textos) await t.clicar((await linha(t, x)).locator("input[type=checkbox]")); }
/** Escolhe um item do menu aberto */
export const escolher = (t, item) => t.clicar("[role=menuitem], [role=menuitemradio]", item instanceof RegExp ? item : new RegExp(`^\\s*${item.replace(/[/.()]/g, "\\$&")}\\s*$`));
const cor = (t, alvo, prop = "color") => t.estilo(alvo, prop);
const cinza = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return Math.max(r, g, b) - Math.min(r, g, b) < 40; };
/** As colunas que o ⊕ oferece, na ordem */
async function colunasDoMais(t) {
  await t.clicar("thead [data-colunas-tabela], thead button[aria-label*='olunas']");
  return t.textos("[data-item-coluna]");
}
/** Liga a coluna no ⊕, vê se ela vira coluna da tabela e volta ao padrão */
/** Volta as colunas ao padrão e espera a tela gravar, para a próxima conferência não achar a coluna que esta ligou */
const restaurarColunas = async (t) => {
  await colunasDoMais(t); const gravou = t.pg.waitForResponse((r) => r.url().includes("/api/preferencias/tabela") && r.request().method() === "PUT", { timeout: 5000 }).catch(() => {});
  await t.clicar("[data-menu-colunas] button", "Restaurar padrão"); await t.esc(); await gravou;
};
const viraColuna = (nome) => ({ confere: `O ⊕ oferece ${nome}, e marcar faz dela uma coluna`, rota: null, faz: async (t) => {
  await abrir(t, RECEBER, "Câmara");
  const opcoes = await colunasDoMais(t);
  t.certo(opcoes.includes(nome), `o ⊕ não oferece ${nome}: ${opcoes.join(", ")}`);
  try {
    await t.clicar("[data-item-coluna] [role=menuitemcheckbox]", nome); await t.esc(); await t.pronta(400);
    await ate(t, async () => (await t.colunas()).includes(nome), 10000); const l = await t.colunas(); t.certo(l.includes(nome), `marcar ${nome} no ⊕ não põe a coluna na tabela: ${l.join(", ")}`);
  } finally { await restaurarColunas(t); }
} });
const DO_CA = { receber: ["Editar lançamento", "Ver detalhes do lançamento", "Clonar lançamento", "Excluir lançamento"], pagar: ["Editar lançamento", "Ver detalhes do lançamento", "Clonar lançamento"] };

const duas685 = nasDuas(async (t, lista, lado) => {
      const com = await t.achar("main thead th").evaluateAll((l) => l.filter((e) => e.querySelector("[aria-label^=Ajuda]")).map((e) => e.innerText.replace(/\s+/g, " ").trim()));
      t.ordem(com, [lado === "receber" ? "Recebimento" : "Pagamento", "Resumo do lançamento"], `${lista}, colunas com ⓘ`);
      try {
        await colunasDoMais(t); await t.clicar("[data-item-coluna] [role=menuitemcheckbox]", "Origem do lançamento"); await t.esc(); await t.pronta(300);
        const o = t.achar("main thead th", "Origem").first(); t.certo(await o.count(), `${lista}: a coluna Origem do lançamento não aparece`);
        t.certo(await o.locator("[aria-label^=Ajuda]").count(), `${lista}: Origem do lançamento não tem ⓘ`);
      } finally { await restaurarColunas(t); }
    }, { receber: "Câmara", pagar: "furgão" });

export default [{
  id: "contas-a-receber", nome: "Contas a receber (lista)", rota: RECEBER,
  // só as contas da semente A: o retrato não muda com o que as outras sementes criam
  retrato: {
    rota: `${RECEBER}&q=Padaria%20Gr%C3%A3o`, antes: chegou("tbody tr[data-linha], main input[type=checkbox]"),
    menus: [["Nova receita", "[data-topo-lista] button", "Nova receita"], ["Relatórios", "button[data-relatorios]"], ["Importar", "button[data-importar]"], ["Mais filtros", "button", "Mais filtros"], ["Colunas (⊕)", "thead button[aria-label*='olunas']"], ["Páginas", "button[data-topo-faixa]"], ["Ações da linha", "tbody button", /^Ações$/]],
    cliques: [["Faturar o mês", "a", "Faturar o mês"], ["Primeira linha", "tbody tr [data-abrir-detalhes]"], ["Aba Faturas", "[role=tab], [data-abas-receber] button", "Faturas"]],
    volta: { antes: (t) => pesquisar(t, "compressor"), abrir: (t) => t.clicar("tbody tr [data-abrir-detalhes]") },
    celular: { menus: [["Mais opções", "[data-menu-topo-celular] button"]], cliques: [["Nova receita", "main button", "Nova receita"]], volta: undefined },
  },
  linhas: {
    1: { confere: "Ao rolar, a barra com pesquisa, período, Voltar ao topo e páginas fica presa no alto, nas duas listas", faz: nasDuas(async (t, lista) => {
      t.certo(!(await t.ha("[data-barra-presa]")), `${lista}: a barra presa aparece sem rolar`);
      await rolarLista(t, lista);
      const b = await t.caixa("[data-barra-presa]"); t.certo(b.y < 120, `${lista}: a barra presa está a ${Math.round(b.y)}px do alto`);
      for (const [oque, sel] of [["a pesquisa", "[data-busca]"], ["o período", "[data-periodo-anterior], button[aria-label='Período anterior']"], ["Voltar ao topo", "[data-voltar-topo]"], ["as páginas", "[data-paginacao-topo]"]])
        t.certo(await t.aVista(`[data-barra-presa] :is(${sel})`), `${lista}: a barra presa não tem ${oque}`);
    }) },
    2: { confere: "Voltar ao topo aparece ao rolar e volta ao topo, nas duas listas", faz: nasDuas(async (t, lista) => {
      t.certo(!(await t.ha("button", "Voltar ao topo")), `${lista}: Voltar ao topo aparece sem rolar`);
      await rolarLista(t, lista);
      t.certo(await t.aVista("button", "Voltar ao topo"), `${lista}: ao rolar, não aparece Voltar ao topo`);
      await t.clicar("button", "Voltar ao topo");
      t.certo(await ate(t, () => t.aVista("main h1")), `${lista}: Voltar ao topo não volta ao alto`);
    }) },
    3: { confere: "Ao rolar, o cabeçalho da tabela e as páginas ficam à mão", faz: nasDuas(async (t, lista) => {
      await rolarLista(t, lista, 1200);
      t.certo(await t.aVista("main thead th", "Resumo do lançamento"), `${lista}: o cabeçalho da tabela some ao rolar`);
      t.certo(await t.aVista("[data-barra-presa] [data-paginacao-topo]"), `${lista}: as páginas somem ao rolar`);
    }) },
    4: { confere: "As páginas ficam no alto da tabela, à direita, com setas e a faixa", faz: nasDuas(async (t, lista) => {
      const p = await t.caixa("[data-paginacao-topo]"), tab = await t.caixa("main table");
      t.certo(p.y < tab.y && p.x + p.width > tab.x + tab.width - 60, `${lista}: as páginas não estão no alto da tabela, à direita (${Math.round(p.x)}, ${Math.round(p.y)})`);
      const faixa = await t.texto("[data-topo-faixa]");
      t.certo(/^1 - \d+ de \d+$/.test(faixa), `${lista}: a faixa é "${faixa}"`);
      await t.clicar("[data-topo-proxima]");
      const f2 = await t.texto("[data-topo-faixa]"); t.certo(!f2.startsWith("1 -"), `${lista}: a seta não muda de página (${f2})`);
    }) },
    5: { confere: "Um clique na faixa abre a lista de páginas, e o clique na página vai para ela", faz: nasDuas(async (t, lista) => {
      const [, ate, total] = (await t.texto("[data-topo-faixa]")).match(/- (\d+) de (\d+)/).map(Number);
      const itens = await t.menu("[data-topo-faixa]");
      t.ordem(itens, [`1 - ${ate}`, new RegExp(`^${ate + 1} - `)], `${lista}, a lista de páginas`);
      await escolher(t, itens[1]);
      t.igual(await t.texto("[data-topo-faixa]"), `${ate + 1} - ${Math.min(total, 2 * ate)} de ${total}`, `${lista}, depois do clique`);
    }) },
    6: { confere: "O ⊕ das colunas fica no fim do cabeçalho da tabela e abre Personalizar colunas", faz: nasDuas(async (t, lista) => {
      const ths = t.achar("main thead tr").first().locator("th");
      t.certo(await ths.last().locator("button").count(), `${lista}: não há botão no fim do cabeçalho`);
      await colunasDoMais(t);
      await t.temTexto(/Personalizar colunas \d+\/\d+ colunas selecionadas/, "[data-menu-colunas]");
      t.certo(!(await t.ha("main button", /^Colunas$/)), `${lista}: há outro botão Colunas fora do cabeçalho`);
    }) },
    7: { confere: "Ícones ao lado de Ações: anexo, boleto e cobrança lida", aberta: "espera decisão do Edione: o Frivo mostra o envio da cobrança, não a leitura; guardar a leitura pede coluna nova no banco", faz: async (t) => {
      for (const [q, icone] of [["Laudo de vazão da coifa", "[data-clipe-anexo]"], ["Manutenção da ilha", "[aria-label='Boleto emitido']"], ["Reparo da evaporadora", "[aria-label^='Cobrança enviada em']"]]) {
        await abrir(t, RECEBER, q);
        const cel = (await linha(t, q)).locator("td[data-celula=acoes]");
        t.certo(await cel.locator(icone).filter({ visible: true }).count(), `"${q}" não tem o ícone ${icone} ao lado de Ações: ${await cel.innerHTML().then((h) => (h.match(/aria-label="[^"]+"/g) ?? []).join(", "))}`);
      }
      t.certo(await t.ha("td[data-celula=acoes] [aria-label*='cobrança lida' i]"), "a cobrança enviada mostra a data do envio, sem dizer se o cliente leu");
    } },
    8: { confere: "O clipe da conta com anexo abre o arquivo, nas duas listas", faz: nasDuas(async (t, lista) => {
      const clipe = t.achar("[data-clipe-anexo]").first();
      t.certo(await clipe.count(), `${lista}: a conta com anexo não mostra o clipe`);
      const [aba] = await Promise.all([t.ctx.waitForEvent("page", { timeout: 6000 }), clipe.click()]);
      const href = await clipe.getAttribute("href"), r = await t.pg.request.get(new URL(href, t.pg.url()).href);
      await aba.close();
      t.certo(r.ok() && /pdf/.test(r.headers()["content-type"] ?? ""), `${lista}: o clipe abre ${href} e a resposta é ${r.status()} ${r.headers()["content-type"]}`);
    }, { receber: "Laudo de vazão da coifa", pagar: "Aluguel do andaime" }) },
    9: { confere: "A conta que se repete tem o ícone de repetição antes do resumo", faz: nasDuas(async (t, lista) => {
      const l = t.achar("tbody tr[data-linha]").first();
      const ic = await l.locator("svg[aria-label^='Lançamento que se repete']").first().boundingBox().catch(() => null);
      t.certo(ic, `${lista}: a conta que se repete não tem o ícone`);
      const tx = await l.locator("[data-abrir-detalhes] .truncate").first().boundingBox();
      t.certo(ic.x < tx.x && Math.abs(ic.y - tx.y) < 12, `${lista}: o ícone não está antes do resumo`);
    }, { receber: "Climatizador locado", pagar: "Rastreador da frota" }) },
    10: { confere: "A conta com rateio mostra 2 categorias", faz: nasDuas(async (t, lista, lado) => {
      const e = await t.textos("tbody tr[data-linha] [data-categoria], tbody tr[data-linha] [data-celula=resumo]");
      t.certo(e.some((x) => /2 categorias/.test(x)), `${lista}: a etiqueta é ${JSON.stringify(e)}`);
    }, { receber: "Reforma da sala de máquinas", pagar: "Compra para duas frentes" }) },
    11: { confere: "A vencida tem barra vermelha à esquerda, linha sem fundo rosado e situação Em aberto", faz: nasDuas(async (t, lista) => {
      const l = await linha(t, /venceu há/);
      const e = await l.evaluate((r) => ({ sombra: getComputedStyle(r.querySelector("td")).boxShadow, fundo: getComputedStyle(r).backgroundColor, situacao: r.querySelector("[data-celula=situacao]").innerText.trim() }));
      const [r, g, b] = (e.sombra.match(/rgb\((\d+), (\d+), (\d+)\) 3px 0px 0px/) ?? []).slice(1).map(Number);
      t.certo(r > 120 && r > g * 2 && r > b * 2, `${lista}: não há barra vermelha à esquerda (${e.sombra})`);
      t.certo(/, 0\)/.test(e.fundo) || cinza(e.fundo), `${lista}: a linha tem fundo ${e.fundo}`);
      t.igual(e.situacao, "Em aberto", `${lista}, situação`);
    }, { receber: "Troca de compressor", pagar: "Locação da plataforma" }) },
    12: { confere: "Recebido e Pago têm o ✓ ao lado do nome", faz: nasDuas(async (t, lista, lado) => {
      const s = (await linha(t, lado === "receber" ? "Recebido" : "Pago")).locator("[data-situacao]").first();
      t.certo(await s.locator("svg").count(), `${lista}: a etiqueta "${await s.innerText()}" não tem o ✓`);
    }, { receber: "Higienização de split", pagar: "Lavagem do veículo" }) },
    13: { confere: "Nada de rolagem para o lado nas listas, com o menu lateral fechado", decisao: "decisão do Edione de 22/12: sem rolagem para o lado", faz: nasDuas(async (t, lista) => {
      const sobra = await t.pg.evaluate(() => Math.max(...[...document.querySelectorAll("main, main *")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => e.scrollWidth - e.clientWidth), 0));
      t.certo(sobra <= 1, `${lista}: rola ${sobra}px para o lado`);
    }) },
    14: { confere: "Sem resultado: desenho, a frase do guia de linguagem (telas-sem-dado.md) e Limpar filtros", faz: nasDuas(async (t, lista) => {
      await t.temTexto(/Nenhum resultado (encontrado|para “zzzz nada”)/); await t.temTexto(/limpar filtros/i);
      const tem = await t.pg.evaluate(() => { const e = [...document.querySelectorAll("main *")].filter((x) => x.children.length < 3 && /Nenhum resultado (encontrado|para “)/.test(x.innerText ?? "") && x.getBoundingClientRect().width).at(-1); return !!e?.closest("div")?.parentElement?.querySelector("svg, img"); });
      t.certo(tem, `${lista}: a lista vazia não tem desenho`);
      t.certo(!(await t.ha("main table")), `${lista}: a tabela segue na tela sem resultado`);
    }, { receber: "zzzz nada", pagar: "zzzz nada" }) },
    15: { confere: "A pesquisa roda no Enter ou no clique da lupa, não ao digitar", faz: nasDuas(async (t, lista) => {
      const antes = await t.texto("[data-topo-faixa]");
      await t.pg.locator("[data-busca]").first().pressSequentially("Locação", { delay: 20 }); await t.pg.waitForTimeout(900);
      t.igual(await t.texto("[data-topo-faixa]"), antes, `${lista}: pesquisou ao digitar`);
      await t.pg.keyboard.press("Enter");
      t.certo(await ate(t, async () => (await t.texto("[data-topo-faixa]")) !== antes, 10000), `${lista}: o Enter não pesquisa`); await t.pronta(300);
      await t.pg.locator("[data-busca]").first().fill(""); await t.clicar("[data-barra-filtros] button[aria-label='Pesquisar']");
      await ate(t, async () => (await t.texto("[data-topo-faixa]")) === antes, 10000); t.igual(await t.texto("[data-topo-faixa]"), antes, `${lista}, a lupa com o campo vazio`);
    }) },
    16: { confere: "Os botões do topo ficam à direita, com Faturar o mês antes de Nova receita", decisao: "decisão do Edione de 23/12: os botões do topo ficam à direita", faz: async (t) => {
      t.ordem(await t.textos("[data-topo-botoes] :is(a, button)"), ["Faturar o mês", "Nova receita", "Relatórios", "Importar", "Exportar", "Imprimir"], "os botões do topo");
      const b = await t.caixa("[data-topo-botoes]"); t.certo(b.x > 500, `os botões do topo começam em ${Math.round(b.x)}px`);
    } },
    17: { confere: "Preencher com a ajuda da IA é o primeiro item de Nova receita (com o módulo ligado)", faz: async (t) => {
      // o módulo Frivo IA nasce desligado na empresa de teste: a página chega dizendo que ele está ligado
      await t.pg.route((u) => u.pathname === "/financeiro/contas-receber", async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace(/,\\?"frivoIa\\?"|\\?"frivoIa\\?",/g, "") }); });
      await abrir(t, RECEBER);
      const itens = await t.menu("[data-topo-lista] button", "Nova receita");
      t.certo(/Preencher com a ajuda da IA/.test(itens[0]), `o primeiro item é "${itens[0]}": ${itens.join(", ")}`);
      t.ordem(itens, ["Receita de serviço", "Receita de produto", "Receita diversa"], "Nova receita");
    } },
    18: { confere: "Receita de serviço leva às ordens de serviço a faturar", decisao: "decisão do Edione de 09/12, pergunta 9", faz: async (t) => {
      await t.menu("[data-topo-lista] button", "Nova receita"); await escolher(t, "Receita de serviço");
      t.certo(/faturar|servicos/.test(t.rota()), `Receita de serviço leva a ${t.rota()}`);
    } },
    19: { confere: "Enviar cobrança é um item só, e a janela escolhe WhatsApp ou e-mail", faz: async (t) => {
      const itens = await acoes(t, RECEBER, "Limpeza dos dutos");
      t.igual(itens.filter((x) => /cobran/i.test(x) && /enviar|whats|mail/i.test(x)), ["Enviar cobrança"], "os itens de envio");
      await escolher(t, "Enviar cobrança");
      const j = await t.texto("[role=dialog]"); t.certo(/WhatsApp/.test(j) && /E-?mail/i.test(j), `a janela de Enviar cobrança não oferece os dois caminhos: ${j.slice(0, 200)}`);
    } },
    20: { confere: "Download do boleto e Cancelar cobrança aparecem sempre, apagados com o motivo quando não servem", faz: async (t) => {
      const apagado = async (nome) => { const i = t.achar("[role=menuitem]", nome).first(); return { apagado: (await i.isDisabled()) || (await i.getAttribute("aria-disabled")) === "true", motivo: await i.evaluate((e) => e.title || e.closest("[title]")?.title || e.getAttribute("aria-label") || e.innerText) }; };
      t.ordem(await acoes(t, RECEBER, "Limpeza dos dutos"), ["Download do boleto", "Enviar cobrança", "Cancelar cobrança"], "sem boleto");
      const d = await apagado("Download do boleto"); t.certo(d.apagado && d.motivo.length > 20, `sem boleto, Download do boleto não está apagado com o motivo: ${JSON.stringify(d)}`);
      t.ordem(await acoes(t, RECEBER, "Higienização de split, sala 1"), ["Download do boleto", "Cancelar cobrança"], "recebida");
      const c = await apagado("Cancelar cobrança"); t.certo(c.apagado && c.motivo.length > 20, `na recebida, Cancelar cobrança não está apagado com o motivo: ${JSON.stringify(c)}`);
      await acoes(t, RECEBER, "Manutenção da ilha"); t.certo(!(await apagado("Download do boleto")).apagado, "com boleto emitido, Download do boleto segue apagado");
    } },
    21: { confere: "Clonar lançamento abre a Nova receita preenchida", faz: async (t) => {
      t.certo((await acoes(t, RECEBER, "Troca de compressor")).includes("Clonar lançamento"), "o menu não tem Clonar lançamento");
      await escolher(t, "Clonar lançamento"); await t.pronta(500);
      t.certo(/contas-receber\/nova/.test(t.rota()), `Clonar lançamento leva a ${t.rota()}`);
      const v = await t.pg.locator("input").evaluateAll((l) => l.map((e) => e.value)); t.certo(v.some((x) => /Troca de compressor/.test(x)) && v.some((x) => /1\.280,00/.test(x)), `a cópia não vem preenchida: ${v.filter(Boolean).join(" | ")}`);
    } },
    22: { confere: "O menu Ações não tem ícones, e todos os itens têm a mesma cor", faz: async (t) => {
      await acoes(t, RECEBER, "Troca de compressor");
      const l = await t.achar("[role=menuitem]").evaluateAll((l) => l.map((e) => ({ n: e.innerText.trim(), svg: !!e.querySelector("svg"), cor: getComputedStyle(e).color, op: getComputedStyle(e).opacity, ap: e.disabled || e.getAttribute("aria-disabled") === "true" })));
      const icone = l.filter((x) => x.svg && !x.ap).map((x) => x.n); t.igual(icone, [], "itens com ícone");
      t.igual([...new Set(l.filter((x) => !x.ap).map((x) => x.cor))].length, 1, "cores dos itens acesos");
    } },
    23: { confere: "O menu tem só as ações da parcela, na ordem do Conta Azul", faz: async (t) => {
      t.igual(await acoes(t, RECEBER, "Troca de compressor"), ["Acessar cobrança", "Download do boleto", "Enviar cobrança", "Cancelar cobrança", "Informar recebimento", "Editar lançamento", "Marcar como perda", "Ver detalhes do lançamento", "Clonar lançamento", "Excluir lançamento", "Renegociar"], "Ações da vencida");
      t.igual(await acoes(t, RECEBER, "Câmara de resfriamento"), ["Acessar cobrança", "Download do boleto", "Enviar cobrança", "Cancelar cobrança", "Informar recebimento", "Editar parcela", "Marcar como perda", "Ver detalhes da parcela", "Ver detalhes do lançamento", "Clonar lançamento", "Excluir lançamento parcelado", "Renegociar"], "Ações da parcela");
    } },
    24: viraColuna("Nota fiscal"), 25: viraColuna("Cliente"), 26: viraColuna("Descrição"), 27: viraColuna("Origem do lançamento"), 28: viraColuna("Recorrência"), 29: viraColuna("Código de referência"),
    30: { confere: "A faixa de seleção tem só Renegociar e Ações em lote", faz: async (t) => {
      const botoes = () => t.textos("[data-barra-selecao] button");
      t.igual(await botoes(), ["Renegociar", "Ações em lote"], "sem marcar"); await t.temTexto("0 registros selecionados", "[data-barra-selecao]");
      await marcar(t, "Clínica Vitta");
      t.igual(await botoes(), ["Renegociar", "Ações em lote"], "com 1 marcada"); await t.temTexto("1 registro selecionado", "[data-barra-selecao]");
    } },
    667: { confere: "Rótulo e valor centralizados em cada quadro da faixa de totais", faz: nasDuas(async (t, lista) => {
      const l = await t.achar("[data-card-rotulo], [data-card-valor]").evaluateAll((l) => l.map((e) => getComputedStyle(e).textAlign));
      t.certo(l.length >= 10 && l.every((x) => x === "center"), `${lista}: alinhamento ${[...new Set(l)]} em ${l.length} textos`);
    }) },
    668: { confere: "O quadro marcado tem só a barra na cor do valor em cima; o fundo não muda", faz: nasDuas(async (t, lista) => {
      await t.clicar("[data-card-rotulo]", "Vencidos (R$)"); await t.pg.mouse.move(860, 895); await t.pg.waitForTimeout(400); // longe do quadro: com o mouse em cima o fundo muda
      const m = await t.pg.evaluate(() => { const b = document.querySelector("[data-quadro-marcado]"), q = b?.closest("button"); const outro = [...document.querySelectorAll("[data-card-rotulo]")].map((e) => e.closest("button")).find((x) => x && x !== q); const f = (e) => getComputedStyle(e).backgroundColor; return b && { rotulo: q.innerText, barra: f(b), valor: getComputedStyle(q.querySelector("[data-card-valor]")).color, alto: b.getBoundingClientRect().y - q.getBoundingClientRect().y, fundo: f(q), outro: f(outro), borda: getComputedStyle(q).boxShadow }; });
      t.certo(m && /Vencidos/.test(m.rotulo), `${lista}: o clique em Vencidos não marca o quadro`);
      t.igual([m.barra, m.fundo, Math.abs(m.alto) < 2, /none|0px 0px 0px 0px/.test(m.borda)], [m.valor, m.outro, true, true], `${lista}: cor da barra, fundo, barra no alto, sem contorno`);
    }) },
    669: { confere: "A lista abre com Total do período marcado", faz: nasDuas(async (t, lista) => {
      t.igual((await t.textos("button:has([data-quadro-marcado]) [data-card-rotulo]")), ["Total do período (R$)"], `${lista}, quadro marcado ao abrir`);
    }) },
    671: { confere: "Cada quadro da faixa tem só o rótulo e o valor", faz: nasDuas(async (t, lista) => {
      const l = await t.pg.evaluate(() => [...document.querySelectorAll("[data-card-rotulo]")].map((e) => e.closest("button").innerText.trim().split(/\n+/)));
      t.certo(l.length >= 5 && l.every((x) => x.length === 2), `${lista}: ${JSON.stringify(l.find((x) => x.length !== 2) ?? l)}`);
    }) },
    672: { confere: "O valor do Total do período fica azul (a cor de destaque)", faz: nasDuas(async (t, lista) => {
      const c = await t.pg.evaluate(() => { const v = (r) => getComputedStyle([...document.querySelectorAll("[data-card-rotulo]")].find((e) => e.innerText.startsWith(r)).nextElementSibling).color; return [v("Total"), v("A vencer")]; });
      t.igual(c[0], c[1], `${lista}, a cor do Total e a do A vencer (destaque)`); t.certo(!cinza(c[0]), `${lista}: o Total é cinza ou preto (${c[0]})`);
    }) },
    676: { confere: "Pesquisar é um campo curto, com Conta e Mais filtros logo ao lado", faz: nasDuas(async (t, lista) => {
      const p = await t.caixa("[data-barra-filtros] [data-busca]"), conta = await t.caixa("[data-barra-filtros] button", "Selecionar todas"), mais = await t.caixa("[data-barra-filtros] button", "Mais filtros");
      t.certo(p.width <= 260, `${lista}: o campo tem ${Math.round(p.width)}px`);
      t.certo(conta.x - (p.x + p.width) < 90 && mais.x - (conta.x + conta.width) < 40, `${lista}: Conta e Mais filtros não estão logo ao lado (${Math.round(conta.x)}, ${Math.round(mais.x)})`);
    }) },
    678: { confere: "O campo diz Pesquisar, e o rótulo de cima, Pesquisar no período selecionado", faz: nasDuas(async (t, lista) => {
      t.igual(await t.achar("[data-barra-filtros] [data-busca]").first().getAttribute("placeholder"), "Pesquisar", `${lista}, texto do campo`);
      await t.temTexto("Pesquisar no período selecionado", "[data-barra-filtros]");
    }) },
    679: { confere: "Limpar filtros fica na linha de baixo, à esquerda, sob o período", faz: nasDuas(async (t, lista) => {
      const l = await t.caixa("[data-barra-filtros] button", "Limpar filtros"), p = await t.caixa("[data-barra-filtros] button[aria-label='Período anterior']");
      t.certo(l.y >= p.y + p.height - 2 && Math.abs(l.x - p.x) < 24, `${lista}: Limpar filtros está em ${Math.round(l.x)}, ${Math.round(l.y)} e o período em ${Math.round(p.x)}, ${Math.round(p.y)}`);
    }) },
    682: { confere: "Filtros, faixa, seleção e tabela num painel só, sem vão", faz: nasDuas(async (t, lista) => {
      const d = await t.pg.evaluate(() => {
        const els = ["[data-barra-filtros]", "[data-card-rotulo]", "[data-barra-selecao]", "main table"].map((s) => document.querySelector(s));
        const painel = (e) => { for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (parseFloat(s.borderRadius) >= 6 && parseFloat(s.borderTopWidth) && x.offsetWidth > 900) return x; } };
        const p = els.map((e) => e && painel(e)); return { faltam: els.filter((e) => !e).length, paineis: new Set(p).size, sem: p.filter((x) => !x).length, fundo: p[0] && getComputedStyle(p[0]).backgroundColor };
      });
      t.igual(d, { faltam: 0, paineis: 1, sem: 0, fundo: "rgb(255, 255, 255)" }, `${lista}, painéis em volta dos quatro blocos`);
    }) },
    683: { confere: "Títulos das colunas em letra normal", faz: nasDuas(async (t, lista) => {
      t.certo((await t.colunas()).includes("Resumo do lançamento"), `${lista}: as colunas são ${(await t.colunas()).join(", ")}`);
      const s = await t.achar("main thead th", "Resumo").first().evaluate((e) => [getComputedStyle(e).textTransform, parseFloat(getComputedStyle(e.querySelector("button, span") ?? e).fontSize)]);
      t.certo(s[0] === "none" && s[1] >= 12, `${lista}: ${s[0]}, ${s[1]}px`);
    }) },
    685: { confere: "ⓘ em Resumo do lançamento, Recebimento, Pagamento, Saldo e Origem do lançamento, nas quatro listas", faz: (async (t) => {
      for (const [lista, rota, quais] of [["Extrato", "/financeiro/extrato?periodo=todos", ["Resumo do lançamento", "Saldo (R$)"]], ["Competência", "/financeiro/competencia?periodo=todos", ["Origem do lançamento", "Resumo do lançamento"]]]) {
        await abrir(t, rota); t.ordem(await t.achar("main thead th").evaluateAll((l) => l.filter((e) => e.querySelector("[aria-label^=Ajuda]")).map((e) => e.innerText.replace(/\s+/g, " ").trim())), quais, `${lista}, colunas com ⓘ`);
      }
      await duas685(t);
    }) },
    688: { confere: "A etiqueta da categoria é cinza em todas as linhas", faz: nasDuas(async (t, lista) => {
      const l = await t.achar("tbody [data-celula=resumo] [data-categoria]").evaluateAll((l) => [...new Set(l.map((e) => `${getComputedStyle(e).backgroundColor} ${getComputedStyle(e).color}`))]);
      t.certo(l.length === 1, `${lista}: ${l.length} cores de etiqueta (${l.slice(0, 3).join("; ")})`);
      const [fundo, texto] = l[0].match(/rgba?\([^)]+\)/g); t.certo(cinza(fundo) && cinza(texto), `${lista}: a etiqueta é ${l[0]}`);
    }) },
    714: { confere: "Editar, Ver detalhes, Clonar e Excluir lançamento com os mesmos nomes nas duas listas", faz: async (t) => {
      t.ordem(await acoes(t, RECEBER, "Troca de compressor"), DO_CA.receber, "Contas a receber");
      t.ordem(await acoes(t, PAGAR, "Locação da plataforma"), DO_CA.pagar, "Contas a pagar"); // o Excluir de lá é Cancelar, por decisão (linha 33)
    } },
  },
}, {
  id: "contas-a-pagar", nome: "Contas a pagar (lista)", rota: PAGAR,
  retrato: {
    rota: `${PAGAR}&fornecedor=Locadora%20Rota%20Livre`, antes: chegou("tbody tr[data-linha], main input[type=checkbox]"),
    menus: [["Relatórios", "[data-topo-lista] button, main button", "Relatórios"], ["Importar", "main button", "Importar"], ["Mais filtros", "button", "Mais filtros"], ["Colunas (⊕)", "thead button[aria-label*='olunas']"], ["Ações da linha", "tbody button", /^Ações$/]],
    cliques: [["Nova despesa", "main a", "Nova despesa"], ["Primeira linha", "tbody tr [data-abrir-detalhes]"]],
    volta: { antes: (t) => pesquisar(t, "Aluguel"), abrir: (t) => t.clicar("tbody tr [data-abrir-detalhes]") },
    celular: { menus: [["Mais opções", "main button[aria-label='Mais opções']"]], cliques: [["Nova despesa", "main a", "Nova despesa"]], volta: undefined },
  },
  linhas: {
    31: { confere: "Clonar lançamento abre a Nova despesa preenchida", faz: async (t) => {
      t.certo((await acoes(t, PAGAR, "Locação da plataforma")).includes("Clonar lançamento"), "o menu não tem Clonar lançamento");
      await escolher(t, "Clonar lançamento"); await t.pronta(500);
      const v = await t.pg.locator("input").evaluateAll((l) => l.map((e) => e.value)); t.certo(/contas-pagar\/nova/.test(t.rota()) && v.some((x) => /plataforma elevatória/.test(x)), `leva a ${t.rota()} com ${v.filter(Boolean).join(" | ")}`);
    } },
    32: { confere: "A parcela tem Editar parcela, e abre com esse nome", faz: async (t) => {
      await t.ir(`${PAGAR}&fornecedor=${encodeURIComponent("Financiamento do furgão")}&ordem=vencimento&dir=desc`);
      const itens = await t.menu((await linha(t, "30/30")).locator("button[data-acao=menu]"));
      t.certo(itens.includes("Editar parcela") && !itens.includes("Editar lançamento"), `o menu da parcela tem ${itens.join(", ")}`);
      await escolher(t, "Editar parcela"); t.certo(await ate(t, async () => /^Editar parcela/.test(await t.janela()), 10000), `abre "${await t.janela()}"`);
    } },
    33: { confere: "No pagar, a ação é Cancelar lançamento", decisao: "decisão do Edione, docs/contas-pagar/proposta.md, pergunta 8", faz: async (t) => {
      const i = await acoes(t, PAGAR, "Locação da plataforma"); t.certo(i.includes("Cancelar lançamento") && !i.some((x) => /^Excluir/.test(x)), `o menu tem ${i.join(", ")}`);
    } },
    34: { confere: "O ⊕ oferece Nota fiscal, Fornecedor, Descrição, Origem do lançamento, Recorrência e Código de referência", faz: async (t) => {
      const l = await colunasDoMais(t), falta = ["Nota fiscal", "Fornecedor", "Descrição", "Origem do lançamento", "Recorrência", "Código de referência"].filter((x) => !l.includes(x));
      t.igual(falta, [], "colunas que faltam no ⊕");
    } },
  },
}, {
  id: "mais-filtros-receber-pagar", nome: "Mais filtros (receber e pagar)", rota: RECEBER,
  linhas: {
    42: { confere: "O filtro escolhido vira etiqueta em Mais filtros selecionados, e o × tira", faz: nasDuas(async (t, lista) => {
      const antes = await t.texto("[data-topo-faixa]");
      await t.menu("[data-barra-filtros] button", "Mais filtros"); await escolher(t, "Recorrência");
      await t.pg.locator("select[data-filtro=recorrencia]").selectOption("SIM"); await t.pronta(500);
      await t.temTexto(/Mais filtros selecionados/); const filtrada = await t.texto("[data-topo-faixa]"); t.certo(filtrada !== antes, `${lista}: o filtro não muda a lista`);
      const etiqueta = t.achar("main span, main div", /^Recorrência: Sim$/).last(); t.certo(await etiqueta.count(), `${lista}: não há a etiqueta "Recorrência: Sim"`);
      const perto = etiqueta.locator("xpath=ancestor-or-self::*[.//button][1]").locator("button").last(); await perto.click(); // o texto da etiqueta também é botão (abre o campo); o × é o último
      await ate(t, async () => (await t.texto("[data-topo-faixa]")) === antes, 10000); t.igual(await t.texto("[data-topo-faixa]"), antes, `${lista}, depois do ×`);
    }) },
    43: { confere: "Depois de Data de cadastro, a lista segue com os filtros a mais do Frivo", decisao: "decisão do Edione (auditoria de 22/12): o que o Frivo tem a mais fica", faz: async (t) => {
      const i = await t.menu("[data-barra-filtros] button", "Mais filtros");
      t.igual(i, ["Cliente", "Categoria", "Centro de custo", "Data do lançamento", "Forma de recebimento", "Origem do lançamento", "Previsão de recebimento", "Recebimento", "Recorrência", "Situação", "Valor da parcela", "Data de cadastro", "Aviso ao cliente", "Boleto", "Mostrar cancelados"], "Mais filtros");
    } },
  },
}].map(cadaUmaAbre);
