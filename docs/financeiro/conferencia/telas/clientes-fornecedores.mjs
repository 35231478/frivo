// Clientes e fornecedores: a lista única (abas Clientes e Fornecedores) e o Novo cadastro em tela cheia. Dados de sementes/e.ts;
// o que uma conferência cria tem "Conferência" no nome e é apagado por ela.
import { escolher, escolherNaBusca, filtro, menuLateral, seguir, semFiltroLembrado, soEstas } from "./notas.mjs";
const CLIENTES = "/clientes", FORNECEDORES = "/clientes?perfil=fornecedores", NOVO = "/clientes/novo", NOVO_FORNECEDOR = "/clientes/novo?perfil=fornecedor";
const FORM = "form", geral = "[data-secao-cadastro=geral]";
const linha = async (t, texto) => { const l = t.achar("main tbody tr[data-linha]", texto).first(); t.certo(await l.count(), `a lista não tem ${texto} (rode a semente E)`); return l; };
const acoes = async (t, texto) => t.menu((await linha(t, texto)).locator("button", { hasText: "Ações" }));
const buscar = (t, rota, texto) => t.ir(`${rota}${rota.includes("?") ? "&" : "?"}busca=${encodeURIComponent(texto)}`);
const api = (t, metodo, rota, data) => t.pg.request[metodo](new URL(rota, t.pg.url()).href, { data });
const criar = { cliente: (nome) => ["/api/clientes", { tipoPessoa: "JURIDICA", nome, nomeFantasia: nome }], fornecedor: (nome) => ["/api/cadastros/fornecedores", { nome }] };
/** Apaga o que a conferência criou e ficou para trás */
async function limpar(t, tipo, nome) {
  await buscar(t, tipo === "cliente" ? CLIENTES : FORNECEDORES, nome);
  for (const id of await t.pg.locator("main tbody tr[data-linha]").filter({ hasText: nome }).evaluateAll((l) => l.map((e) => e.dataset.linha.replace(/^\w+:/, "")))) await api(t, "delete", tipo === "cliente" ? `/api/clientes/${id}/excluir` : `/api/cadastros-perfis/fornecedor/${id}`);
}
const confirmar = (t, texto) => t.clicar("[role=dialog] button, [role=alertdialog] button", texto);
const seccao = async (t, id) => { const s = t.achar(`[data-secao-cadastro=${id}]`).first(); t.certo(await s.count(), `sem a seção ${id}`); const b = s.locator("button").first(); if (await b.getAttribute("aria-expanded") !== "true") await t.clicar(b); return s; };
const rotulos = async (t, sel) => (await t.textos(`${sel} label, ${sel} legend, ${sel} [data-rotulo]`));
const temCampo = async (t, sel, nomes) => { const l = (await rotulos(t, sel)).map((x) => x.replace(/\*| Ajuda.*/g, "").trim()); for (const n of nomes) t.certo(l.includes(n), `falta o campo ${n}: ${l.join(", ")}`); };
const barraZerada = async (t) => { await t.temTexto(/0 registros? selecionados?/); const [b, h] = [await t.caixa("main :text-matches('0 registros? selecionados?')"), await t.caixa("main thead")]; t.certo(b.y < h.y, "a barra não está acima da tabela"); };
const imprime = async (t) => { await t.clicar("main button", /^\s*Imprimir\s*$/); await t.pg.waitForTimeout(200); t.certo(await t.pg.evaluate(() => window.__imprimiu), "Imprimir não chama a impressão"); };
/** Clica no título e vê a lista na ordem, com os vazios fora da conta; depois inverte */
const ordena = async (t, id) => {
  const valores = async () => (await t.pg.locator("main tbody tr[data-linha]").evaluateAll((l, id) => { const i = [...document.querySelectorAll("main thead th")].findIndex((e) => e.dataset.coluna === id); return l.map((r) => r.children[i]?.innerText.trim()); }, id)).filter((x) => x && x !== "-");
  t.certo(await t.ha(`main thead [data-ordenar=${id}]`), `a coluna ${id} não ordena`);
  await t.clicar(`main thead [data-ordenar=${id}]`); await t.pronta(500); const a = await valores(); await t.clicar(`main thead [data-ordenar=${id}]`); await t.pronta(500); const b = await valores();
  const certa = [...a].sort(); t.certo(a.length > 0 && [certa.join(), [...certa].reverse().join()].includes(a.join()), `${id} não ordena: ${a.join(" / ")}`); t.igual(b, [...a].reverse(), `${id} ao clicar de novo`);
};
/** Cria dois, marca os dois e exclui pela barra */
const excluirEmLote = (tipo, rota) => async (t) => {
  const nome = `Conferência lote ${tipo}`; await limpar(t, tipo, nome);
  try {
    for (const n of [1, 2]) { const r = await api(t, "post", ...criar[tipo](`${nome} ${n}`)); t.certo(r.ok(), `não criou o ${tipo} fictício (${r.status()})`); }
    await buscar(t, rota, nome); t.igual(await t.quantos("main tbody tr[data-linha]"), 2, "cadastros criados");
    for (const n of [1, 2]) await t.clicar((await linha(t, `${nome} ${n}`)).locator("input[type=checkbox]"));
    await t.temTexto(/2 registros selecionados/); await t.clicar("main button", /^\s*Excluir\s*$/); await t.pronta(300);
    const digitar = t.achar("[role=dialog] input[type=text], [role=dialog] input:not([type])").first(); if (await digitar.count()) await digitar.fill("2");
    await confirmar(t, /^\s*Excluir( 2)?\s*$/); await t.pronta(1000); await buscar(t, rota, nome);
    t.certo(!(await t.ha("main tbody tr[data-linha]", nome)), "os marcados continuam na lista depois de Excluir");
  } finally { await limpar(t, tipo, nome); }
};

export default semFiltroLembrado([{
  id: "clientes", nome: "Clientes (lista)", rota: CLIENTES,
  retrato: {
    menus: [["Importar", "main button", /^\s*Importar\s*$/], ["Exportar", "main button", /^\s*Exportar\s*$/], ["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Mais filtros", "main button", /^\s*Mais filtros\s*$/], ["Colunas (⊕)", "thead button[aria-label*='olunas']"], ["Ações da linha", "tbody tr:has-text('Academia') button", /^\s*Ações\s*$/]],
    cliques: [["Novo cadastro", "[data-novo-cliente]"], ["Primeira linha", "tbody tr:has-text('Academia') td[data-coluna=email], tbody tr:has-text('Academia') td:nth-child(5)"], ["Aba Fornecedores", "[data-aba-perfil=fornecedores]"], ["Quadro Inativo", "[data-card=inativo]"]],
    volta: { antes: async (t) => { await t.clicar("[data-card=todos]"); await t.pronta(500); await t.pg.evaluate(() => scrollTo(0, 0)); }, abrir: (t) => t.clicar("tbody tr:has-text('Rota Livre') td:nth-child(5)") },
    celular: { menus: [["Mais ações", "main button", /Mais (ações|opções)/], ["Mais filtros", "main button", /Mais filtros/]], cliques: [["Novo cadastro", "[data-novo-cliente]"], ["Primeiro cartão", "[data-cartoes] a"]], volta: undefined },
  },
  linhas: {
    438: { confere: "Novo cadastro, Importar, Imprimir e Exportar à vista no topo", faz: async (t) => {
      for (const x of ["Novo cadastro", "Importar", "Imprimir", "Exportar"]) { t.certo(await t.aVista(`main [title="${x}"], main button`, new RegExp(x)), `${x} não está à vista`); }
      t.certo((await t.menu("main button", /^\s*Importar\s*$/)).some((x) => /planilha/i.test(x)), "Importar não oferece a planilha"); await t.esc();
      await t.clicar("[data-novo-cliente]"); await t.pronta(500); t.igual(await t.janela(), "Novo cadastro", "Novo cadastro abre");
    } },
    439: { confere: "Imprimir imprime a lista", faz: imprime },
    440: { confere: "Exportar oferece CSV, XLSX e XML, e os três baixam", faz: async (t) => {
      for (const [x, fim] of [["CSV", "csv"], ["XLSX", "xlsx"], ["XML", "xml"]]) { const l = await t.menu("main button", /^\s*Exportar\s*$/); t.certo(l.some((i) => i.includes(x)), `Exportar tem ${l.join(", ")}`); const a = await t.baixar("[role=menuitem]", x); t.certo(a.endsWith(`.${fim}`), `${x} baixou ${a}`); await t.esc(); }
    } },
    441: { confere: "Três quadros com a contagem (Ativo, Inativo, Todos), que filtram a tabela", faz: async (t) => {
      const q = (await t.textos("[data-card]")).map((x) => x.split(" ")); t.igual(q.map((x) => x[0]), ["Ativo", "Inativo", "Todos"], "quadros"); const [a, i, n] = q.map((x) => Number(x[1])); t.igual(a + i, n, "Todos soma os dois");
      t.certo((await t.caixa("[data-card]")).y < (await t.caixa("main thead")).y, "os quadros não estão acima da tabela");
      await t.clicar("[data-card=inativo]"); await t.pronta(500); await soEstas(t, /Inativo/, "O quadro Inativo"); await linha(t, "Trigo Novo");
    } },
    442: { confere: "Mais filtros tem Cidade, UF e País, e cada um filtra a lista", faz: async (t) => {
      for (const [nome, id, valor, achado] of [["Cidade", "cidade", "Anápolis", /Rota Livre/], ["UF", "uf", "GO", /./], ["País", "pais", "Chile", /Andina/]]) {
        await t.ir(CLIENTES); await filtro(t, nome); await escolherNaBusca(t, `[data-filtro=${id}] button, button[data-filtro=${id}], button[aria-label="${nome}"]`, valor); await soEstas(t, achado, nome); if (id === "uf") t.certo(!(await t.ha("main tbody tr[data-linha]", "Andina")), "UF não filtra: o cadastro estrangeiro continua");
      }
    } },
    443: { confere: "Mais filtros tem Tipo de pessoa, que filtra a lista", faz: async (t) => {
      await filtro(t, "Tipo de pessoa"); const s = t.achar("[data-filtro=pessoa]").first(), l = (await s.locator("option").allInnerTexts()).slice(1);
      for (const x of [/ísica/, /urídica/, /strangeir/]) t.certo(l.some((i) => x.test(i)), `tipos: ${l.join(", ")}`); await s.selectOption({ label: l.find((x) => /ísica/.test(x)) }); await t.pronta(600); await soEstas(t, /Marlene Siqueira/, "Tipo de pessoa");
    } },
    444: { confere: "Mais filtros tem código, inscrição estadual e inscrição municipal, e cada um filtra a lista", faz: async (t) => {
      for (const [nome, id, v] of [["Código", "codigo", "RL-077"], ["Inscrição estadual", "ie", "102030405"], ["Inscrição municipal", "im", "998877"]]) { await t.ir(CLIENTES); await filtro(t, nome); await t.achar(`main input[data-filtro=${id}]`).first().fill(v); await t.pg.waitForTimeout(700); await t.pronta(400); await soEstas(t, /Rota Livre/, nome); }
    } },
    445: { confere: "Mais filtros tem a data do cadastro, que filtra a lista", faz: async (t) => {
      await filtro(t, "Data do cadastro"); const i = t.achar("[data-filtro=cadastroAte] input").first(); const d = new Date(Date.now() - 100 * 864e5).toLocaleDateString("pt-BR");
      await i.click(); await i.fill(d); await t.pg.keyboard.press("Enter"); await t.pg.keyboard.press("Tab"); await t.pronta(700); await soEstas(t, /Rota Livre/, "Data do cadastro");
    } },
    446: { confere: "A barra com a quantidade selecionada fica acima da tabela sem nada marcado", faz: barraZerada },
    447: { confere: "Excluir em lote apaga os clientes marcados", faz: excluirEmLote("cliente", CLIENTES) },
    448: { confere: "E-mail é coluna padrão", faz: async (t) => { const l = await t.colunas(); t.certo(l.includes("E-mail"), `colunas: ${l.join(", ")}`); await t.temTexto("contato@rotalivre.exemplo", "main tbody"); } },
    449: { confere: "Situação é coluna padrão", faz: async (t) => { const l = await t.colunas(); t.certo(l.includes("Situação"), `colunas: ${l.join(", ")}`); t.certo(/Ativo/.test(await (await linha(t, "Rota Livre")).innerText()), "a linha não diz a situação"); } },
    450: { confere: "Telefone ordena a lista", faz: (t) => ordena(t, "telefone") },
    451: { confere: "Botão Ações com Editar, Vender, Orçar, Inativar e Excluir (Serasa: sem o serviço no Frivo)", faz: async (t) => { const l = await acoes(t, "Rota Livre"); for (const x of ["Editar", "Inativar", "Vender", "Orçar", "Excluir"]) t.certo(l.includes(x), `falta ${x}: ${l.join(", ")}`); } },
    452: { confere: "Vender abre a venda nova com o cliente preenchido", faz: async (t) => { await acoes(t, "Rota Livre"); await escolher(t, "Vender"); await t.pg.waitForURL(/orcamentos\/novo/, { timeout: 8000 }).catch(() => {}); await t.pronta(800); t.igual(await t.janela(), "Nova venda", `Vender abre ${t.rota().split("?")[0]}`); await t.temTexto(/Cliente\*?.{0,30}Rota Livre/, "[role=dialog]"); } },
    453: { confere: "Excluir da linha apaga o cadastro sem uso", faz: async (t) => {
      const nome = "Conferência sem uso"; await limpar(t, "cliente", nome);
      try { await api(t, "post", ...criar.cliente(nome)); await buscar(t, CLIENTES, nome); await acoes(t, nome); await escolher(t, "Excluir"); await confirmar(t, /^\s*Excluir\s*$/); await t.pronta(800); await buscar(t, CLIENTES, nome); t.certo(!(await t.ha("main tbody tr[data-linha]", nome)), "o cadastro continua na lista"); } finally { await limpar(t, "cliente", nome); }
    } },
    454: { confere: "Sem resultado, o cabeçalho da tabela fica e a mensagem entra embaixo", faz: async (t) => { await buscar(t, CLIENTES, "nenhumtemestenome"); t.ordem(await t.colunas(), ["Nome", "E-mail", "Situação"], "cabeçalho com a lista vazia"); await t.temTexto(/Nenhum/, "main tbody"); } },
    699: { confere: "Pesquisar e Mais filtros ficam à esquerda, antes da faixa de totais", faz: async (t) => {
      const [p, m, f] = [await t.caixa("main [data-busca], main input[placeholder=Pesquisar]"), await t.caixa("main button", /^\s*Mais filtros\s*$/), await t.caixa("[data-card]")];
      t.certo(p.x < 400 && m.x > p.x && m.x < 720 && Math.abs(m.y - p.y) < 40, `Pesquisar está em ${Math.round(p.x)} e Mais filtros em ${Math.round(m.x)}`); t.certo(p.y < f.y, "estão depois da faixa");
    } },
    720: { confere: "Campo vazio mostra traço em CPF/CNPJ, e-mail e telefone", faz: async (t) => { const l = (await linha(t, "Marlene Siqueira")).locator("td"); const c = await t.pg.locator("main thead th").evaluateAll((x) => x.map((e) => e.dataset.coluna)); for (const id of ["documento", "email", "telefone"]) t.certo(/^[-–—]$/.test((await l.nth(c.indexOf(id)).innerText()).trim()), `${id} vazio mostra "${(await l.nth(c.indexOf(id)).innerText()).trim()}"`); } },
  },
}, {
  id: "novo-cadastro", nome: "Novo cadastro (cliente)", rota: NOVO,
  retrato: {
    antes: async (t) => { for (const s of ["adicionais", "fiscais", "enderecos", "cobranca"]) await seccao(t, s); },
    menus: [], cliques: [["Novo contato", "[data-secao-cadastro=contatos] button", "Novo contato"], ["Novo local", "[data-secao-cadastro=enderecos] button", "Novo local"], ["Papel Fornecedor", `${geral} label`, "Fornecedor"]],
  },
  linhas: {
    455: { confere: "O título é Novo cadastro, um só para cliente e fornecedor", faz: async (t) => { t.igual(await t.janela(), "Novo cadastro", "título do cliente"); await t.ir(NOVO_FORNECEDOR); t.igual(await t.janela(), "Novo cadastro", "título do fornecedor"); await temCampo(t, geral, ["Cliente", "Fornecedor"]); } },
    456: { confere: "Tipo de pessoa: jurídica, física e estrangeira", faz: async (t) => { t.igual((await t.pg.locator("select[name=tipoPessoa] option").allInnerTexts()).sort(), ["Estrangeira", "Pessoa física", "Pessoa jurídica"], "tipos"); await t.pg.selectOption("select[name=tipoPessoa]", { label: "Estrangeira" }); await t.pronta(); await temCampo(t, geral, ["País", "Documento"]); } },
    457: { confere: "O cadastro salva sem CPF nem CNPJ e aparece na lista", faz: async (t) => {
      const nome = "Conferência sem documento";
      try { await t.pg.fill("input[name=nomeFantasia]", nome); await t.clicar("button", /^\s*Salvar\s*$/); await t.pg.waitForURL((u) => !u.pathname.endsWith("/novo"), { timeout: 10_000 }).catch(() => {}); await t.pronta(500); await buscar(t, CLIENTES, nome); t.certo(await t.ha("main tbody tr[data-linha]", nome), "não salvou sem documento"); }
      finally { await limpar(t, "cliente", nome); }
    } },
    458: { confere: "Os papéis são Cliente e Fornecedor, sem Transportadora", decisao: "Transportadora fora do cadastro (22/12)", faz: async (t) => { await temCampo(t, geral, ["Cliente", "Fornecedor"]); await t.semTexto(/Transportadora/, geral); } },
    459: { confere: "Nome fantasia é obrigatório e vem primeiro; Razão social fica em Informações fiscais", faz: async (t) => {
      const l = await rotulos(t, geral); t.certo(l.some((x) => /^Nome fantasia ?\*/.test(x)), `Nome fantasia não é obrigatório: ${l.join(", ")}`); t.certo(!l.some((x) => /Razão social/.test(x)), "Razão social está em Dados gerais");
      await seccao(t, "fiscais"); await temCampo(t, "[data-secao-cadastro=fiscais]", ["Razão social"]); await t.clicar("button", /^\s*Salvar\s*$/); await t.pronta(400); t.igual(t.rota(), NOVO, "salvou sem o nome"); await t.temTexto(/obrigat|[Ii]nforme o nome/, geral);
    } },
    460: { confere: "Ao lado do CNPJ há o botão que busca os dados (Consultar dados, nome do guia)", faz: async (t) => { const [i, b] = [await t.caixa("input[name=cpfCnpj]"), await t.caixa("button", /^\s*Consultar dados\s*$/)]; t.certo(Math.abs(i.y + i.height / 2 - b.y - b.height / 2) < 12 && b.x > i.x, "o botão não está ao lado do CNPJ"); } },
    461: { confere: "Há Código do cadastro, opcional", faz: async (t) => { const l = await rotulos(t, geral); t.certo(l.some((x) => /^Código$/.test(x.trim())), `campos: ${l.join(", ")}`); } },
    462: { confere: "Há a data de abertura (jurídica) e a de nascimento (física)", faz: async (t) => { const s = "[data-secao-cadastro=adicionais]"; await seccao(t, "adicionais"); await temCampo(t, s, ["Data de abertura"]); await t.pg.selectOption("select[name=tipoPessoa]", { label: "Pessoa física" }); await t.pronta(); await temCampo(t, s, ["Data de nascimento"]); } },
    463: { confere: "Há RG na pessoa física", faz: async (t) => { await t.pg.selectOption("select[name=tipoPessoa]", { label: "Pessoa física" }); await seccao(t, "adicionais"); await temCampo(t, "[data-secao-cadastro=adicionais]", ["RG"]); } },
    464: { confere: "Uma página só, com seções que recolhem", faz: async (t) => {
      t.certo(!(await t.ha("[role=dialog] [role=tab]")), "o formulário tem abas"); t.ordem(await t.pg.locator("[data-secao-cadastro]").evaluateAll((l) => l.map((e) => e.dataset.secaoCadastro)), ["geral", "adicionais", "fiscais", "endereco", "contatos", "observacoes"], "seções");
      await t.clicar("[data-secao-cadastro=endereco] button"); t.certo(!(await t.ha("input[name=cep]")), "Endereço não recolhe"); await t.clicar("[data-secao-cadastro=endereco] button"); t.certo(await t.ha("input[name=cep]"), "Endereço não abre de novo");
    } },
    465: { confere: "Documento repetido avisa e oferece abrir o cadastro que já existe, sem criar outro", decisao: "o mesmo CPF ou CNPJ abre o cadastro que já existe (22/12)", faz: async (t) => {
      const doc = (await (async () => { await t.ir(CLIENTES); return (await (await linha(t, "Rota Livre")).innerText()).match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)[0]; })()); await t.ir(NOVO);
      await t.pg.fill("input[name=cpfCnpj]", doc); await t.pg.keyboard.press("Tab"); await t.pronta(1200); await t.temTexto(/Já existe o cadastro Rota Livre/, geral); t.certo(await t.ha("[role=dialog] a, [role=dialog] button", "Abrir cadastro"), "não oferece Abrir cadastro");
    } },
    466: { confere: "Cancelar à esquerda e um Salvar só à direita, no rodapé", faz: async (t) => { const [c, s] = [await t.caixa("button, a", /^\s*Cancelar\s*$/), await t.caixa("button", /^\s*Salvar\s*$/)]; t.certo(c.x < 200 && s.x > 1100 && Math.abs(c.y - s.y) < 6, `Cancelar em ${Math.round(c.x)}, Salvar em ${Math.round(s.x)}`); t.igual(await t.quantos("button", /^\s*Salvar/), 1, "botões Salvar"); } },
    467: { confere: "Editar abre a mesma tela cheia do cadastro novo", rota: CLIENTES, faz: async (t) => {
      await acoes(t, "Rota Livre"); await escolher(t, "Editar"); await t.pg.waitForURL(/\/editar/, { timeout: 8000 }).catch(() => {}); await t.pronta(500); const j = await t.caixa("[role=dialog]"); t.certo(j.width > 1380 && j.height > 850, `abre em ${t.rota()}, com ${Math.round(j.width)}×${Math.round(j.height)}`);
      t.ordem(await t.pg.locator("[data-secao-cadastro]").evaluateAll((l) => l.map((e) => e.dataset.secaoCadastro)), ["geral", "adicionais", "fiscais", "endereco"], "seções"); t.igual(await t.pg.inputValue("input[name=nomeFantasia]"), "Rota Livre", "nome preenchido"); t.certo(await t.aVista("button", /^\s*Salvar\s*$/), "sem Salvar à vista");
    } },
  },
}, {
  id: "fornecedores", nome: "Fornecedores", rota: FORNECEDORES,
  retrato: {
    menus: [["Exportar", "main button", /^\s*Exportar\s*$/], ["Mais filtros", "main button", /^\s*Mais filtros\s*$/], ["Ações da linha", "tbody tr:has-text('Frio Norte') button", /^\s*Ações\s*$/]],
    cliques: [["Novo cadastro", "[data-novo-cliente]"], ["Primeira linha", "tbody tr:has-text('Frio Norte') td:nth-child(5)"]],
    celular: { menus: [["Mais ações", "main button", /Mais (ações|opções)/]], cliques: [["Novo cadastro", "[data-novo-cliente]"], ["Primeiro cartão", "[data-cartoes] a"]] },
  },
  linhas: {
    468: { confere: "O fornecedor usa o mesmo formulário do cliente, em tela cheia, com Contatos e Marcadores", rota: NOVO_FORNECEDOR, faz: async (t) => {
      const j = await t.caixa("[role=dialog]"); t.certo(j.width > 1380 && j.height > 850, "não abre em tela cheia"); t.certo(await t.pg.locator(`${geral} label`, { hasText: "Fornecedor" }).locator("input").isChecked(), "Fornecedor não vem marcado");
      t.ordem(await t.pg.locator("[data-secao-cadastro]").evaluateAll((l) => l.map((e) => e.dataset.secaoCadastro)), ["geral", "adicionais", "fiscais", "endereco", "contatos", "observacoes"], "seções"); await t.temTexto(/Marcadores/, geral);
      await t.clicar("[data-secao-cadastro=contatos] button", "Novo contato"); await t.temTexto(/Nome/, "[role=dialog]");
    } },
    469: { confere: "O endereço completo do fornecedor grava e volta ao reabrir", rota: NOVO_FORNECEDOR, faz: async (t) => {
      const nome = "Conferência endereço", c = { endereco: "Rua das Acácias", numero: "77", complemento: "Galpão 2", bairro: "Setor Sul" }, secaoEndereco = "[data-secao-cadastro=endereco]";
      try {
        await t.pg.fill("input[name=nomeFantasia]", nome); for (const [k, v] of Object.entries(c)) await t.pg.fill(`input[name=${k}]`, v);
        await escolherNaBusca(t, `${secaoEndereco} [aria-label=Cidade]`, "Goiânia"); t.igual(await t.pg.inputValue("select[name=estado]"), "GO", "UF preenchida pela cidade");
        await t.clicar("button", /^\s*Salvar\s*$/); await t.pg.waitForURL((u) => !u.pathname.endsWith("/novo"), { timeout: 10_000 }).catch(() => {}); await buscar(t, FORNECEDORES, nome); await acoes(t, nome); await escolher(t, "Editar"); await t.pronta(1200);
        for (const [k, v] of Object.entries(c)) t.igual(await t.pg.inputValue(`input[name=${k}]`), v, k);
        t.certo(/Goiânia/.test(await t.achar(`${secaoEndereco} [aria-label=Cidade]`).first().evaluate((e) => e.value || e.innerText)), "a cidade não volta"); t.igual(await t.pg.inputValue("select[name=estado]"), "GO", "UF");
      } finally { await limpar(t, "fornecedor", nome); }
    } },
    470: { confere: "O fornecedor tem razão social e inscrições em Informações fiscais, gravadas e à vista ao editar", faz: async (t) => {
      await acoes(t, "Frio Norte"); await escolher(t, "Editar"); await t.pronta(1200); await seccao(t, "fiscais"); await temCampo(t, "[data-secao-cadastro=fiscais]", ["Razão social", "Inscrição estadual", "Inscrição municipal"]);
      t.igual(await t.pg.inputValue("input[name=inscricaoEstadual]"), "203040506", "inscrição estadual"); t.certo((await t.pg.locator("[data-secao-cadastro=fiscais] input").evaluateAll((l) => l.map((e) => e.value))).includes("Frio Norte Comércio de Peças Ltda"), "a razão social não aparece");
    } },
    471: { confere: "Imprimir à vista, imprime a lista", faz: imprime },
    472: { confere: "A lista de fornecedores tem Mais filtros, que filtra", faz: async (t) => { await filtro(t, "Cidade"); await escolherNaBusca(t, "[data-filtro=cidade] button, button[data-filtro=cidade], button[aria-label=Cidade]", "Goiânia"); await soEstas(t, /Frio Norte/, "Cidade"); } },
    473: { confere: "E-mail e Telefone são colunas separadas e ordenam a lista", faz: async (t) => { t.ordem(await t.colunas(), ["E-mail", "Telefone"], "colunas"); await t.ir(`${CLIENTES}?perfil=todos`); await ordena(t, "email"); await t.ir(`${CLIENTES}?perfil=todos`); await ordena(t, "telefone"); await t.ir(FORNECEDORES); for (const x of ["email", "telefone"]) t.certo(await t.ha(`main thead [data-ordenar=${x}]`), `${x} não ordena nos fornecedores`); } },
    474: { confere: "Situação é coluna padrão", faz: async (t) => { t.certo((await t.colunas()).includes("Situação"), `colunas: ${(await t.colunas()).join(", ")}`); t.certo(/Ativo/.test(await (await linha(t, "Frio Norte")).innerText()), "a linha não diz a situação"); } },
    475: { confere: "A barra com a quantidade selecionada fica acima da tabela sem nada marcado", faz: barraZerada },
    476: { confere: "Botão Ações com Editar, Inativar e Excluir, um de cada", faz: async (t) => { const l = await acoes(t, "Frio Norte"); for (const x of ["Editar", "Inativar", "Excluir"]) t.igual(l.filter((i) => i === x).length, 1, `${x} em ${l.join(", ")}`); } },
    477: { confere: "Excluir em lote apaga os fornecedores marcados", faz: excluirEmLote("fornecedor", FORNECEDORES) },
    478: { confere: "Fornecedores fica no menu, em Estoque e em Financeiro", rota: "/inicio", decisao: "Fornecedores em Estoque e em Financeiro, Cadastros (proposta a confirmar com o Edione)", faz: async (t) => {
      for (const [r, g] of [["/estoque/produtos", "Estoque"], ["/financeiro/notas-fiscais", "Cadastros"]]) { await t.ir(r); const l = await menuLateral(t, g); t.certo(l.includes("Fornecedores"), `${g} tem ${l.join(", ")}`); }
      await seguir(t, /^\/clientes\?perfil=fornecedores/, "aside nav a", /^\s*Fornecedores\s*$/);
    } },
    479: { confere: "Alt + F abre o fornecedor novo", rota: "/estoque", faz: async (t) => { await t.pg.keyboard.press("Alt+f"); await t.pg.waitForURL(/clientes\/novo/, { timeout: 8000 }).catch(() => {}); await t.pronta(500); t.igual(await t.janela(), "Novo cadastro", `Alt+F abre ${t.rota()}`); t.certo(await t.pg.locator(`${geral} label`, { hasText: "Fornecedor" }).locator("input").isChecked(), "Fornecedor não vem marcado"); } },
    480: { confere: "Um Excluir só por linha, no menu Ações; sem lixeira solta", faz: async (t) => { const l = await linha(t, "Frio Norte"); t.igual(await l.locator("button[aria-label^=Excluir], button[title^=Excluir], a[title^=Excluir]").count(), 0, "lixeiras soltas na linha"); t.igual((await acoes(t, "Frio Norte")).filter((x) => /Excluir/.test(x)).length, 1, "Excluir no menu"); } },
  },
}]);
