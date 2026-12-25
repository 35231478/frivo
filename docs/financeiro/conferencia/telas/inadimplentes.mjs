// Inadimplentes: o menu, o alto, as abas, os blocos por cliente e as ações de cada conta. Dados de sementes/a.ts.
import { RECEBER, abrir, ate, linha, cadaUmaAbre } from "./receber-pagar.mjs";
export const INADIMPLENTES = "/financeiro/relatorios/inadimplentes";
const bloco = (t, nome) => t.pg.locator("tbody[data-grupo-cliente]").filter({ hasText: nome }).first();
const parcela = (t, texto) => t.achar("tr[data-parcela-vencida]", texto).first();
/** Passa o mouse na faixa do menu lateral, que abre com os nomes */
export async function menuLateral(t) {
  // antes de a página acordar o mouse parado não conta: sai e entra de novo
  t.certo(await ate(t, async () => { if (await t.ha("[data-menu-lateral] a", /Contas a receber/)) return true; await t.pg.mouse.move(600, 420); await t.pg.mouse.move(40, 420, { steps: 3 }); await t.pg.waitForTimeout(600); return t.ha("[data-menu-lateral] a", /Contas a receber/); }, 12000), "o menu lateral não abre"); await t.pg.waitForTimeout(250); }

export default [{
  id: "inadimplentes", nome: "Inadimplentes", rota: INADIMPLENTES,
  retrato: {
    menus: [["Relatórios", "[data-relatorios]"], ["Ações da conta", "[data-acoes-parcela]"], ["Ações do cliente", "[data-acoes-cliente]"]],
    cliques: [["Configurar cobranças", "[data-configurar-cobrancas]"], ["Histórico da conta", "[data-historico-parcela]"], ["Aba Em andamento", "[data-aba=andamento]"], ["Aba Resolvidas", "[data-aba=resolvidas]"], ["Extrato", "[data-abrir-extrato]"]],
    celular: { menus: [["Ações da conta", "[data-acoes-parcela-cartao]"], ["Ações do cliente", "[data-acoes-cliente-cartao]"]], cliques: [["Mais ações", "[data-mais-do-relatorio]"], ["Aba Em andamento", "[data-aba=andamento]"], ["Aba Resolvidas", "[data-aba=resolvidas]"]] },
  },
  linhas: {
    86: { confere: "Inadimplentes é item do menu Financeiro", rota: null, faz: async (t) => {
      await abrir(t, RECEBER); await menuLateral(t); t.certo(await t.ha("[data-menu-lateral] a", /^\s*Inadimplentes\s*$/), `o menu lateral não tem Inadimplentes: ${(await t.textos("[data-menu-lateral] a")).join(", ")}`);
      await t.clicar("[data-menu-lateral] a", /^\s*Inadimplentes\s*$/); t.certo(await ate(t, async () => t.rota().startsWith(INADIMPLENTES), 10000), `o item leva a ${t.rota()}`);
    } },
    87: { confere: "O título é Inadimplentes", faz: async (t) => { t.igual(await t.texto("main h1"), "Inadimplentes", "título"); } },
    88: { confere: "O topo tem Extrato, Relatórios e Configurar cobranças, e os três abrem", faz: async (t) => {
      t.ordem(await t.textos("[data-botoes-inadimplentes] :is(a, button)"), ["Extrato", "Relatórios", "Configurar cobranças"], "botões do topo");
      const itens = await t.menu("[data-relatorios]"); t.certo(itens.length > 0, "Relatórios abre vazio"); await t.esc();
      await t.clicar("[data-configurar-cobrancas]"); t.certo(!!(await t.janela()), "Configurar cobranças não abre nada"); await t.esc();
      await t.clicar("[data-abrir-extrato]"); t.certo(await ate(t, async () => t.rota().startsWith("/financeiro/extrato"), 10000), `Extrato leva a ${t.rota()}`);
    } },
    89: { confere: "Configurar cobranças abre a gaveta com multa e juros do boleto e do Pix", decisao: "Proposta da sessão, com o Edione: a gaveta tem multa e juros do boleto e do Pix; o link de pagamento pede intermediador de cartão", faz: async (t) => {
      await t.clicar("[data-configurar-cobrancas]"); t.igual(await t.janela(), "Multa e juros", "gaveta"); t.certo(await ate(t, async () => /Boleto/.test(await t.texto("[role=dialog]")), 8000), "a gaveta não fala do boleto");
      const s = await t.texto("[role=dialog]"); for (const re of [/Boleto/i, /Pix/i, /multa/i, /juros/i]) t.certo(re.test(s), `a gaveta não tem ${re.source}: ${s.slice(0, 250)}`);
    } },
    90: { confere: "Um bloco por cliente, já aberto, com as contas à vista", faz: async (t) => {
      const n = await t.quantos("tbody[data-grupo-cliente]"), cs = await t.pg.locator("tbody[data-grupo-cliente]").evaluateAll((l) => l.map((b) => b.querySelectorAll("tr[data-parcela-vencida]").length));
      t.certo(n >= 2 && cs.every((x) => x > 0), `há ${n} blocos, com ${cs.join(", ")} contas à vista`);
      const s = await bloco(t, "Padaria Grão Dourado").innerText(); for (const x of ["Troca de compressor", "Limpeza dos dutos", "Total:"]) t.certo(s.includes(x), `o bloco do cliente não mostra ${x}`);
      await bloco(t, "Padaria Grão Dourado").locator("[data-abrir-cliente]").click(); await t.pg.waitForTimeout(300); t.certo(!(await parcela(t, "Troca de compressor").count()), "a seta não recolhe o bloco");
    } },
    91: { confere: "Marca contas do cliente e renegocia só as marcadas", faz: async (t) => {
      await parcela(t, "Limpeza dos dutos").locator("input[type=checkbox]").check(); await t.pg.waitForTimeout(200);
      await bloco(t, "Padaria Grão Dourado").locator("tr[data-selecao-cliente] button", { hasText: "Renegociar" }).click(); t.certo(await ate(t, () => t.ha("[data-renegociar] [data-renegociavel]"), 10000), `Renegociar abre "${await t.janela()}"`);
      const m = await t.textos("[data-renegociavel]:has(:checked)"); t.certo(m.length === 1 && /Limpeza dos dutos/.test(m[0]), `abre com ${m.length} marcada(s): ${m.join(" | ")}`);
    } },
    92: { confere: "Cada conta tem o botão Ações, com o nome", faz: async (t) => {
      const n = await t.quantos("tr[data-parcela-vencida]"), b = await t.textos("tr[data-parcela-vencida] button[data-acoes-parcela]"); t.certo(n > 0 && b.length === n && b.every((x) => x === "Ações"), `${n} contas e os botões ${[...new Set(b)].join(", ") || "sem texto"} (${b.length})`);
    } },
    93: { confere: "Enviar lembrete e Renegociar ficam no Ações de cada conta", faz: async (t) => {
      const itens = await t.menu(parcela(t, "Troca de compressor").locator("[data-acoes-parcela]")); t.ordem(itens, [/^Enviar lembrete/, /^Renegociar/], "Ações da conta");
      await t.clicar("[role=menuitem]", /^\s*Enviar lembrete/); t.certo(/^Enviar lembrete/.test(await t.janela()), `Enviar lembrete abre "${await t.janela()}"`);
      await t.temTexto(/Troca de compressor|CR-7001/, "[role=dialog]");
    } },
    94: { confere: "Um ícone na linha abre o histórico da cobrança", faz: async (t) => {
      const b = parcela(t, "Troca de compressor").locator("[data-historico-parcela]"); t.certo(await b.count() && await b.locator("svg").count(), "a linha não tem o ícone do histórico");
      await t.clicar(b); t.certo((await t.janela()).startsWith("Histórico de cobranças"), `o ícone abre "${await t.janela()}"`);
    } },
    95: { confere: "O alto chama para recuperar os atrasados, com o total à direita e sem cartões", faz: async (t) => {
      const [h, n] = [await t.caixa("[data-resumo-inadimplentes] h2", /Recuperar? ?.*lançamentos atrasados/), await t.caixa('[data-numero="total"]')];
      t.certo(n.x > h.x + 400 && Math.abs(n.y - h.y) < 50 && n.x + n.width > t.largura - 120, `a chamada está em ${Math.round(h.x)} e o total em ${Math.round(n.x)}`);
      await t.temTexto(/Total em aberto R\$/, '[data-numero="total"]'); t.igual(await t.quantos("main [data-card-rotulo]"), 0, "cartões no alto");
    } },
    96: { confere: "A pesquisa fica à direita, na linha das abas, e procura pelo cliente", faz: async (t) => {
      const [a, b] = [await t.caixa("[data-abas-inadimplentes]"), await t.caixa("[data-busca-inadimplentes]")]; t.certo(b.x > a.x + a.width && Math.abs(b.y - a.y) < 30 && b.x + b.width > t.largura - 60, `abas em (${Math.round(a.x)}, ${Math.round(a.y)}) e pesquisa em (${Math.round(b.x)}, ${Math.round(b.y)})`);
      await t.pg.fill("[data-busca-inadimplentes]", "Clínica Vale Verde"); t.certo(await ate(t, async () => (await t.quantos("tbody[data-grupo-cliente]")) === 1), `pesquisar o cliente deixa ${await t.quantos("tbody[data-grupo-cliente]")} blocos`);
      t.certo(/Clínica Vale Verde/.test(await t.texto("tbody[data-grupo-cliente]")), "a pesquisa mostra outro cliente");
    } },
    97: { confere: "O número de cada aba fica numa etiqueta colorida: vermelha, laranja e verde", faz: async (t) => {
      const e = await t.achar("[data-numero-aba]").evaluateAll((l) => l.map((x) => ({ texto: x.innerText.trim(), fundo: getComputedStyle(x).backgroundColor, raio: parseFloat(getComputedStyle(x).borderRadius) })));
      t.igual(e.length, 3, "etiquetas"); t.certo(e.every((x) => /^\d+$/.test(x.texto) && x.raio > 6), `os números são ${e.map((x) => x.texto).join(", ")}`);
      t.igual(new Set(e.map((x) => x.fundo)).size, 3, `cores diferentes (${e.map((x) => x.fundo).join(", ")})`);
      const m = (await t.textos("[data-abas-inadimplentes] button")).map((x) => x.replace(/\s*\d+$/, "")); t.igual(m, ["Atrasadas", "Em andamento", "Resolvidas"], "abas");
    } },
    729: { confere: "O nome é Inadimplentes em todo lugar: menu lateral, Relatórios da lista e a própria tela", rota: null, faz: async (t) => {
      await abrir(t, RECEBER); const itens = await t.menu("button[data-relatorios]"), i = itens.find((x) => /inadimpl/i.test(x)); t.igual(i, "Inadimplentes", "item do menu Relatórios de Contas a receber");
      await t.clicar("[role=menuitem]", /nadimpl/); t.certo(await ate(t, async () => t.rota().startsWith(INADIMPLENTES), 10000), `o item leva a ${t.rota()}`); t.igual(await t.texto("main h1"), "Inadimplentes", "título da tela");
      await abrir(t, "/financeiro/relatorios"); await t.clicar("main button", /^\s*Análise financeira/); await ate(t, () => t.ha("main :is(a, button)", /inadimpl/i)); await t.semTexto(/Análise de inadimplentes/i); const cartoes = (await t.textos("main :is(a, h2, h3, button)")).filter((x) => /inadimpl/i.test(x)); t.certo(cartoes.length, "a página Relatórios não tem Inadimplentes"); for (const c of cartoes) t.certo(/^Inadimplentes\b/.test(c), `na página Relatórios o nome é "${c}"`);
    } },
  },
}].map(cadaUmaAbre);
