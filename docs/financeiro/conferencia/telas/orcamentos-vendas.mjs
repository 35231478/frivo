// Orçamentos e vendas (lista): linhas 314 a 333, 670, 698, 700 e 701. Dados: sementes/d.ts (ORC-2341 a ORC-2345).
// `pagina=1` na rota: sem ele, a lista reabre com o filtro que a pessoa deixou no dia.
const LISTA = "/orcamentos?pagina=1";
const [RASCUNHO, APROVADO, VENDA, VENDA_ENVIADA, MES_PASSADO] = ["ORC-2341", "ORC-2342", "ORC-2343", "ORC-2344", "ORC-2345"];
const QUADROS = ["Cancelados", "Previstos", "Aprovados", "Total do período"];

const linha = (t, codigo) => t.pg.locator("tbody tr", { hasText: codigo });
const botao = (t, texto) => t.pg.locator("main button", { hasText: new RegExp(`^\\s*${texto}\\s*$`) });
const acoes = (t, codigo) => t.menu(linha(t, codigo).locator("button", { hasText: "Ações" }));
/** Espera até 6 s a condição valer (a janela ou a tela que o clique abre ainda chegando) */
const ate = async (t, cond) => { for (let i = 0; i < 60 && !(await cond().catch(() => false)); i++) await t.pg.waitForTimeout(100); await t.pronta(300); };
/** Escolhe em Ações e espera a janela ou a tela que abre */
const item = async (t, codigo, nome) => {
  await acoes(t, codigo); const de = t.rota(); await t.clicar("[role=menuitem]", new RegExp(`^${nome}$`));
  await ate(t, async () => t.rota() !== de || await t.janela() !== "");
};
/** Marca as linhas (o mouse sai de perto do menu lateral, que abre por cima da caixa) */
const marcar = async (t, ...codigos) => {
  for (const c of codigos) { await t.pg.mouse.move(700, 600); await t.pg.waitForTimeout(250); await t.clicar(linha(t, c).locator("input[type=checkbox]")); }
};
const centro = async (t, alvo) => { const c = await t.caixa(alvo); return { x: c.x, y: c.y + c.height / 2, alto: c.y, pe: c.y + c.height }; };
const quadros = (t) => t.pg.locator("[data-quadros-orcamentos] [data-card-caixa]").evaluateAll((l) => l.map((e) => {
  const b = e.querySelector("[data-card]"), r = e.getBoundingClientRect();
  return { texto: b.innerText.replace(/\s+/g, " ").trim(), marcado: b.getAttribute("aria-pressed") === "true", x: Math.round(r.x), y: Math.round(r.y), l: Math.round(r.width) };
}));
const pesquisar = async (t, texto) => { await t.pg.locator("main input[type=search], main input[placeholder=Pesquisar]").first().fill(texto); await t.pg.keyboard.press("Enter"); await t.pronta(600); };
/** Um orçamento novo, com o link já mandado ao cliente (Clonar, Salvar, Enviar › Copiar link). Devolve o número */
const criarEnviado = async (t) => {
  await item(t, RASCUNHO, "Clonar");
  await t.clicar("button", /^Salvar$/);
  await t.pg.waitForURL(/\/orcamentos\/(?!novo)/, { timeout: 8000 }); await t.pronta(300);
  const codigo = (await t.texto("[role=dialog], main")).match(/ORC-\d+/)[0];
  await t.ir(LISTA);
  await t.clicar(linha(t, codigo).locator("[data-enviar-da-lista]"));
  await t.clicar("[role=dialog] button", "Copiar link");
  await t.ir(LISTA);
  t.certo(/Enviado/.test(await t.texto(linha(t, codigo))), `depois de Copiar link, ${codigo} não aparece como Enviado`);
  return codigo;
};
const confirmar = async (t, sim, digitar) => {
  if (digitar) await t.pg.locator("[role=dialog] input, [role=alertdialog] input").last().fill(digitar);
  await t.clicar(t.pg.locator("[role=dialog] button, [role=alertdialog] button", { hasText: sim }).last());
  await t.pronta(700);
};

/** O cartão no meio da tela, onde o clique o deixa: a volta se compara na mesma rolagem */
const noMeio = async (t, alvo) => { await t.achar(alvo).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await t.pg.waitForTimeout(300); };

export default [{
  id: "orcamentos-e-vendas", nome: "Orçamentos e vendas (lista)", rota: LISTA,
  retrato: {
    menus: [["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Mais filtros", "main button", "Mais filtros"], ["Ações da linha", "tbody button", "Ações"]],
    cliques: [["Nova venda de produto", "main a", "Nova venda de produto"], ["Nova venda de serviço", "main a", "Nova venda de serviço"], ["Novo orçamento", "main a", "Novo orçamento"], ["Mandar da lista", "tbody [data-enviar-da-lista]:not([disabled])"], ["Abrir a linha", "tbody tr td a", /^ORC-/]],
    volta: { antes: async (t) => { await t.clicar(botao(t, "Orçamentos")); }, abrir: async (t) => { await t.clicar(linha(t, RASCUNHO).locator("a").first()); } },
    celular: {
      menus: [["Mais ações", "main button:is([aria-label='Mais ações'], [aria-label='Mais opções'])"], ["Mais filtros", "main button", "Mais filtros"]], cliques: [["Abrir o cartão", "main li a"]],
      volta: { antes: async (t) => { await t.clicar(botao(t, "Orçamentos")); await noMeio(t, "main li a"); }, abrir: async (t) => { await t.clicar("main li a"); } },
    },
  },
  linhas: {
    314: { confere: "Nova venda de produto e Nova venda de serviço à vista, antes de Novo orçamento; cada uma abre o formulário no seu tipo", faz: async (t) => {
      t.ordem(await t.textos("[data-topo-orcamentos] a, [data-topo-orcamentos] button"), ["Nova venda de produto", "Nova venda de serviço", "Novo orçamento"], "botões do topo");
      const [a, b, c] = [await centro(t, t.achar("main a", "Nova venda de produto")), await centro(t, t.achar("main a", "Nova venda de serviço")), await centro(t, t.achar("main a", "Novo orçamento"))];
      t.certo(a.x < b.x && b.x < c.x && Math.abs(a.y - c.y) < 6, "os três botões não estão na mesma linha, nessa ordem");
      for (const [nome, tipo] of [["Nova venda de produto", "Produto"], ["Nova venda de serviço", "Serviço"]]) {
        await t.ir(LISTA); await t.clicar("main a", nome); await t.pronta(600);
        t.certo(/^Nova venda/.test(await t.janela()), `${nome} abre ${await t.janela() || t.rota()}`);
        t.igual(await t.pg.locator("[data-tipo-simples]").evaluate((e) => e.selectedOptions[0].text), tipo, `${nome}: tipo do item`);
      }
    } },
    315: { confere: "Imprimir à vista no topo e imprime a lista", faz: async (t) => {
      const topo = t.pg.locator("[data-topo-orcamentos]").locator("button, a").filter({ hasText: /^\s*Imprimir\s*$/ });
      t.certo(await t.ha(topo), `no topo há ${(await t.textos("[data-topo-orcamentos] a, [data-topo-orcamentos] button")).slice(0, 5).join(", ")}; Imprimir só dentro de Mais ações`);
      await t.clicar(topo);
      t.certo(await t.pg.evaluate(() => window.__imprimiu), "o botão Imprimir não chama a impressão");
    } },
    316: { confere: "Todos, Vendas e Orçamentos à vista, filtrando a lista", faz: async (t) => {
      const selos = async () => [...new Set((await t.textos("tbody tr")).map((x) => (/ Venda /.test(` ${x} `) ? "Venda" : "Orçamento")))].sort();
      const tres = [await centro(t, botao(t, "Todos")), await centro(t, botao(t, "Vendas")), await centro(t, botao(t, "Orçamentos"))];
      t.certo(tres[0].x < tres[1].x && tres[1].x < tres[2].x && Math.abs(tres[0].y - tres[2].y) < 3, "os três botões não estão lado a lado");
      t.igual(await selos(), ["Orçamento", "Venda"], "Todos");
      await t.clicar(botao(t, "Vendas")); t.igual(await selos(), ["Venda"], "Vendas");
      await t.clicar(botao(t, "Orçamentos")); t.igual(await selos(), ["Orçamento"], "Orçamentos");
      await t.clicar(botao(t, "Todos")); t.igual(await selos(), ["Orçamento", "Venda"], "Todos de novo");
    } },
    317: { confere: "Mais filtros tem Produto/Serviço e Tipo de item, e os dois filtram", faz: async (t) => {
      t.ordem(await t.menu("main button", "Mais filtros"), ["Produto/Serviço", "Tipo de item"], "Mais filtros");
      await t.clicar("[role=menuitem]", "Produto/Serviço");
      const op = t.achar("[data-opcao-chip]", /Capacitor 45/);
      if (!(await op.count())) await t.pg.locator("[data-lista-chip] input").last().fill("Capacitor 45");
      await t.clicar("[data-opcao-chip]", /Capacitor 45/); await t.pronta(500);
      t.certo(await t.ha("tbody tr", VENDA) && !(await t.ha("tbody tr", RASCUNHO)), `Produto/Serviço não filtra: ${(await t.textos("tbody tr")).join(" | ")}`);
      await t.ir(LISTA); await t.menu("main button", "Mais filtros"); await t.clicar("[role=menuitem]", "Tipo de item");
      await t.pg.getByLabel("Tipo de item").locator("visible=true").last().selectOption({ label: "Com produto" }); await t.pronta(600);
      t.certo(await t.ha("tbody tr", VENDA) && !(await t.ha("tbody tr", RASCUNHO)), "Tipo de item: Com produto não filtra");
      await t.temTexto("Tipo de item: Com produto");
    } },
    318: { confere: "O período vale pela data do orçamento ou da venda", faz: async (t) => {
      await t.clicar(botao(t, "Todos"));
      t.certo(!(await t.ha("tbody tr", MES_PASSADO)), "a venda com data do mês passado aparece neste mês");
      await t.clicar("main button[aria-label='Período anterior']");
      t.certo(await t.ha("tbody tr", MES_PASSADO), "a venda com data do mês passado não aparece no mês dela");
      t.certo(/^15\//.test(await t.texto(linha(t, MES_PASSADO).locator("td").nth(1))), "a coluna Data não traz a data da venda");
    } },
    319: { confere: "Quatro quadros iguais, com quantidade e valor, sempre à vista", faz: async (t) => {
      for (const onde of ["mês com registros", "pesquisa sem resultado", "mês vazio"]) {
        if (onde === "pesquisa sem resultado") await pesquisar(t, "zzz nada");
        if (onde === "mês vazio") { await t.ir(LISTA); for (let i = 0; i < 3; i++) await t.clicar("main button[aria-label='Período seguinte']"); }
        const q = await quadros(t);
        t.igual(q.length, 4, `${onde}: quadros`);
        t.certo(q.every((x) => /\(\d+\) R\$ [\d.]+,\d\d$/.test(x.texto)), `${onde}: ${q.map((x) => x.texto).join(" | ")}`);
        t.certo(Math.max(...q.map((x) => x.l)) - Math.min(...q.map((x) => x.l)) <= 2 && q.every((x) => x.y === q[0].y), `${onde}: os quadros não são iguais: ${q.map((x) => x.l)}`);
      }
      t.certo(parseFloat(await t.estilo("[data-quadros-orcamentos] [data-card] > :last-child", "fontSize")) >= 16, "o valor não está em destaque");
    } },
    320: { confere: "Cancelados, Previstos, Aprovados e Total do período, e cada um filtra", faz: async (t) => {
      t.igual((await quadros(t)).map((q) => q.texto.replace(/ \(.*/, "")), QUADROS);
      await t.clicar("[data-card=APROVADO]");
      const l = await t.textos("tbody tr");
      t.certo(l.length && l.every((x) => /Aprovad[oa]/.test(x)), `Aprovados mostra ${l.join(" | ")}`);
      await t.clicar("[data-card=TOTAL]"); t.certo(await t.ha("tbody tr", RASCUNHO), "Total do período não volta à lista toda");
    } },
    321: { confere: "0 registros selecionados sempre acima da tabela, com os botões apagados até marcar", faz: async (t) => {
      const barra = t.pg.getByText(/^0 registros? selecionados?$/).locator("visible=true");
      t.certo(await barra.count(), "não aparece 0 registros selecionados");
      const b = await barra.first().boundingBox(), th = await t.caixa("main thead");
      t.certo(b.y < th.y && th.y - b.y < 60, "a barra não está logo acima da tabela");
      const lote = ["Gerar notas fiscais de serviço", "Excluir", "Imprimir"];
      for (const n of lote) t.certo(await botao(t, n).last().isDisabled(), `${n} está ligado sem nada marcado`);
      await marcar(t, RASCUNHO); await t.temTexto(/1 registro selecionado/);
      for (const n of lote) t.certo(await botao(t, n).last().isEnabled(), `${n} segue apagado com um marcado`);
    } },
    322: { confere: "Gerar notas fiscais de serviço dos marcados", faz: async (t) => {
      await marcar(t, RASCUNHO, APROVADO, VENDA_ENVIADA);
      await t.clicar(botao(t, "Gerar notas fiscais de serviço"));
      t.certo(/^Gerar notas fiscais de serviço de 3/.test(await t.janela()), `abriu ${await t.janela() || "nada"}`);
      t.certo(await t.ha("[role=dialog] button", "Gerar notas fiscais de serviço de 3"), "a janela não tem o botão que gera as três");
      await t.clicar("[role=dialog] button", "Cancelar"); t.igual(await t.janela(), "", "depois de Cancelar");
    } },
    323: { confere: "Imprimir os marcados abre os documentos", faz: async (t) => {
      await marcar(t, RASCUNHO, APROVADO, VENDA_ENVIADA);
      const [p] = await Promise.all([t.ctx.waitForEvent("page", { timeout: 8000 }), t.clicar(botao(t, "Imprimir").last())]);
      const corpo = p.locator("body");
      await corpo.getByText("2344").first().waitFor({ timeout: 8000 });
      const s = await corpo.innerText(); await p.close();
      for (const n of ["2341", "2342", "2344"]) t.certo(s.includes(n), `a impressão não traz o ${n}`);
    } },
    324: { confere: "Excluir os marcados, com confirmação, também o que já foi mandado", faz: async (t) => {
      const codigo = await criarEnviado(t);
      await marcar(t, codigo, APROVADO); await t.clicar(botao(t, "Excluir").last());
      t.igual(await t.janela(), "Excluir 2 orçamentos", "janela");
      await confirmar(t, /^Excluir 2$/, "2");
      const s = await t.texto("body"); await t.ir(LISTA);
      t.certo(!(await t.ha("tbody tr", codigo)), `${codigo}, já mandado ao cliente, não saiu: ${s.slice(-300)}`);
      t.certo(await t.ha("tbody tr", APROVADO), "o aprovado, que tem o aceite do cliente, saiu");
    } },
    325: { confere: "Data e Número são as primeiras colunas", faz: async (t) => {
      const c = await t.colunas(); t.igual(c.filter((x) => !/^Selecionar/.test(x)).slice(0, 2), ["Data", "Número"], "primeiras colunas");
    } },
    326: { confere: "A coluna Nota fiscal mostra a nota ou o que falta emitir", faz: async (t) => {
      const i = (await t.pg.locator("main thead th").allInnerTexts()).findIndex((x) => /Nota fiscal/i.test(x));
      t.certo(i > 0, "não há coluna Nota fiscal");
      const cel = (c) => linha(t, c).locator("td").nth(i);
      t.igual(await t.texto(cel(VENDA)), "Emitir NF-e", "venda aprovada de produto"); t.igual(await t.texto(cel(RASCUNHO)), "—", "rascunho");
      await t.clicar(cel(VENDA).locator("a, button")); await t.pronta(600);
      t.certo(await t.ha("[role=dialog] button, main button", "Emitir NF-e") && /Capacitor para o balcão/.test(await t.janela()), `Emitir NF-e abre ${t.rota()}, sem o botão de emitir`);
    } },
    327: { confere: "Selo Venda ou Orçamento embaixo do nome do cliente", faz: async (t) => {
      for (const [codigo, selo] of [[VENDA, "Venda"], [RASCUNHO, "Orçamento"]]) {
        const l = linha(t, codigo), nome = await l.getByText("Papelaria Folha Nova").first().boundingBox(), s = await l.getByText(selo, { exact: true }).first().boundingBox().catch(() => null);
        t.certo(s && s.y >= nome.y + nome.height - 4, `${codigo}: sem o selo ${selo} embaixo do cliente`);
      }
    } },
    328: { confere: "Ações com Editar, Enviar, Clonar, Imprimir, Excluir e Criar venda", faz: async (t) => {
      const itens = await acoes(t, APROVADO);
      t.igual([...itens].sort(), ["Clonar", "Criar venda", "Editar", "Enviar", "Excluir", "Imprimir"], "Ações do orçamento");
      t.igual(itens.slice(0, 4), ["Editar", "Enviar", "Clonar", "Imprimir"], "primeiros itens"); await t.esc();
      await item(t, RASCUNHO, "Clonar"); t.certo(/^Novo orçamento/.test(await t.janela()), `Clonar abre ${await t.janela() || t.rota()}`); await t.temTexto("Papelaria Folha Nova", "[role=dialog], main");
      await t.ir(LISTA); await item(t, RASCUNHO, "Editar"); t.certo(/\/editar/.test(t.rota()), `Editar leva a ${t.rota()}`);
      await t.ir(LISTA); await item(t, RASCUNHO, "Enviar"); t.igual(await t.janela(), `Enviar orçamento ${RASCUNHO}`, "Enviar");
    } },
    329: { confere: "O avião abre o envio, sem sair da lista", faz: async (t) => {
      await t.clicar(linha(t, VENDA_ENVIADA).locator("[data-enviar-da-lista]"));
      t.igual(await t.janela(), `Enviar venda ${VENDA_ENVIADA}`, "janela");
      t.ordem(await t.textos("[role=dialog] button"), [/e-mail/, "WhatsApp", "Copiar link"], "canais");
      t.certo(t.rota().startsWith("/orcamentos?"), `saiu da lista para ${t.rota()}`);
    } },
    330: { confere: "Excluir apaga o orçamento já mandado, com confirmação", faz: async (t) => {
      const codigo = await criarEnviado(t);
      await item(t, codigo, "Excluir");
      t.certo(/Excluir/.test(await t.janela()) && (await t.texto("[role=dialog], [role=alertdialog]")).includes(codigo), `a pergunta é ${await t.janela() || "nenhuma"}`);
      await confirmar(t, /^Excluir/);
      await t.ir(LISTA); t.certo(!(await t.ha("tbody tr", codigo)), `${codigo} continua na lista depois de Excluir`);
    } },
    331: { confere: "Criar venda, do orçamento aprovado, abre a venda preenchida", faz: async (t) => {
      await item(t, APROVADO, "Criar venda");
      t.certo(/^Nova venda/.test(await t.janela()), `abriu ${await t.janela() || t.rota()}`);
      await t.temTexto("Papelaria Folha Nova", "[role=dialog], main");
      const valores = await t.pg.locator("input, textarea").evaluateAll((l) => l.map((e) => e.value));
      t.certo(valores.includes("Troca do termostato da loja") && valores.some((v) => /515,50/.test(v)), "o item e o valor do orçamento não vieram");
      for (const c of [/^Forma de pagamento/, /^Conta de recebimento/, /^Categoria financeira/, /^Centro de custo/]) t.certo(await t.ha("label", c), `sem o campo ${c}`);
    } },
    332: { confere: "A venda já mandada abre para editar, sem Reabrir", faz: async (t) => {
      for (const codigo of [VENDA_ENVIADA, VENDA]) {
        await t.ir(LISTA); await item(t, codigo, "Editar");
        t.certo(/\/editar/.test(t.rota()), `${codigo}: Editar leva a ${t.rota()}`);
        const nome = t.pg.locator("[data-nome-orcamento]").first();
        t.certo(await nome.isEditable() && await t.ha("button", /^Salvar/), `${codigo}: o formulário não deixa editar`);
      }
    } },
    333: { confere: "Sem resultado, o cabeçalho fica e a mensagem diz que nada foi encontrado (guia de linguagem, telas-sem-dado.md)", faz: async (t) => {
      const antes = await t.colunas(); await pesquisar(t, "zzz nada");
      t.igual(await t.colunas(), antes, "cabeçalho"); await t.temTexto(/Nenhum resultado (encontrado|para “zzz nada”)/);
    } },
    670: { confere: "Total do período já vem marcado", faz: async (t) => {
      t.igual((await quadros(t)).filter((q) => q.marcado).map((q) => q.texto.replace(/ \(.*/, "")), ["Total do período"], "quadro marcado ao abrir");
    } },
    698: { confere: "Pesquisar e o botão de filtros na linha dos filtros, embaixo do título, em Orçamentos e em Contratos", faz: async (t) => {
      for (const [rota, itens] of [[LISTA, ["button[aria-label='Período anterior']", "input[placeholder=Pesquisar]", botao(t, "Vendas"), botao(t, "Mais filtros")]], ["/contratos?pagina=1", ["input[placeholder=Pesquisar]", botao(t, "Filtrar")]]]) {
        await t.ir(rota);
        const titulo = await centro(t, "main h1"), c = [];
        for (const i of itens) c.push(await centro(t, typeof i === "string" ? `main ${i}` : i));
        t.certo(c.every((x, i) => Math.abs(x.y - c[0].y) < 12 && (!i || x.x > c[i - 1].x)), `${rota}: os filtros não estão na mesma linha, nessa ordem`);
        t.certo(c[0].alto > titulo.pe, `${rota}: a pesquisa está na linha do título`);
      }
    } },
    700: { confere: "Período, Pesquisar no período selecionado e Tipo de negociação em cima de cada campo", faz: async (t) => {
      for (const [rotulo, campo] of [["Período", t.pg.locator("main button[aria-label='Período anterior']")], ["Pesquisar no período selecionado", t.pg.locator("main input[placeholder=Pesquisar]")], ["Tipo de negociação", botao(t, "Todos")]]) {
        const r = await t.pg.locator("main").getByText(rotulo, { exact: true }).locator("visible=true").first().boundingBox().catch(() => null);
        const c = await t.caixa(campo);
        t.certo(r && r.y + r.height <= c.y + 2 && c.y - r.y < 40 && Math.abs(r.x - c.x) < 14, `sem o rótulo ${rotulo} em cima do campo`);
      }
    } },
    701: { confere: "Colunas na ordem do Conta Azul, com Valor antes de Situação", faz: async (t) => {
      t.ordem(await t.colunas(), ["Data", "Número", "Cliente", /^Valor ?\(R\$\)$/, "Situação", "Nota fiscal"], "colunas");
    } },
  },
}];
