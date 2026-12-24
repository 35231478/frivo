// O que vale em todas as telas: Descartar edições?, a confirmação, o aviso de salvar, o Novo do topo, os Favoritos do menu e a seleção da competência.
import { RECEBER, PAGAR, abrir, abrirPelaLinha, ate, cadaUmaAbre } from "./receber-pagar.mjs";
import { INADIMPLENTES, menuLateral } from "./inadimplentes.mjs";
import { CONTAS } from "./contas-lista.mjs";
/** Formulários de áreas diferentes: a rota e o campo que se escreve */
const FORMULARIOS = [["Novo cliente", "/clientes/novo"], ["Novo orçamento", "/orcamentos/novo"], ["Novo contrato", "/contratos/novo"], ["Nova ordem de serviço", "/ordens/nova"], ["Novo colaborador", "/colaboradores/novo"], ["Nova receita", "/financeiro/contas-receber/nova"]];
async function sujar(t) { const c = t.pg.locator(":is(main, [role=dialog]) :is(input[type=text], input:not([type]), textarea):not([readonly]):not([disabled]):not([role=combobox]):not([type=search])").filter({ visible: true }).first(); await c.click(); await c.fill("Conferência"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(250); }
/** Provoca Descartar edições? na Nova receita */
async function pedirDescarte(t) { await abrir(t, "/financeiro/contas-receber/nova"); await t.pg.getByLabel(/^Descrição/).first().fill("Texto"); await t.pg.waitForTimeout(200); await t.esc(); t.certo(await ate(t, () => t.ha("[data-confirmar-nao]")), "o Esc com texto digitado não pergunta nada"); }
const CAIXA = "[data-confirmacao] > .relative, [role=dialog]:has([data-confirmar-sim]) > .relative";

export default [{
  id: "avisos-e-confirmacoes", nome: "Avisos e confirmações (todas as telas)", rota: null,
  linhas: {
    99: { confere: "Descartar edições? tem o mesmo texto e os mesmos botões em seis formulários de áreas diferentes", faz: async (t) => {
      const v = []; for (const [nome, rota] of FORMULARIOS) {
        await abrir(t, rota); await sujar(t); await t.pg.evaluate(() => history.length); await t.esc();
        if (!(await ate(t, () => t.ha("[data-confirmar-nao]"), 1200))) await t.achar(":is(main, [role=dialog], footer) :is(button, a)", /^\s*(Cancelar|Voltar)\s*$/).last().click({ noWaitAfter: true, timeout: 4000 }).catch(() => {});
        t.certo(await ate(t, () => t.ha("[data-confirmar-nao]"), 4000), `${nome}: sair com algo digitado não pergunta (foi para ${t.rota()})`);
        v.push([nome, [await t.texto("[role=dialog]:has([data-confirmar-sim]) h3"), await t.texto("[data-confirmar-nao]"), await t.texto("[data-confirmar-sim]")]]); await t.clicar("[data-confirmar-sim]");
      }
      for (const [nome, x] of v) t.igual(x, ["Descartar edições?", "Voltar à edição", "Descartar edições"], nome);
    } },
    100: { confere: "A confirmação tem × no canto, e ele vale como Cancelar", faz: async (t) => {
      await pedirDescarte(t); const [x, c] = [await t.caixa("[data-confirmar-fechar]"), await t.caixa(CAIXA)]; t.certo(x.x + x.width > c.x + c.width - 40 && x.y < c.y + 40, "o × não fica no canto da janela");
      await t.clicar("[data-confirmar-fechar]"); t.certo(!(await t.ha("[data-confirmar-sim]")) && t.rota().includes("/nova"), "o × não volta à edição");
    } },
    101: { confere: "A confirmação aparece no alto da tela, também nas de Marcar como perda, Excluir conta a receber e Excluir conta financeira", faz: async (t) => {
      const altos = {}; await pedirDescarte(t); altos["Descartar edições?"] = (await t.caixa(CAIXA)).y;
      const topo = async () => t.pg.evaluate(() => { const b = [...document.querySelectorAll("[role=dialog] button, [role=alertdialog] button")].filter((e) => e.offsetParent).at(-1); let e = b, y = 1e4; while (e && !["dialog", "alertdialog"].includes(e.getAttribute("role"))) { const r = e.getBoundingClientRect(); if (r.height < innerHeight - 40) y = Math.min(y, r.top); e = e.parentElement; } if (e && e.getBoundingClientRect().height < innerHeight - 40) y = Math.min(y, e.getBoundingClientRect().top); return y; });
      await abrirPelaLinha(t, RECEBER, "Limpeza dos dutos", "Marcar como perda"); altos["Marcar como perda"] = await topo();
      await abrirPelaLinha(t, RECEBER, "Instalação de cortina", "Excluir lançamento"); altos["Excluir conta a receber"] = await topo();
      await abrir(t, CONTAS); await t.clicar(t.achar("main tbody tr", "Caixinha da oficina").locator("button", { hasText: /^Excluir$/ })); await ate(t, () => t.janela(), 8000); altos["Excluir conta financeira"] = await topo();
      const meio = Object.entries(altos).filter(([, y]) => y > 90); t.certo(!meio.length, `abre longe do alto: ${meio.map(([n, y]) => `${n} a ${Math.round(y)}px`).join(", ")}`);
    } },
    102: { confere: "O título da confirmação não tem ícone", faz: async (t) => { await pedirDescarte(t); t.igual(await t.pg.locator(`${CAIXA.split(",")[1].trim()} h3 svg`).count(), 0, "ícones no título"); t.igual(await t.texto("[role=dialog]:has([data-confirmar-sim]) h3"), "Descartar edições?", "título"); } },
    103: { confere: "Depois de salvar, um cartão branco com borda verde, título Sucesso e ×", faz: async (t) => {
      await abrirPelaLinha(t, PAGAR, "Revisão do furgão", "Informar pagamento"); await t.clicar("[data-informar-descricao] [data-lapis]"); await t.clicar("[data-informar-descricao] [data-salvar-inline]");
      t.certo(await ate(t, () => t.ha("[data-toast=sucesso]"), 9000), "salvar não mostra o aviso"); t.igual(await t.texto("[data-toast=sucesso] [data-toast-titulo]"), "Sucesso", "título do aviso");
      t.igual(await t.estilo("[data-toast=sucesso]", "backgroundColor"), "rgb(255, 255, 255)", "fundo do aviso"); const [r, g, b] = (await t.estilo("[data-toast=sucesso]", "borderTopColor")).match(/[\d.]+/g).map(Number); t.certo(g > r * 1.3 && g > b, `a borda não é verde (${r}, ${g}, ${b})`);
      const n = await t.quantos("[data-toast=sucesso]"); await t.pg.locator("[data-toast=sucesso] button[aria-label=Fechar]").first().click(); await t.pg.waitForTimeout(250); t.certo((await t.quantos("[data-toast=sucesso]")) < n, "o × não fecha o aviso");
    } },
  },
}, {
  id: "topo-de-todas-as-telas", nome: "Topo de todas as telas", rota: null,
  linhas: {
    104: { confere: "O botão Novo está no alto de telas de áreas diferentes e abre a lista de cadastros", faz: async (t) => {
      for (const r of ["/clientes", "/estoque", "/financeiro/contas-receber", "/configuracoes"]) { await abrir(t, r); const c = await t.caixa("header [data-acao=novo-painel]"); t.certo(c.y < 60, `${r}: o Novo não está no alto`); t.igual(await t.texto("header [data-acao=novo-painel]"), "Novo", `${r}, nome do botão`); const itens = await t.menu("[data-acao=novo-painel]");
        for (const x of [/^Cliente/, /^Orçamento/, /^Conta a receber/, /^Conta a pagar/, /^Transferência/]) t.certo(itens.some((i) => x.test(i)), `${r}: o Novo não tem ${x.source}: ${itens.join(", ")}`); }
      await t.clicar("[role=menuitem]", /^\s*Cliente/); t.certo(await ate(t, async () => /clientes\/nov/.test(t.rota()), 10000), `Novo › Cliente leva a ${t.rota()}`);
    } },
    105: { confere: "A estrela junta a tela nos Favoritos, no alto do menu, e tira de novo", faz: async (t) => {
      await abrir(t, RECEBER); await menuLateral(t); const est = t.pg.locator(`[data-menu-lateral] [data-favoritar-menu="${INADIMPLENTES}"]`), fav = `[data-menu-favoritos] [data-favorito-menu="${INADIMPLENTES}"]`;
      const passar = () => t.pg.locator(`[data-menu-lateral] a[href="${INADIMPLENTES}"]`).last().hover(); await passar(); // a estrela aparece com o mouse na linha
      t.certo(await est.count(), "o item Inadimplentes do menu não tem estrela"); if (await t.ha(fav)) { await t.achar(fav).first().hover(); await t.achar(`${fav} [data-favoritar-menu]`).first().click(); await ate(t, async () => !(await t.ha(fav))); }
      await passar(); await t.achar(est).last().click(); t.certo(await ate(t, () => t.ha(fav)), "a estrela não leva Inadimplentes aos Favoritos");
      try { const [f, r] = [await t.caixa("[data-menu-favoritos]"), await t.caixa("[data-menu-lateral] nav a:not([data-menu-favoritos] a)", /Contas a receber/)]; t.certo(f.y < r.y, "os Favoritos não ficam no alto do menu"); }
      finally { await t.achar(fav).first().hover(); await t.achar(`${fav} [data-favoritar-menu]`).first().click(); }
      t.certo(await ate(t, async () => !(await t.ha(fav))), "a estrela não tira dos Favoritos");
    } },
    106: { confere: "O menu segue sem DDA", decisao: "Decisão do Edione de 23/12: o DDA depende de contrato com banco", faz: async (t) => { await abrir(t, RECEBER); await menuLateral(t); await t.semTexto(/\bDDA\b/, "[data-menu-lateral]"); } },
  },
}, {
  id: "competencia-lote", nome: "Visão de competência, ações em lote", rota: null,
  linhas: { 98: { confere: "Com lançamentos marcados, Editar lançamento(s) e Excluir lançamento(s)", faz: async (t) => {
    await abrir(t, "/financeiro/competencia"); await t.clicar("[data-tabela-competencia] tbody input[type=checkbox]"); const b = await t.textos("[data-barra-selecao] button"); t.certo(b.some((x) => /^Excluir/.test(x)), `a barra tem ${b.join(", ")}`); t.certo(b.some((x) => /^Editar lançamento/.test(x)), `a barra não tem Editar lançamento(s): ${b.join(", ")}`);
  } } },
}].map(cadaUmaAbre);
