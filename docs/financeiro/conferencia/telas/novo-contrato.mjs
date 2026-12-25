// Novo contrato (formulário): linhas 389 a 405. Dados: sementes/d.ts (cliente Papelaria Folha Nova).
const NOVO = "/contratos/novo";
const hoje = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
/** O controle ligado ao rótulo (o asterisco de obrigatório não conta) */
const campo = async (t, rotulo) => {
  const l = t.achar("label", new RegExp(`^\\s*${rotulo}\\s*\\*?\\s*$`)).first(); t.certo(await l.count(), `não há o campo ${rotulo}`);
  return t.pg.locator(`[id="${await l.getAttribute("for")}"]`);
};
const valor = async (t, rotulo) => (await campo(t, rotulo)).evaluate((e) => (e.selectedOptions?.[0]?.text ?? e.value ?? e.innerText ?? "").trim() || (e.innerText ?? "").trim());
const nada = (t, alvo) => t.ha(alvo).then((x) => !x);
const br = (d) => d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
/** Contrato novo da Papelaria, sem repetir venda no ano: cria só o mínimo; devolve o número */
const criar = async (t) => {
  await t.clicar("input[aria-label='Pesquisar cliente']"); await t.pg.keyboard.type("Papelaria", { delay: 15 }); await t.pronta(500); await t.clicar("[role=option]", "Papelaria Folha Nova"); await t.pronta(500);
  const s = "[data-itens-do-contrato] input[placeholder^='Pesquisar serviço']"; await t.clicar(s); await t.pg.keyboard.type("Limpeza química de serpentina", { delay: 15 }); await t.pronta(500); await t.clicar("[data-itens-do-contrato] button, [data-itens-do-contrato] li", "Limpeza química de serpentina"); await t.pronta(400);
  const v = t.pg.locator("input[aria-label='Valor unitário']").first(); await v.fill("150,00"); await v.press("Tab"); await t.pronta(300);
  const numero = await valor(t, "Número do contrato"); await t.clicar("[data-salvar-contrato]"); await t.pg.waitForURL(/\/contratos\/(?!novo)[^/?]+/, { timeout: 12_000 }); await t.pronta(600);
  return numero;
};
const excluirAberto = async (t) => {
  await t.menu("button", "Outras ações"); await t.clicar("[role=menuitem]", "Excluir"); await t.pronta(500);
  await t.clicar(t.pg.locator("[role=dialog] button, [role=alertdialog] button", { hasText: /^\s*Excluir\s*$/ }).last()); await t.pronta(700);
};

export default [{
  id: "novo-contrato", nome: "Novo contrato (formulário)", rota: NOVO,
  // Fechar primeiro: trocar o tipo e sair pelo endereço deixa a edição guardada no aparelho, e ela volta na abertura seguinte
  retrato: { cliques: [["Fechar", "button[aria-label=Fechar], a[aria-label=Fechar]"], ["Orçamento", "[data-tipo-venda] label", "Orçamento"], ["Venda avulsa", "[data-tipo-venda] label", "Venda avulsa"]], preso: false },
  linhas: {
    389: { confere: "O mesmo formulário da venda, com Venda recorrente marcada; trocar o tipo troca a tela e volta", faz: async (t) => {
      const marcado = () => t.pg.locator("[data-tipo-venda] label").evaluateAll((l) => l.filter((e) => e.querySelector("input").checked).map((e) => e.innerText.trim()));
      t.igual(await marcado(), ["Venda recorrente"], "tipo marcado");
      await t.clicar("[data-tipo-venda] label", "Venda avulsa"); await t.pronta(600); t.certo(/^Nova venda/.test(await t.janela()), `Venda avulsa abre ${await t.janela() || t.rota()}`);
      await t.clicar("[data-tipo-venda] label", "Venda recorrente"); await t.pronta(600); t.certo(/^Novo contrato/.test(await t.janela()), `Venda recorrente abre ${await t.janela() || t.rota()}`); t.igual(await marcado(), ["Venda recorrente"], "tipo ao voltar");
    } },
    390: { confere: "Abre em tela cheia, com × no alto que fecha", faz: async (t) => {
      const c = await t.caixa("[role=dialog]"), x = await t.caixa("button[aria-label=Fechar], a[aria-label=Fechar]"); t.certo(c.x === 0 && c.width >= 1430, `o formulário ocupa ${Math.round(c.width)} px`); t.certo(x.y < 60 && x.x > 1340, "o × não está no alto à direita");
      await t.clicar("button[aria-label=Fechar], a[aria-label=Fechar]"); await t.pg.waitForURL(/\/contratos(\?|$)/, { timeout: 5000 });
    } },
    391: { confere: "Uma página só, em seções na ordem de preenchimento", faz: async (t) => {
      t.igual(await t.quantos("[role=tab]"), 0, "abas"); t.ordem(await t.textos("h2, h3, summary"), ["Informações", "Configurações de recorrência", "Itens", "Valor", "Informações de pagamento", /^Informações fiscais/], "seções");
    } },
    392: { confere: "O título traz o número do contrato novo", faz: async (t) => { t.igual(await t.janela(), `Novo contrato ${await valor(t, "Número do contrato")}`, "título"); } },
    393: { confere: "O número vem preenchido com o próximo da sequência", faz: async (t) => {
      const n = Number((await valor(t, "Número do contrato")).match(/^CT-(\d+)$/)?.[1] ?? 0); t.certo(n, `o número vem ${await valor(t, "Número do contrato")}`);
      await t.ir("/contratos?pagina=1&status=TODOS&busca=CT-&por=100"); const l = (await t.textos("[data-tabela-contratos] tbody tr")).map((s) => Number(s.match(/CT-(\d+)/)?.[1] ?? 0));
      t.certo(!l.includes(n) && n > Math.max(...l), `CT-${n} não é o próximo: a lista vai até CT-${Math.max(...l)}`);
    } },
    394: { confere: "Data de início vem com hoje", faz: async (t) => { t.igual(await valor(t, "Data de início"), hoje(), "Data de início"); } },
    395: { confere: "Dia da geração vem com o dia de hoje e é obrigatório", faz: async (t) => {
      const d = Number(hoje().slice(0, 2)); t.igual(await valor(t, "Dia da geração das vendas"), d > 30 ? "Último dia do mês" : `${d}º dia do mês`, "Dia da geração"); t.certo(await t.ha("label", /^\s*Dia da geração das vendas\s*\*/), "não está marcado como obrigatório");
    } },
    396: { confere: "Data da primeira venda é calculada e aparece", faz: async (t) => {
      t.igual(await t.texto("[data-primeira-venda]"), hoje(), "com o início e o dia de hoje"); const i = await campo(t, "Data de início"); await i.fill("10/03/2028"); await i.press("Tab");
      await t.pg.locator("[data-dia-geracao]").selectOption({ label: "15º dia do mês" }); await t.pronta(300); t.igual(await t.texto("[data-primeira-venda]"), "15/03/2028", "com início em 10/03/2028 e o 15º dia");
    } },
    397: { confere: "Sem campo de situação; o contrato nasce ativo", faz: async (t) => {
      t.certo(await nada(t, "[data-situacao-venda]") && !(await t.ha("label", /^\s*(Situação|Status)/)), "o formulário pergunta a situação");
      const n = await criar(t), s = (await t.texto("[data-visualizacao-contrato]")).slice(0, 200); await excluirAberto(t); t.certo(/\bAtivo\b/.test(s), `${n} nasce assim: ${s.slice(0, 100)}`);
    } },
    398: { confere: "Repetir a cada aceita qualquer número, em meses ou anos", faz: async (t) => {
      const q = t.pg.locator("[data-repetir-quantidade]"), u = t.pg.locator("[data-repetir-a-cada]"); await q.fill("4"); await q.press("Tab"); await t.pronta(200); t.igual([await q.inputValue(), await u.getAttribute("data-repetir-a-cada")], ["4", "4"], "4 meses");
      await q.fill("2"); await u.selectOption("ANO"); await t.pronta(200); t.igual([await q.inputValue(), await u.getAttribute("data-repetir-a-cada")], ["2", "24"], "2 anos");
    } },
    399: { confere: "Término é uma escolha: períodos ou indeterminado", faz: async (t) => {
      const o = (await t.pg.locator("[data-termino] option").allInnerTexts()).map((x) => x.trim()); t.ordem(o, ["Após 12 meses", "Após 24 meses", "Indeterminado"], "opções de Término");
      await t.pg.locator("[data-termino]").selectOption({ label: "Indeterminado" }); await t.pronta(200); t.igual(await t.texto("[data-data-termino]"), "Sem término", "Data de término");
    } },
    400: { confere: "Data de término vem com 12 meses", faz: async (t) => {
      t.igual(await valor(t, "Término"), "Após 12 meses", "Término"); const [d, m, a] = hoje().split("/").map(Number), fim = br(new Date(Date.UTC(a + 1, m - 1, d - 1)));
      t.certo([fim, br(new Date(Date.UTC(a + 1, m - 1, d)))].includes(await t.texto("[data-data-termino]")), `a data de término é ${await t.texto("[data-data-termino]")}`);
    } },
    401: { confere: "Categoria financeira à vista; sem padrão na empresa, a pessoa escolhe e a tela avisa",
      decisao: "Sem categoria padrão na empresa, a pessoa escolhe a categoria (D1, 21/12)", faz: async (t) => {
      const v = await valor(t, "Categoria financeira"); t.certo(v !== "Escolha a categoria" || await t.ha("[data-aviso-sem-categoria]"), "a categoria vem vazia e sem aviso"); await t.clicar(await campo(t, "Categoria financeira")); t.certo(await t.ha("[role=option]"), "a lista de categorias não abre");
    } },
    402: { confere: "Vendedor responsável vem com quem cria e se troca", faz: async (t) => {
      t.igual(await valor(t, "Vendedor responsável"), "Marina Duarte", "ao abrir"); await (await campo(t, "Vendedor responsável")).selectOption({ label: "Rafael Moura" }); t.igual(await valor(t, "Vendedor responsável"), "Rafael Moura", "depois de trocar");
    } },
    403: { confere: "Vencer sempre no define o dia; a tela mostra o primeiro e os próximos vencimentos", faz: async (t) => {
      t.certo(/^Primeiro vencimento: \d{2}\/\d{2}\/\d{4}\. Depois: (\d{2}\/\d{2}\/\d{4}(, )?){2,}/.test(await t.texto("[data-vencimentos]")), `a tela mostra ${await t.texto("[data-vencimentos]")}`);
      await t.pg.locator("[data-vencer-no]").selectOption({ label: "5º dia do mês" }); await t.pronta(300); const d = (await t.texto("[data-vencimentos]")).match(/\d{2}\/\d{2}\/\d{4}/g); t.certo(d.length > 1 && d.every((x) => x.startsWith("05/")), `com o 5º dia: ${d.join(", ")}`);
    } },
    404: { confere: "Seção fiscal com o local da prestação", faz: async (t) => {
      if (!(await t.ha("label, span, p", /^\s*Local da prestação\s*$/))) await t.clicar("summary, button", /^\s*Informações fiscais/); t.certo(await t.ha("label, span, p", /^\s*Local da prestação\s*$/), "sem Local da prestação");
    } },
    405: { confere: "Cancelar à esquerda e um Salvar à direita, só no rodapé", faz: async (t) => {
      const b = await t.textos("[role=dialog] button, [role=dialog] a"); t.igual(b.filter((x) => /^(Salvar|Cancelar|Criar)/.test(x)).sort(), ["Cancelar", "Salvar"], "botões de salvar e cancelar"); await t.rolar(1500);
      const c = await t.caixa("button, a", /^\s*Cancelar\s*$/), s = await t.caixa("[data-salvar-contrato]"); t.certo(c.x < 200 && s.x > 1100 && Math.abs(c.y - s.y) < 8 && s.y > 800, `Cancelar em x ${Math.round(c.x)}, Salvar em x ${Math.round(s.x)}`);
    } },
  },
}];
