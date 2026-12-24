// Nova venda e Novo orçamento (formulário): linhas 334 a 359. Dados: sementes/d.ts (Sorveteria Vento Sul, com conta vencida).
// O que se grava aqui sai pela mesma exclusão da tela; a venda com nota (357) fica com a data do ano que vem, fora da lista do mês.
const VENDA = "/orcamentos/novo?venda=avulsa&item=servico", PRODUTO = "/orcamentos/novo?venda=avulsa&item=produto", ORCAMENTO = "/orcamentos/novo";
const hoje = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const anoQueVem = () => `15/03/${new Date().getFullYear() + 2}`;

/** O controle ligado ao rótulo (o asterisco de obrigatório não conta) */
const campo = async (t, rotulo) => {
  const l = t.achar("label", new RegExp(`^\\s*${rotulo}\\s*\\*?\\s*$`)).first();
  t.certo(await l.count(), `não há o campo ${rotulo}`);
  return t.pg.locator(`[id="${await l.getAttribute("for")}"]`);
};
/** O que o campo mostra: o texto da opção, do botão ou o digitado */
const valor = async (t, rotulo) => (await campo(t, rotulo)).evaluate((e) => (e.selectedOptions?.[0]?.text ?? e.value ?? e.innerText ?? "").trim() || (e.innerText ?? "").trim());
const lugar = async (t, rotulo) => { const c = await (await campo(t, rotulo)).boundingBox(); return { ...c, meio: c.y + c.height / 2 }; };
const naMesmaLinha = (l) => l.every((c) => Math.abs(c.meio - l[0].meio) < 8);
const daEsquerda = (l) => l.every((c, i) => !i || c.x > l[i - 1].x);
const escolherCliente = async (t, nome) => {
  await t.clicar("input[aria-label='Pesquisar cliente']"); await t.pg.keyboard.type(nome, { delay: 15 }); await t.pronta(500);
  await t.clicar("[role=option]", nome); await t.pronta(400);
};
const itemSimples = async (t, descricao, v) => { await t.pg.locator("[data-descricao-simples]").fill(descricao); await t.pg.locator("[data-valor-simples]").fill(v); await t.pronta(300); };
const porData = async (t, rotulo, d) => { const c = await campo(t, rotulo); await c.fill(d); await c.press("Tab"); await t.pronta(200); };
/** O formulário em branco: a edição que ficou do aparelho (outra linha, no mesmo navegador) sai pelo Descartar edições da tela */
const emBranco = async (t) => {
  if (!(await t.ha("[data-rascunho-recuperado]"))) return;
  await t.clicar("[data-rascunho-recuperado] button", "Descartar edições"); await t.clicar(t.pg.locator("[role=dialog]", { hasText: /^\s*Descartar edições\?/ }).locator("button", { hasText: /^\s*Descartar/ }));
  await t.pg.locator("[data-rascunho-recuperado]").waitFor({ state: "detached", timeout: 4000 }); await t.pronta(300);
};
const abrir = async (t, rota) => { await t.ir(rota); await emBranco(t); };
const TIPO = "[data-tipo-venda] label";
const tipo = async (t, nome) => { await t.clicar(TIPO, nome); await t.pronta(200); };
/** O nome da tela e o número ao lado dele */
const titulo = async (t) => { const n = t.pg.locator("[data-numero-novo]"); return `${(await t.janela()).replace(/\s*ORC-\d+$/, "")} ${await n.count() ? (await n.first().innerText()).trim() : "sem número"}`; };
const total = (t) => t.texto("[data-totais-orcamento]");
/** O id do registro aberto agora */
const idAberto = (t) => t.pg.url().match(/orcamentos\/([^/?]+)/)?.[1];
const apagar = (t, id) => t.pg.evaluate((x) => fetch(`/api/exclusao/orcamento/${x}`, { method: "DELETE" }).then((r) => r.ok), id);
const salvo = async (t) => { await t.pg.waitForURL(/\/orcamentos\/(?!novo)[^/?]+/, { timeout: 10_000 }); await t.pronta(300); };
/** Uma venda em andamento, só com cliente, descrição e valor */
const vendaRapida = async (t, nome) => {
  await escolherCliente(t, "Sorveteria Vento Sul"); await itemSimples(t, nome, "120,00");
  await t.pg.locator("[data-situacao-venda]").selectOption({ label: "Em andamento" }); await porData(t, "Data da venda", anoQueVem());
};

/** Toda linha começa do formulário em branco */
const noFormulario = (linhas) => Object.fromEntries(Object.entries(linhas).map(([n, l]) => [n, { ...l, faz: async (t) => { await emBranco(t); await l.faz(t); } }]));

export default [{
  id: "nova-venda", nome: "Nova venda e Novo orçamento (formulário)", rota: VENDA,
  retrato: { antes: emBranco, menus: [["Opções de salvar", "[data-salvar-mais]"]], cliques: [["Fechar", "button[aria-label=Fechar]"], ["Orçamento", "[data-tipo-venda] label", "Orçamento"], ["Detalhar itens", "[data-detalhar-itens]"], ["Venda recorrente", "[data-tipo-venda] label", "Venda recorrente"]], preso: false },
  linhas: noFormulario({
    334: { confere: "O título diz o que se cria e já traz o número", faz: async (t) => {
      for (const [rota, nome] of [[VENDA, "Nova venda"], [ORCAMENTO, "Novo orçamento"]]) {
        await abrir(t, rota); t.certo(new RegExp(`^${nome} ORC-\\d+$`).test(await titulo(t)), `o título é ${await titulo(t)}`);
      }
      await tipo(t, "Venda avulsa"); t.certo(/^Nova venda ORC-\d+/.test(await titulo(t)), `ao trocar para Venda avulsa, o título é ${await titulo(t)}`);
    } },
    335: { confere: "Tipo da venda em três botões curtos lado a lado", faz: async (t) => {
      const l = await t.pg.locator(TIPO).evaluateAll((x) => x.map((e) => ({ s: e.innerText.trim(), r: e.getBoundingClientRect().toJSON() })));
      t.igual(l.map((x) => x.s), ["Orçamento", "Venda avulsa", "Venda recorrente"], "tipos");
      t.certo(l.every((x) => x.r.height <= 48 && Math.abs(x.r.y - l[0].r.y) < 2 && x.r.width < 220), "não são três botões curtos na mesma linha");
    } },
    336: { confere: "Situação da negociação é campo, já preenchida", faz: async (t) => {
      t.igual(await valor(t, "Situação da negociação"), "Aprovada", "Nova venda");
      await (await campo(t, "Situação da negociação")).selectOption({ label: "Em andamento" }); t.igual(await valor(t, "Situação da negociação"), "Em andamento", "depois de trocar");
    } },
    337: { confere: "Número da venda vem preenchido e se troca", faz: async (t) => {
      t.certo(/^ORC-\d+$/.test(await valor(t, "Número da venda")), `o número vem ${await valor(t, "Número da venda") || "vazio"}`);
      await (await campo(t, "Número da venda")).fill("ORC-9000"); await t.pronta(300);
      t.igual(await valor(t, "Número da venda"), "ORC-9000", "depois de trocar"); 
    } },
    338: { confere: "A data vem com hoje e se troca, na venda e no orçamento", faz: async (t) => {
      for (const [rota, rotulo] of [[VENDA, "Data da venda"], [ORCAMENTO, "Data do orçamento"]]) {
        await abrir(t, rota); t.igual(await valor(t, rotulo), hoje(), rotulo);
        await porData(t, rotulo, "10/11/2026"); t.igual(await valor(t, rotulo), "10/11/2026", `${rotulo}, trocada`);
      }
    } },
    339: { confere: "Categoria financeira vem escolhida pelo nome e se troca", faz: async (t) => {
      const antes = await valor(t, "Categoria financeira");
      t.certo(antes && !/^(Sem categoria|Escolha|Categoria padrão|Padrão)/.test(antes), `a categoria vem como "${antes}"`);
      await t.clicar(await campo(t, "Categoria financeira")); const o = t.achar("[role=option]", /Contratos de manutenção/);
      t.certo(await o.count(), "a lista de categorias não abre"); await t.clicar(o); t.igual(await valor(t, "Categoria financeira"), "Contratos de manutenção", "depois de trocar");
    } },
    340: { confere: "Centro de custo é campo do formulário e abre a lista", faz: async (t) => {
      await t.clicar(await campo(t, "Centro de custo")); t.certo(await t.ha("[role=option], [role=listbox], [data-seletor-cadastro] input"), "o campo não abre a lista");
    } },
    341: { confere: "Vendedor responsável vem com quem cria e se troca", faz: async (t) => {
      t.igual(await valor(t, "Vendedor responsável"), "Marina Duarte", "ao abrir");
      const c = await campo(t, "Vendedor responsável"); await c.selectOption({ label: "Rafael Moura" }); t.igual(await valor(t, "Vendedor responsável"), "Rafael Moura", "depois de trocar");
    } },
    342: { confere: "O cliente escolhido mostra Abrir cadastro e o selo Inadimplente", faz: async (t) => {
      await escolherCliente(t, "Sorveteria Vento Sul");
      const a = t.achar(`[data-atalho-do-cliente]`); t.certo(await a.count(), "sem o atalho do cliente"); t.certo(/Abrir cadastro/.test(await t.texto(a)), "sem Abrir cadastro");
      t.certo(/\/clientes\//.test(await t.pg.locator("[data-atalho-do-cliente] a, a[data-atalho-do-cliente]").first().getAttribute("href") ?? ""), "Abrir cadastro não leva ao cliente");
      t.certo(await t.ha("[data-inadimplente]", "Inadimplente"), "o cliente com conta vencida não tem o selo");
      await abrir(t, VENDA); await escolherCliente(t, "Papelaria Folha Nova"); t.certo(!(await t.ha("[data-inadimplente]")), "o cliente em dia aparece como inadimplente");
    } },
    343: { confere: "Começa por tipo, situação, número, cliente e data", faz: async (t) => {
      const r = async (alvo) => { const c = await t.caixa(alvo); return { ...c, meio: c.y + c.height / 2 }; };
      const l = [await r("[data-tipo-venda]"), await lugar(t, "Situação da negociação"), await lugar(t, "Número da venda"), await r("input[aria-label='Pesquisar cliente']"), await lugar(t, "Data da venda"), await lugar(t, "Nome da venda")];
      t.certo(l[0].x < l[1].x && Math.abs(l[0].meio - l[1].meio) < 30 && l[1].meio < l[2].meio, "tipo e situação não abrem o formulário");
      t.certo(naMesmaLinha(l.slice(2, 5)) && daEsquerda(l.slice(2, 5)), "número, cliente e data não estão na mesma linha, nessa ordem");
      t.certo(l[5].y > l[4].y, "o nome vem antes do cliente");
    } },
    344: { confere: "Detalhar itens desligado: grava só com descrição e valor", faz: async (t) => {
      t.certo(!(await t.pg.locator("[data-detalhar-itens]").evaluate((e) => (e.matches("[role=switch]") ? e.getAttribute("aria-checked") === "true" : !!(e.checked ?? e.querySelector("input")?.checked)))), "Detalhar itens já vem ligado");
      const nome = `Visita do robô ${Date.now()}`; await vendaRapida(t, nome); await t.clicar("button", /^Salvar$/); await salvo(t);
      const s = await t.texto("[role=dialog], main"), id = idAberto(t); t.certo(await apagar(t, id), "a venda gravada não saiu");
      t.certo(/R\$ 120,00/.test(s), "a venda não ficou com o valor digitado");
    } },
    345: { confere: "Com Detalhar itens, produtos e serviços na mesma tabela", faz: async (t) => {
      await t.clicar("[data-detalhar-itens]"); await t.pronta(300);
      const pesquisar = "input[placeholder^='Pesquisar serviço ou produto']";
      for (const nome of ["Limpeza química de serpentina", "Contatora 25 A"]) {
        await t.clicar(pesquisar); await t.pg.keyboard.type(nome, { delay: 15 }); await t.pronta(500); await t.clicar("[data-itens-da-venda] button, [data-itens-da-venda] li", nome); await t.pronta(400);
        if (!(await t.ha(pesquisar))) await t.clicar("button", /Adicionar|Selecione ou crie/);
      }
      const l = await t.pg.locator("[data-itens-da-venda] [data-item-linha]").evaluateAll((x) => x.map((e) => ({ s: [...e.querySelectorAll("input,textarea")].map((y) => y.value).join(" ") + " " + e.innerText, dona: [...document.querySelectorAll("[role=table]")].findIndex((y) => y.contains(e)) })));
      t.igual(l.length, 2, "linhas na tabela de itens"); t.igual(l[0].dona, l[1].dona, "tabela de cada item");
      t.certo(/Limpeza química/.test(l[0].s) && /Serviço/.test(l[0].s) && /Contatora 25 A/.test(l[1].s) && /Produto/.test(l[1].s), `as linhas são: ${l.map((x) => x.s.replace(/\s+/g, " ").slice(0, 60)).join("; ")}`);
    } },
    346: { confere: "Um desconto só, em R$ ou %, sobre a venda inteira", faz: async (t) => {
      t.igual(await t.quantos("[data-desconto-valor]"), 1, "campos de desconto");
      await itemSimples(t, "Revisão", "200,00"); const d = t.pg.locator("[data-desconto-valor]");
      await d.fill("20,00"); await t.pronta(200); t.certo(/Total líquido \(R\$\) R\$ 180,00/.test(await total(t)), `R$ 20 de desconto dá ${await total(t)}`);
      await t.clicar(t.pg.locator("[data-totais-orcamento] button", { hasText: /^%$/ })); await d.fill("50"); await t.pronta(200);
      t.certo(/Total líquido \(R\$\) R\$ 100,00/.test(await total(t)), `50% de desconto dá ${await total(t)}`);
    } },
    347: { confere: "Total da venda: itens menos desconto igual a total líquido, numa linha", faz: async (t) => {
      await itemSimples(t, "Revisão", "200,00");
      t.certo(/Total da venda Itens \(R\$\) 200,00 [−–-] Desconto \(R\$\) 0,00 = Total líquido \(R\$\) R\$ 200,00/.test(await total(t)), `a faixa diz: ${await total(t)}`);
      const y = []; for (const x of ["Itens (R$)", "Desconto (R$)", "Total líquido (R$)"]) y.push((await t.pg.locator("[data-totais-orcamento]").getByText(x, { exact: true }).first().boundingBox()).y);
      t.certo(Math.max(...y) - Math.min(...y) < 12, "os números não estão na mesma linha");
    } },
    348: { confere: "Na venda de produto há Frete, que soma no total", faz: async (t) => {
      t.certo(!(await t.ha("[data-frete]")), "o Frete aparece na venda de serviço");
      await abrir(t, PRODUTO); await itemSimples(t, "Peça avulsa", "100,00");
      const f = t.achar("[data-frete]"); t.certo(await f.count(), "sem o campo Frete");
      await (await f.first().evaluate((e) => e.matches("input")) ? f.first() : f.first().locator("input")).fill("15,00"); await t.pronta(200);
      t.certo(/Total líquido \(R\$\) R\$ 115,00/.test(await total(t)), `com R$ 15 de frete: ${await total(t)}`);
    } },
    349: { confere: "Conta de recebimento é campo da venda, com as contas da empresa", faz: async (t) => {
      await t.clicar(await campo(t, "Conta de recebimento")); await t.clicar("[role=option]", "Conta principal"); t.certo(/Conta principal/.test(await valor(t, "Conta de recebimento")), "a conta escolhida não fica no campo");
    } },
    350: { confere: "Vencimento vem com hoje e se troca", faz: async (t) => {
      t.igual(await valor(t, "Vencimento"), hoje(), "ao abrir"); await porData(t, "Vencimento", anoQueVem()); t.igual(await valor(t, "Vencimento"), anoQueVem(), "depois de trocar");
    } },
    351: { confere: "Editar parcelas ajusta data, valor e forma de cada uma", faz: async (t) => {
      await itemSimples(t, "Instalação", "300,00"); await t.pg.locator("[data-parcelas-orcamento]").selectOption("3"); await t.pronta(300);
      await t.clicar("[data-editar-parcelas]");
      const l = t.pg.locator("[data-parcelas-da-venda] tbody tr"); t.igual(await l.count(), 3, "parcelas");
      t.ordem((await t.pg.locator("[data-parcelas-da-venda] thead th").allInnerTexts()).map((x) => x.trim().toLowerCase()), ["vencimento", "forma", /^percentual/, /^valor/], "colunas das parcelas");
      const p = l.nth(0); await p.locator("select:visible").first().selectOption({ label: "PIX" });
      await p.locator("input[type=text]:visible").last().fill("150,00"); await p.locator("input[type=text]:visible").first().fill(anoQueVem()); await t.pg.keyboard.press("Tab"); await t.pronta(200);
      const v = await p.locator("input:visible, select:visible").evaluateAll((x) => x.map((e) => e.selectedOptions?.[0]?.text ?? e.value));
      t.certo(v.includes(anoQueVem()) && v.includes("PIX") && v.includes("150,00"), `a parcela ficou ${v.join(", ")}`);
    } },
    352: { confere: "Seção própria com forma, conta, percentual, valor, condição e vencimento numa linha", faz: async (t) => {
      await itemSimples(t, "Revisão", "200,00");
      t.certo(await t.ha("[data-pagamento-venda] h2, [data-pagamento-venda] h3", "Informações de pagamento"), "sem a seção Informações de pagamento");
      const l = []; for (const c of ["Forma de pagamento", "Conta de recebimento", "Percentual \\(%\\)", "Valor \\(R\\$\\)", "Condição de pagamento", "Vencimento"]) l.push(await lugar(t, c));
      t.certo(naMesmaLinha(l) && daEsquerda(l), "os seis campos não estão na mesma linha, nessa ordem");
      t.igual([await valor(t, "Percentual \\(%\\)"), await valor(t, "Valor \\(R\\$\\)")], ["100,00", "200,00"], "percentual e valor à vista");
    } },
    353: { confere: "Observações de pagamento em seção própria, que abre e fecha", faz: async (t) => {
      const b = "[data-bloco-recolhido=observacoes-pagamento]"; t.certo(!(await t.ha(`${b} textarea`)), "a seção já vem aberta");
      await t.clicar(`${b} summary`); t.certo(await t.ha(`${b} textarea`), "não abre"); await t.clicar(`${b} summary`); t.certo(!(await t.ha(`${b} textarea`)), "não fecha");
    } },
    354: { confere: "Informações fiscais aberta, com a natureza de operação preenchida", faz: async (t) => {
      await abrir(t, PRODUTO); await itemSimples(t, "Peça avulsa", "100,00");
      const b = "[data-bloco-recolhido=informacoes-fiscais]"; t.certo(await t.pg.locator(b).evaluate((e) => e.open), "Informações fiscais abre fechada");
      t.certo(await t.ha("[data-natureza-venda]"), "sem Natureza de operação");
      t.igual(await valor(t, "Natureza de operação"), "Venda a não contribuinte", "natureza"); t.certo(await t.ha("[data-observacao-nota]"), "sem as observações da nota");
    } },
    355: { confere: "Cancelar à esquerda, Salvar à direita, no rodapé preso", faz: async (t) => {
      await t.rolar(900);
      const c = await t.caixa("[data-rodape-orcamento] button, button, a", /^Cancelar$/), s = await t.caixa("[data-salvar-orcamento]");
      t.certo(c.x < 200 && s.x > 1000 && Math.abs(c.y - s.y) < 8 && s.y > 780, `Cancelar em x ${Math.round(c.x)}, Salvar em x ${Math.round(s.x)}`);
    } },
    356: { confere: "A seta do Salvar traz Salvar e criar outra e Salvar e imprimir, e as duas funcionam", faz: async (t) => {
      t.igual(await t.menu("[data-salvar-mais]"), ["Salvar e criar outra venda", "Salvar e imprimir"], "seta do Salvar"); await t.esc();
      const ids = []; t.pg.on("response", async (r) => { if (r.request().method() === "POST" && /\/api\/orcamentos$/.test(new URL(r.url()).pathname)) ids.push((await r.json().catch(() => ({}))).id); });
      await vendaRapida(t, "Venda do robô, primeira"); await t.menu("[data-salvar-mais]"); await t.clicar("[role=menuitem]", "Salvar e criar outra venda"); await t.pronta(1200);
      const [de, titulo, desc] = [t.rota(), await t.janela(), await t.pg.locator("[data-descricao-simples]").inputValue().catch(() => null)];
      let doc = "";
      if (desc === "") {
        await vendaRapida(t, "Venda do robô, segunda"); await t.menu("[data-salvar-mais]");
        const nova = t.ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
        await t.clicar("[role=menuitem]", "Salvar e imprimir"); const p = await nova; doc = p ? p.url() : t.pg.url(); await p?.close(); await t.pronta(500);
      }
      for (const id of ids.filter(Boolean)) await apagar(t, id);
      t.certo(/^Nova venda/.test(titulo) && desc === "", `Salvar e criar outra venda deixa em ${de}, com a descrição ${JSON.stringify(desc)}`);
      t.certo(/imprimir/.test(doc), `Salvar e imprimir abre ${doc}`);
    } },
    357: { confere: "Salvar e emitir nota fiscal grava a venda e segue para a nota", faz: async (t) => {
      await escolherCliente(t, "Sorveteria Vento Sul"); await itemSimples(t, "Venda do robô com nota", "90,00"); await porData(t, "Data da venda", anoQueVem()); await porData(t, "Vencimento", anoQueVem());
      await t.clicar("button", "Salvar e emitir nota fiscal"); await t.pg.waitForURL((u) => !/\/novo/.test(u.pathname), { timeout: 12_000 }); await t.pronta(900);
      t.certo(/Emitir NFS-e/.test(`${await t.janela()} ${await t.texto("[role=dialog], main")}`), `foi para ${t.rota()}, ${await t.janela()}`);
    } },
    358: { confere: "O botão se chama Salvar no orçamento, na venda avulsa e no contrato", faz: async (t) => {
      for (const nome of ["Orçamento", "Venda avulsa", "Venda recorrente"]) {
        await abrir(t, ORCAMENTO); if (nome !== "Orçamento") await tipo(t, nome); await t.pronta(500);
        const b = await t.textos("button[type=submit]"); t.igual(b.filter((x) => /salvar|criar/i.test(x)), ["Salvar"], nome);
      }
    } },
    359: { confere: "Alt + V abre a nova venda", rota: "/orcamentos?pagina=1", faz: async (t) => {
      await t.pg.keyboard.press("Alt+KeyV"); await t.pg.waitForURL(/orcamentos\/novo\?venda=avulsa/, { timeout: 6000 }).catch(() => {}); await t.pronta(500);
      t.certo(/^Nova venda/.test(await t.janela()), `Alt + V fica em ${t.rota()}`);
    } },
  }),
}];
