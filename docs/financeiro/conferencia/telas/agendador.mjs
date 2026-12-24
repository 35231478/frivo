// Agendador de relatórios: a lista e o formulário em tela cheia (183 a 194).
const AGENDA = "/financeiro/agendador", NOVO = `${AGENDA}/novo`;
const campo = (n) => `[data-campo="${n}"]`;
const opcoes = async (t, n) => (await t.achar(campo(n)).first().locator("option").allInnerTexts()).map((s) => s.trim());
const faixa = (t) => t.texto("[data-proximo-envio]");
const linhas = (t) => t.pg.locator("[data-lista-agendamentos] [data-agendamento]").evaluateAll((l) => l.map((e) => e.innerText.replace(/\s+/g, " ").trim()));

/** Preenche o mínimo e ativa. O e-mail é fictício e o envio só sai pela rotina, que não roda aqui */
async function criar(t, nome, { relatorio, mensagem } = {}) {
  await t.ir(NOVO);
  await t.pg.locator(campo("relatorio")).first().selectOption({ label: relatorio ?? "DRE Gerencial" });
  await t.pg.fill(campo("nome"), nome);
  if (mensagem) await t.pg.fill(campo("mensagem"), mensagem);
  const email = t.pg.locator("[data-bloco=envio] input:not([data-campo])").first();
  await email.fill("diretoria@polarclima.exemplo"); await email.press("Enter");
  await t.clicar("[data-salvar-agendamento]", "Ativar agendamento");
  // o e-mail fictício não é de usuário da empresa: a tela pergunta antes de ativar
  const segue = t.achar("[role=alertdialog] button, [role=dialog] button", /^\s*Ativar agendamento\s*$/).first();
  await segue.waitFor({ timeout: 2500 }).then(() => segue.click()).catch(() => {});
  await t.pg.waitForURL((u) => u.pathname === AGENDA, { timeout: 8000 }).catch(() => {});
  t.certo(new URL(t.pg.url()).pathname === AGENDA, `não ativa: ${await t.pg.locator("form [role=alert]").allInnerTexts()}`);
  await t.pronta();
}
/** Marca pelo nome e exclui pela barra de seleção; não reclama do que não existe */
async function excluir(t, comeco) {
  await t.ir(AGENDA);
  const caixas = t.pg.locator("[data-agendamento]", { hasText: comeco }).locator("input[type=checkbox]");
  for (let i = 0, n = await caixas.count(); i < n; i++) await caixas.nth(i).check();
  if (!(await caixas.count())) return 0;
  const n = await caixas.count();
  await t.clicar("[data-excluir-selecionados]"); await t.clicar("[role=alertdialog] button, [role=dialog] button", /^Excluir$/);
  await t.pg.waitForFunction((c) => ![...document.querySelectorAll("[data-agendamento]")].some((e) => e.innerText.includes(c)), comeco);
  return n;
}

export default [{
  id: "agendador", nome: "Agendador de relatórios", rota: AGENDA,
  retrato: {
    menus: [["Ações da linha", "[data-lista-agendamentos] tbody button[aria-label^='Ações de']"]],
    cliques: [["Novo agendamento", "[data-novo-agendamento]"], ["Uma linha", "[data-agendamento] td:nth-child(2)"]],
    volta: { antes: async (t) => { await t.pg.fill("input[aria-label='Pesquisar agendamentos']", "semana"); }, abrir: async (t) => { await t.clicar("[data-agendamento] td:nth-child(2)"); } },
    celular: { menus: [["Ações do cartão", "[data-cartao-agendamento] button[aria-label^='Ações de']"]], cliques: [["Novo agendamento", "[data-novo-agendamento]"], ["Um cartão", "[data-cartao-agendamento] button.flex-1"]], volta: { abrir: async (t) => { await t.clicar("[data-cartao-agendamento] button.flex-1"); } } },
  },
  linhas: {
    183: { confere: "Novo agendamento abre em tela cheia com os blocos Relatórios, Recorrência e Envio recorrente", faz: async (t) => {
      await t.clicar("[data-novo-agendamento]"); await t.pg.waitForURL(/novo/); await t.pronta();
      t.igual(await t.pg.locator("[data-editor-agendamento] [data-bloco]").evaluateAll((l) => l.map((e) => e.querySelector("h1,h2,h3,legend")?.textContent.trim())), ["Relatórios", "Recorrência", "Envio recorrente"], "blocos");
      const menu = await t.pg.evaluate(() => { const x = document.elementFromPoint(20, 350); return !!x?.closest("aside, nav"); });
      t.certo(!menu, "o menu do sistema continua à vista: não é tela cheia");
    } },
    184: { confere: "A lista traz todos os de DRE, financeiros, vendas, compras e os personalizados, e o personalizado ativa", rota: "/financeiro/relatorios", faz: async (t) => {
      const nome = "Conferência com personalizado";
      await t.pg.locator("[data-abrir-grupo][aria-expanded=false]").evaluateAll((l) => l.forEach((b) => b.click()));
      const catalogo = await t.pg.locator(["dre", "visao-caixa", "fluxo-caixa", "analise-financeira", "vendas", "compras"].map((g) => `[data-grupo-relatorios="${g}"] [data-relatorio] a`).join(", ")).evaluateAll((l) => l.map((e) => e.innerText.trim()));
      t.certo(catalogo.length > 25, `o catálogo tem ${catalogo.length} relatórios nesses grupos`);
      await t.ir(NOVO); const lista = await opcoes(t, "relatorio");
      // Faturamento de contratos é tela do menu, não relatório do Conta Azul; o de baixas tem um nome só para os dois lados
      const faltam = catalogo.filter((n) => n !== "Faturamento de contratos" && !lista.some((x) => x.startsWith(n)));
      t.certo(!faltam.length, `não dá para agendar: ${faltam.join(", ")}`);
      const meu = lista.find((x) => x.startsWith("Vendas mês a mês da diretoria")); t.certo(meu, "o personalizado não está na lista");
      try { await criar(t, nome, { relatorio: meu }); t.certo((await linhas(t)).some((x) => x.includes(nome) && x.includes("Vendas mês a mês da diretoria")), "ativado, não aparece na lista"); } finally { await excluir(t, nome); }
    } },
    185: { confere: "Cada relatório tem Tipo de período e Período próprios, com 17 opções", rota: NOVO, faz: async (t) => {
      const tipos = await t.achar(campo("tipoPeriodo")).first().locator("option").evaluateAll((l) => l.map((e) => e.value)), todos = [];
      for (const x of tipos) { await t.pg.locator(campo("tipoPeriodo")).first().selectOption(x); todos.push(...await opcoes(t, "periodo")); }
      t.igual(new Set(todos).size, 17, `opções (${todos.join(", ")})`);
      for (const p of ["Dia atual", "Próxima semana", "Próximos 30 dias", "Ano anterior"]) t.certo(todos.includes(p), `falta ${p}`);
      const antes = await t.pg.locator(campo("periodo")).first().inputValue();
      await t.clicar("[data-adicionar-relatorio]"); t.igual(await t.quantos(campo("periodo")), 2, "períodos com dois relatórios");
      await t.pg.locator(campo("tipoPeriodo")).nth(1).selectOption(tipos[0]);
      t.igual(await t.pg.locator(campo("periodo")).first().inputValue(), antes, "período do primeiro depois de mudar o segundo");
    } },
    186: { confere: "Repetir a cada N dias, semanas, meses ou anos; vários dias na semana; no mês, dia 1 a 31 ou primeira a última semana", rota: NOVO, faz: async (t) => {
      await t.pg.fill(campo("intervalo"), "2");
      t.igual((await opcoes(t, "frequencia")).map((s) => s.toLowerCase()), ["dias", "semanas", "meses", "anos"], "unidades");
      await t.pg.selectOption(campo("frequencia"), "SEMANAL");
      for (const n of [1, 3, 5]) if (await t.pg.locator(`[data-dia-semana="${n}"]`).getAttribute("aria-pressed") !== "true") await t.clicar(`[data-dia-semana="${n}"]`);
      t.certo(await t.quantos("[data-dia-semana][aria-pressed=true]") >= 3, "não aceita vários dias da semana");
      t.certo(/2 semanas/i.test(await faixa(t)), `a faixa diz ${await faixa(t)}`);
      await t.pg.selectOption(campo("frequencia"), "MENSAL");
      t.igual((await opcoes(t, "diaMes")).length, 31, "dias do mês");
      await t.pg.selectOption(campo("modoMes"), "SEMANA");
      const s = await opcoes(t, "semanaMes"); t.certo(s.length === 5 && /primeira/i.test(s[0]) && /última/i.test(s.at(-1)), `semanas: ${s.join(", ")}`);
      await t.pg.selectOption(campo("frequencia"), "ANUAL"); t.igual((await opcoes(t, "mesAno")).length, 12, "meses do ano");
    } },
    187: { confere: "Faixa com o resumo da recorrência e a data do próximo envio, que muda a cada escolha", rota: NOVO, faz: async (t) => {
      await t.pg.selectOption(campo("frequencia"), "MENSAL"); await t.pg.selectOption(campo("diaMes"), "10");
      const a = await faixa(t); t.certo(/dia 10/.test(a) && /Próximo envio: .*10\/\d{2}\/\d{4}/.test(a), `a faixa diz ${a}`);
      await t.pg.selectOption(campo("diaMes"), "15"); const b = await faixa(t); t.certo(/15\/\d{2}\/\d{4}/.test(b), `depois de trocar para o dia 15, diz ${b}`);
    } },
    188: { confere: "Campo Mensagem, gravado e relido na edição", faz: async (t) => {
      const nome = "Conferência da mensagem";
      try {
        await criar(t, nome, { mensagem: "Números para a reunião." }); await t.clicar("[data-agendamento]", nome); await t.pg.waitForURL(/agendador\/.+/); await t.pronta();
        t.igual(await t.pg.inputValue(campo("mensagem")), "Números para a reunião.", "mensagem na edição");
      } finally { await excluir(t, nome); }
    } },
    189: { confere: "O campo do nome diz que ele é o assunto do e-mail", rota: NOVO, faz: async (t) => { await t.temTexto(/Nome do agendamento \(assunto do e-mail\)/, "[data-bloco=envio]"); } },
    190: { confere: "Ativar agendamento no novo e Salvar agendamento na edição", rota: NOVO, faz: async (t) => {
      t.igual(await t.texto("[data-salvar-agendamento]"), "Ativar agendamento", "no novo");
      await t.ir(AGENDA); await t.clicar("[data-agendamento]", "Contas da semana"); await t.pg.waitForURL(/agendador\/.+/); await t.pronta();
      t.igual(await t.texto("[data-salvar-agendamento]"), "Salvar agendamento", "na edição");
    } },
    191: { confere: "Tabela com caixa de seleção, Nome, Próximo envio em e Criado em, com ordem nas colunas, e Pesquisar", faz: async (t) => {
      const tb = "[data-lista-agendamentos]";
      t.ordem((await t.pg.locator(`${tb} thead th`).allInnerTexts()).map((s) => s.trim()), [/^Nome/, /^Próximo envio em/, /^Criado em/], "colunas");
      t.certo(await t.pg.locator(`${tb} thead input[type=checkbox]`).count() && await t.pg.locator(`${tb} tbody input[type=checkbox]`).count() >= 2, "sem caixa de seleção");
      for (const c of ["Nome", "Próximo envio em", "Criado em"]) {
        await t.clicar(`${tb} thead [data-ordenar]`, c); const a = await t.pg.locator(`${tb} thead th`, { hasText: c }).getAttribute("aria-sort");
        await t.clicar(`${tb} thead [data-ordenar]`, c); const b = await t.pg.locator(`${tb} thead th`, { hasText: c }).getAttribute("aria-sort");
        t.certo(a !== b && /ascending/.test(`${a}${b}`), `clicar em ${c} não troca a ordem (${a}, ${b})`);
      }
      await t.clicar(`${tb} thead [data-ordenar]`, "Nome");
      const l = (await linhas(t)).map((x) => x); t.certo(l.findIndex((x) => x.includes("Contas da semana")) < l.findIndex((x) => x.includes("Resultado do mês")), `ordem por nome: ${l.join("; ")}`);
      await t.pg.fill("input[aria-label='Pesquisar agendamentos']", "resultado do mes"); await t.pg.waitForTimeout(300);
      const p = await linhas(t); t.certo(p.length === 1 && p[0].includes("Resultado do mês"), `a pesquisa deixa ${p.length} linhas`);
    } },
    192: { confere: "Marcar vários e Excluir na barra de seleção", faz: async (t) => {
      await criar(t, "Conferência do lote 1"); await criar(t, "Conferência do lote 2");
      t.certo(await excluir(t, "Conferência do lote") >= 2, "não marca os dois");
      t.certo((await linhas(t)).some((x) => x.includes("Contas da semana")), "excluiu também o que não estava marcado");
    } },
    193: { confere: "Menu da linha com Editar, Clonar e Excluir, e cada um faz o que diz", faz: async (t) => {
      const b = "button[aria-label='Ações de Contas da semana']";
      t.ordem(await t.menu(b), ["Editar", "Clonar", "Excluir"], "menu"); await t.clicar("[role=menuitem]", "Editar"); await t.pg.waitForURL(/agendador\/(?!novo)/); await t.pronta();
      t.igual(await t.pg.inputValue(campo("nome")), "Contas da semana", "nome na edição");
      await t.ir(AGENDA); await t.menu(b); await t.clicar("[role=menuitem]", "Clonar"); await t.pg.waitForURL(/novo\?copiar/); await t.pronta();
      t.certo(/Contas da semana/.test(await t.pg.inputValue(campo("nome"))) && await t.texto("[data-salvar-agendamento]") === "Ativar agendamento", "Clonar não abre um novo com os mesmos dados");
      await t.ir(AGENDA); await t.menu(b); await t.clicar("[role=menuitem]", "Excluir"); t.certo(/Excluir agendamento/.test(await t.janela()), `Excluir abre ${await t.janela()}`); await t.clicar("[role=alertdialog] button, [role=dialog] button", "Cancelar");
      t.certo((await linhas(t)).some((x) => x.includes("Contas da semana")), "Cancelar excluiu");
    } },
    194: { confere: "Cancelar na ponta esquerda e o principal na direita", rota: NOVO, faz: async (t) => {
      const [c, p] = [await t.caixa("button, a", /^Cancelar$/), await t.caixa("[data-salvar-agendamento]")];
      t.certo(c.x < 200 && p.x + p.width > 1240 && Math.abs(c.y + c.height / 2 - p.y - p.height / 2) < 10, `Cancelar em x=${c.x}, principal até x=${p.x + p.width}`);
    } },
  },
}];
