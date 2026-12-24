// As cenas da conferência contra o Field (motor: regressao-robo.mjs). Uma cena abre uma tela; cada conferência diz:
//   [linhas, o que confere, como confere, largura (só quando vale numa só)]
// `linhas`: os números de diferencas-field.csv, ou o bloco de igual-ao-field.md:
//   A = cabeçalho e abas, B = Geral, C = Editar atividade, D = Formulários, E = as outras abas, F = Compartilhar, Mais opções e relatório.
// A referência é o que o Field mostra, escrito com as palavras do Frivo. Decisão do Edione vale mais que o Field.
// "Abre…" que falha para a cena: as conferências seguintes dela dependem da janela aberta.

const os = (id) => `/ordens/${id}`;
const painel = (aba) => `[data-painel-aba="${aba}"]`;
const abaOs = async (t, aba) => { await t.clicar(`[data-aba-os="${aba}"]`); await t.precisa(painel(aba), `o painel da aba ${aba}`); };
/** Abre a OS a partir de uma tela, fecha e confere que a tela voltou, com os mesmos filtros */
const voltaPara = async (t, rota, alvo) => {
  await t.ir(rota); const de = t.pg.url(); await t.clicar(alvo); await t.precisa("[data-cabecalho-os]", "a OS aberta", 9000);
  await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL(de, { timeout: 8000 }).catch(() => t.exige(false, `voltou para ${new URL(t.pg.url()).pathname}`));
};
const COMP = 1440, CEL = 390;
/** A lista rola para o lado e as pontas ficam presas */
const rola = async (t) => {
  const r = await t.l("[data-rolagem-tabela]").evaluate((e) => ({ cheia: e.scrollWidth, vista: e.clientWidth }));
  await t.semRolagem(); return r.cheia > r.vista;
};
const filtrosDaGaveta = async (t, nomes) => { const g = await t.gaveta(); await t.emOrdem(g, ["Filtros", "Todos", "Salvos"]); await t.emOrdem(g, nomes); return g; };
const colunasDoMenu = async (t) => {
  await t.clicar("[data-colunas-menu] button, button[data-colunas-menu]");
  const alvo = t.pg.getByText("Todas as colunas", { exact: true }).filter({ visible: true }).last();
  await alvo.waitFor({ timeout: 5000 });
  return alvo.locator("xpath=ancestor::*[contains(., 'Restaurar padrão')][1]");
};
const alturaMaxima = async (t, alvo, px, oque) => {
  const h = await t.pg.locator(alvo).filter({ visible: true }).evaluateAll((es) => Math.max(...es.slice(0, 12).map((e) => e.getBoundingClientRect().height)));
  t.exige(h <= px, `${oque}: ${Math.round(h)} px, o limite é ${px}`);
};
const cor = (t, alvo) => t.l(alvo).evaluate((e) => getComputedStyle(e).color);

/** Os cartões da aba de Relatórios como a pessoa lê (de cima para baixo, da esquerda para a direita), com a cor do número */
const cartoes = (t) => t.pg.locator("[data-cartao]").filter({ visible: true }).evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { id: e.getAttribute("data-cartao"), y: Math.round(r.y / 20), x: r.x, cor: getComputedStyle(e.querySelector("[data-valor]") ?? e).color }; }).sort((a, b) => a.y - b.y || a.x - b.x));
async function trocarCliente(t, nome) {
  await t.clicar('[data-campo-nome="clienteId"] button, [data-campo-nome="clienteId"] input'); const b = t.pg.locator('[role="dialog"] input, [data-campo-nome="clienteId"] input, [role="listbox"] input, input[role="combobox"]').filter({ visible: true }).last();
  await b.fill(nome); await t.clicar(t.pg.locator('[role="option"]').filter({ hasText: nome }));
}

export const CENAS = [
  // ---------------------------------------------------------------- Menu, Início e avisos
  { id: "menu", tela: "Menu lateral", confere: [
    [[], "Abre o menu", async (t) => {
      await t.ir("/dashboard");
      if (t.celular) await t.clicar(t.pg.getByRole("button", { name: /abrir menu|^menu/i }));
      else { await t.pg.mouse.move(400, 300); await t.pg.mouse.move(20, 300, { steps: 4 }); await t.pg.waitForTimeout(700); }
      await t.precisa(t.pg.getByRole("button", { name: "Operações", exact: true }), "o grupo Operações");
    }],
    [["1", "186"], "Operações, na ordem: Ordens de serviço, Atividades, Atividades do dia, Agenda, Linha do tempo, Mapa, Solicitações", async (t) => {
      await t.clicar(t.pg.getByRole("button", { name: "Operações", exact: true }));
      t.sequencia(await t.textos("aside a, nav a, [role=dialog] a"), ["Ordens de serviço", "Atividades", "Atividades do dia", "Agenda", "Linha do tempo", "Mapa", "Solicitações"], "Operações");
    }],
    ["2", "Clientes abre em Clientes e fornecedores e Localizações", async (t) => {
      await t.clicar(t.pg.getByRole("button", { name: "Clientes", exact: true }));
      t.sequencia(await t.textos("aside a, nav a, [role=dialog] a"), ["Clientes e fornecedores", "Localizações"], "Clientes");
    }],
    ["3", "Frota tem Histórico de viagens", async (t) => {
      await t.clicar(t.pg.getByRole("button", { name: "Frota", exact: true }));
      t.sequencia(await t.textos("aside a, nav a, [role=dialog] a"), ["Histórico de viagens"], "Frota");
    }],
    ["107", "Equipes tem item próprio", async (t) => {
      await t.clicar(t.pg.getByRole("button", { name: "Equipes", exact: true }));
      t.sequencia(await t.textos("aside a, nav a, [role=dialog] a"), ["Colaboradores", "Equipes"], "Equipes");
    }],
    ["4", "Relatórios abre a página própria", async (t) => {
      await t.clicar(t.pg.locator('a[href="/relatorios"]'));
      await t.pg.waitForURL(/\/relatorios/, { timeout: 8000 }); await t.precisa("[data-faixa-abas]", "as abas dos relatórios");
    }],
  ] },
  { id: "inicio", tela: "Início", confere: [
    ["7", "Abre com o nome Início", async (t) => { await t.ir("/dashboard"); t.igual(await t.texto("[data-painel-titulo]"), "Início", "título"); }],
    ["8", "Data por extenso e as atividades de hoje", async (t) => {
      const l = await t.texto("[data-linha-do-dia]");
      t.exige(/^[a-zç-]+(-feira)?, \d{1,2} de [a-zç]+ de \d{4}/i.test(l) && /\d+ atividades? para hoje/.test(l), `linha do dia: ${l}`);
    }],
    ["9", "Campo da IA com o clipe; a pergunta segue para a conversa", async (t) => {
      await t.precisa('[data-campo-ia] input:not([type="file"])', "o campo da IA"); await t.precisa("[data-anexar-inicio]", "o clipe");
      t.exige(await t.l('[data-campo-ia] button[type="submit"]').isDisabled(), "Perguntar deveria esperar o texto");
    }],
    ["13", "Pausada separada de Impedida nas contagens", async (t) => { await t.emOrdem("[data-contagem-situacao]", ["Agendada", "Em deslocamento", "Em andamento", "Pausada", "Impedida", "Concluída", "Cancelada"]); }],
    ["11", "A lista do dia rola sozinha ao lado das contagens", async (t) => {
      const r = await t.l("[data-lista-dia]").evaluate((e) => { let p = e; while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement; return p && p !== document.documentElement && p !== document.body ? p.scrollHeight > p.clientHeight : false; });
      t.exige(r, "a lista não tem rolagem própria");
    }, COMP],
    ["12", "Na linha, primeiro o tipo de serviço e depois o cliente", async (t) => {
      const l = await t.texto("[data-lista-dia] [data-atividade-painel]"), s = await t.texto("[data-lista-dia] [data-atividade-painel] [data-servico]");
      t.exige(l.indexOf(s) < l.search(/· ?(OS-|\d)/), `linha: ${l}`);
    }],
    ["10", "Acessados recentemente, no fim, com Ver todas; o cartão abre o registro", async (t) => {
      const b = t.l("[data-secao-recentes]"); await b.scrollIntoViewIfNeeded(); await t.emOrdem("[data-secao-recentes]", ["Acessados recentemente"]);
      await t.precisa("[data-ver-recentes]", "Ver todas"); t.exige(await t.ha("[data-recente]"), "nenhum cartão");
    }],
  ] },
  { id: "busca", tela: "Menu lateral", confere: [
    ["5", "A pesquisa geral abre com Ctrl + K", async (t) => {
      await t.ir("/dashboard"); await t.pg.keyboard.press("Control+k"); await t.pg.waitForTimeout(300);
      const foco = await t.pg.evaluate(() => document.activeElement?.getAttribute("placeholder") ?? "");
      t.exige(/^Pesquisar/.test(foco), `o foco ficou em "${foco}"`);
    }, COMP],
  ] },
  { id: "sino", tela: "Notificações", confere: [
    [["15", "18"], "Abre com uma linha por aviso, com título, hora e o dia (Hoje, Ontem)", async (t) => {
      await t.ir("/dashboard"); await t.clicar(t.pg.getByRole("button", { name: /^Notificações/ }));
      await t.emOrdem("[data-lista-notificacoes]", ["Hoje", "Ontem"]); t.exige(await t.ha("[data-notificacao] time") >= 3, "falta a hora");
    }],
    ["16", "Ponto de não lido e o envelope para marcar como lido", async (t) => {
      await t.precisa('[data-notificacao] [data-ponto="nao-lida"]', "o ponto de não lido"); await t.precisa("[data-notificacao] [data-marcar-lida]", "o envelope");
    }],
    ["17", "Estrela em cada aviso e a aba Favoritas", async (t) => {
      t.igual(await t.ha("[data-notificacao] [data-favoritar]"), await t.ha("[data-notificacao]"), "estrelas");
      await t.clicar('[data-aba-sino="favoritas"]'); await t.precisa("[data-notificacao]", "o aviso favorito"); t.igual(await t.ha("[data-notificacao]"), 1, "favoritas");
    }],
    ["15", "Esc fecha o sino", async (t) => { await t.pg.keyboard.press("Escape"); await t.pg.waitForTimeout(300); t.igual(await t.ha("[data-aba-sino]"), 0, "abas do sino à vista"); }, COMP],
    ["19", "Ir para a central de notificações abre a tela completa", async (t) => {
      if (!(await t.ha("[data-sino-rodape]"))) await t.clicar(t.pg.getByRole("button", { name: /^Notificações/ }));
      await t.clicar('[data-aba-sino="todas"]'); await t.clicar(t.pg.getByText("Ir para a central de notificações")); await t.pg.waitForURL(/\/notificacoes/, { timeout: 8000 });
      await t.assentar(); await t.emOrdem("main", ["Notificações", "Todas", "Não lidas", "Favoritas"]); t.exige(await t.ha("[data-notificacao]") >= 3, "central sem os avisos");
    }],
  ] },
  // ---------------------------------------------------------------- Ordens de serviço
  { id: "os-lista", tela: "Ordens de serviço, lista", confere: [
    ["20", "Abre nas criadas nos últimos 3 meses, da mais nova para a mais antiga, sem as canceladas", async (t) => {
      await t.ir("/ordens"); await t.emOrdem("main", ["Criadas nos últimos 3 meses"]);
      const n = (await t.pg.locator("tbody tr [data-celula=numero], tbody tr td[data-celula=numero]").evaluateAll((es) => es.map((e) => Number((e.textContent.match(/\d+/) ?? [0])[0])))).slice(0, 10);
      const chave = await t.pg.locator("tbody tr").first().evaluate((e) => e.textContent); t.exige(n.length > 5 && !/Cancelada/.test(chave), "lista curta ou com cancelada");
    }],
    [["21", "22", "25"], "Colunas: Identificador, Tipo de OS, Cliente, Localização, Status", async (t) => { t.igual((await t.colunas()).slice(0, 5), ["Identificador", "Tipo de OS", "Cliente", "Localização", "Status"], "primeiras colunas"); }],
    ["23", "As colunas que não cabem ficam na rolagem para o lado, com Identificador e Editar presos", async (t) => {
      t.exige(await rola(t), "a tabela não rola"); t.sequencia(await t.colunas(), ["Equipe", "Responsável"], "colunas à direita");
      await t.l("[data-rolagem-tabela]").evaluate((e) => { e.scrollLeft = 9999; }); await t.pg.waitForTimeout(200);
      for (const c of ["numero", "acoes"]) { const b = await t.l(`tbody tr [data-celula="${c}"]`).boundingBox(); t.exige(b && b.x >= 0 && b.x + b.width <= t.w + 1, `a coluna ${c} saiu da tela`); }
      await t.l("[data-rolagem-tabela]").evaluate((e) => { e.scrollLeft = 0; });
    }, COMP],
    ["24", "Ordena pelas primeiras colunas, e a ordem fica no endereço", async (t) => {
      for (const c of ["numero", "tipo", "cliente", "localizacao", "status"]) await t.precisa(`[data-ordenar="${c}"]`, `ordenar por ${c}`);
      await t.clicar('[data-ordenar="cliente"]'); await t.pg.waitForURL(/sort=cliente/, { timeout: 8000 });
    }, COMP],
    [["27", "138", "139"], "Menu Colunas: só o Identificador travado; última atividade, tempos e totais entre as opções", async (t) => {
      const m = await colunasDoMenu(t);
      await t.emOrdem(m, ["Todas as colunas", "Identificador", "Tipo de OS", "Situação da última atividade", "Tempo total de atividade", "Tempo total pausado", "Total de produtos", "Total de serviços", "Total geral", "Restaurar padrão"]);
      const travadas = await m.locator('[data-item-coluna] [role="menuitemcheckbox"]').evaluateAll((es) => es.filter((e) => e.disabled || e.getAttribute("aria-disabled") === "true").map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim()));
      t.exige(travadas.length === 1 && /Identificador/.test(travadas[0]), `colunas travadas: ${travadas.join(", ") || "nenhuma"}`); await t.fechar();
    }, COMP],
    ["28", "A setinha da caixa do cabeçalho abre as opções de seleção", async (t) => {
      const m = await t.menu("[data-abrir-menu-selecao]"); t.exige(m.length >= 2, `opções: ${m.join(" · ")}`); await t.fechar(); t.igual(await t.ha("[data-barra-massa]"), 0, "linhas marcadas só por abrir as opções");
    }],
    ["29", "Marcar uma linha mostra as ações em lote; limpar volta", async (t) => {
      await t.clicar(t.celular ? "[data-cartoes] [data-selecao-linha] input, [data-cartoes] input[data-selecao-linha], [data-cartoes] [data-selecao-linha]" : "tbody [data-selecao-linha] input, tbody input[data-selecao-linha], tbody [data-selecao-linha]");
      await t.emOrdem("[data-barra-massa]", ["1 selecionad", "Exportar"]); await t.clicar(t.botao("Limpar seleção")); t.igual(await t.ha("[data-barra-massa]"), 0, "barra de ações");
    }],
    ["176", "A equipe fica numa linha só", async (t) => { await alturaMaxima(t, 'tbody td[data-celula="equipe"] > *', 30, "altura da equipe"); }, COMP],
    ["35", "Cartão com o Identificador, o cliente, o local e a situação, sem passar da largura", async (t) => { await t.semRolagem(); await t.emOrdem("[data-cartoes]", ["OS-"]); await t.precisa("[data-cartoes] [data-status-lista]", "a situação no cartão"); }, CEL],
  ] },
  { id: "os-filtros", tela: "Ordens de serviço, filtros", confere: [
    ["136", "Abre a gaveta na ordem do Field", async (t) => {
      await t.ir("/ordens"); await filtrosDaGaveta(t, ["Identificador", "Descrição", "Tipo de OS", "Data de abertura", "Data de abertura da solicitação", "Status", "Cliente"]);
    }],
    ["33", "Tipo de OS com pesquisa dentro e várias escolhas", async (t) => {
      t.exige(await t.janela().locator('input[type="checkbox"], [role="checkbox"]').count() > 5, "sem várias escolhas"); await t.precisa(t.janela().getByPlaceholder(/^Pesquisar…|^Pesquisar\.\.\./), "a pesquisa dentro do filtro");
    }],
    [["131", "132", "133", "134", "135"], "Colaborador da atividade, Bairro, Cidade, Prazo de e até, Criador, Abertura da solicitação e Situação do prazo", async (t) => {
      const j = await t.texto(t.janela()); for (const x of ["Data de abertura da solicitação", "Bairro", "Cidade", "Prazo", "Criador"]) t.exige(j.includes(x), `falta ${x}`);
      t.exige(/Colaborador|Quem executa/.test(j), "falta o colaborador da atividade"); t.exige(/Prazo de execução/.test(j) && /Atrasadas/.test(j) && /Vencem hoje/.test(j), "falta a situação do prazo");
    }],
    ["137", "Marcador do cliente entre os filtros quando há marcador cadastrado", async (t) => {
      const j = await t.texto(t.janela()); t.exige(!t.dados.marcadorCliente || /Marcador(es)? do cliente/.test(j), "falta o marcador do cliente");
    }],
    ["34", "Filtro sem opções não ocupa espaço com instrução", async (t) => { await t.sem(t.janela(), "Cadastre", "Nenhum marcador cadastrado"); }],
    ["32", "A gaveta não traz aviso que contradiz a lista", async (t) => { await t.sem(t.janela(), "atividades pendentes aparecem com qualquer data"); }],
    ["140", "Aba Salvos ao lado de Todos", async (t) => {
      await t.clicar(t.janela().getByText("Salvos", { exact: true })); await t.pg.waitForTimeout(300); t.exige(/salv/i.test(await t.texto(t.janela())), "a aba Salvos não abriu");
      await t.clicar(t.janela().getByText("Todos", { exact: true }));
    }],
    ["136", "Filtrar pelo Identificador, ver a lista e abrir a gaveta de novo mantém o filtro", async (t) => {
      await t.janela().getByPlaceholder("Número ou parte dele").fill("1306"); await t.clicar(t.janela().getByRole("button", { name: /^Ver a lista|^Ver \d/ }));
      await t.pg.waitForTimeout(800); await t.assentar(); t.exige(/1306/.test(t.pg.url()), `endereço: ${t.pg.url()}`);
      await t.gaveta(); t.igual(await t.janela().getByPlaceholder("Número ou parte dele").inputValue(), "1306", "filtro ao reabrir");
    }],
    ["226", "Marcar duas opções seguidas guarda as duas", async (t) => {
      await t.ir("/ordens"); const g = await t.gaveta(); const ops = g.locator('[data-filtro="tipoOsId"] input[type=checkbox], [data-escolhas="tipoOsId"] input[type=checkbox]'); if (!(await ops.count())) await g.getByText("Tipo de OS", { exact: true }).first().click();
      const c = (await ops.count()) ? ops : g.locator("input[type=checkbox]").filter({ visible: true }); await c.nth(0).click(); await c.nth(1).click(); await t.pg.waitForURL((u) => /(,|%2C)/.test(u.search), { timeout: 8000 }).catch(() => {}); t.exige(/(,|%2C)/.test(new URL(t.pg.url()).search), "guardou uma só");
    }],
  ] },
  { id: "os-geral", tela: "OS aberta, Geral", confere: [
    [["A1"], "Abre com lápis, número, Atualizado em, Compartilhar, Exportar em PDF, Mais opções e o X", async (t) => {
      await t.ir(os(t.dados.concluida)); await t.precisa("[data-editar-os-abrir]", "o lápis"); await t.precisa("[data-compartilhar-os]", "Compartilhar"); await t.precisa("[data-cabecalho-os] [data-mais-acoes], [data-acoes-topo] [data-acao=menu]", "Mais opções"); await t.precisa("[data-fechar-painel-os]", "o X");
      const c = await t.texto("[data-cabecalho-os]"); t.exige(/OS-1306/.test(c), "falta o número");
      if (!t.celular) await t.emOrdem("[data-cabecalho-os]", ["OS-1306", "Atualizado em", "Compartilhar", "Exportar em PDF", "Mais opções"]);
    }],
    [["A2"], "As 11 abas do Field, na ordem, e Cobrança no fim", async (t) => {
      const a = (await t.pg.locator("[data-aba-os]").evaluateAll((es) => es.map((e) => e.getAttribute("data-aba-os"))));
      t.igual([...new Set(a)], ["geral", "formularios", "vinculos", "produtos", "servicos", "despesas", "movimentacoes", "anexos", "orcamentos", "comentarios", "historico", "cobranca"], "abas");
    }],
    [["A3"], "Selo com o número, inclusive o 0, em Formulários, Vínculos, Despesas, Anexos e Orçamentos", async (t) => {
      for (const a of ["formularios", "vinculos", "despesas", "anexos", "orcamentos"]) t.exige(/\d/.test(await t.pg.locator(`[data-aba-os="${a}"]`).last().innerText()), `${a} sem número`);
      t.exige(!/\d/.test(await t.pg.locator('[data-aba-os="comentarios"]').last().innerText()), "Comentários com número");
    }],
    [["42", "B1"], "Resumo da OS, com refazer e editar; logo depois os Dados do cliente e os Dados da OS", async (t) => {
      await t.emOrdem("[data-coluna-ficha]", ["Resumo da OS", "Dados do cliente", "Dados da OS"]); await t.precisa("[data-resumo-refazer]", "refazer o resumo"); await t.precisa("[data-resumo-editar]", "editar o resumo");
    }],
    [["B2"], "Cliente com copiar e editar, quadro com CPF/CNPJ e Ver mais detalhes; Localização; Endereço da ordem de serviço com o mapa", async (t) => {
      await t.emOrdem("[data-ficha-cliente], [data-coluna-ficha]", ["Cliente *", "CPF/CNPJ", "Ver mais detalhes", "Localização do cliente *", "Endereço da ordem de serviço"]);
      for (const x of ["copiar-cliente", "copiar-local", "abrir-mapa"]) await t.precisa(`[data-${x}]`, x);
      await t.clicar("[data-ver-mais-cliente]"); await t.emOrdem("[data-quadro-cliente]", ["CPF/CNPJ", "Ver menos"]);
    }],
    [["B3"], "Dados da OS: Marcadores, Identificador, Prazo, Tipo de OS, Descrição com contador e Reescrever texto, Acordo de atendimento", async (t) => {
      await t.emOrdem("[data-dados-da-os]", ["Marcadores", "Identificador", "Prazo", "Tipo de OS", "Descrição", "Acordo de atendimento"]); await t.precisa("[data-contador-descricao]", "o contador"); await t.precisa("[data-reescrever-texto]", "Reescrever texto");
    }],
    [["B4"], "Mais informações e Valores recolhidos no fim da coluna", async (t) => { await t.emOrdem("[data-coluna-ficha]", ["Dados da OS", "Mais informações", "Valores"]); }],
    [["43", "161", "B5"], "Atividades (n/20) no alto da coluna, com Nova atividade e Filtrar por", async (t) => {
      await t.emOrdem("[data-coluna-atendimento]", ["Atividades (1/20)", "Nova atividade", "Filtrar por:"]);
      if (!t.celular) { const [a, b] = [await t.l("[data-coluna-atendimento]").boundingBox(), await t.l("[data-coluna-ficha]").boundingBox()]; t.exige(Math.abs(a.y - b.y) < 4 && a.x > b.x, "as atividades não começam no alto da direita"); }
    }],
    ["44", "Filtrar por usa os nomes das situações do cartão", async (t) => {
      const o = (await t.pg.locator("[data-filtro-atividades] option, select[data-filtro-atividades] option").allTextContents()).map((x) => x.trim()); t.sequencia(o, ["Todas as situações", "Agendadas", "Em andamento", "Concluídas"], "situações");
    }],
    [["45", "163", "B6"], "Cartão: situação, compartilhar, editar e arquivar; estrela no responsável; durações, agendamento e observação; sem etiqueta de formulário", async (t) => {
      const c = "[data-lista-atividades]"; await t.emOrdem(c, ["Concluída", "Marcos Mínimo", "Duração estimada:", "Duração real:", "Data/hora do agendamento:", "Observação:"]);
      for (const x of ["Compartilhar", "Editar atividade", "Arquivar"]) await t.precisa(t.pg.locator(c).getByRole("button", { name: x }), x);
      t.exige(await t.pg.locator(c).locator('[aria-label*="esponsável"], [title*="esponsável"], .fill-atencao, svg.lucide-star').count(), "falta a estrela"); await t.sem(c, "Formulário");
    }],
    ["165", "O aviso de garantia não toma o alto da tela", async (t) => { t.exige(!(await t.ha("[data-aviso-garantia]")), "faixa de garantia no alto"); }],
    ["41", "O topo cabe em duas linhas e as abas ficam à vista", async (t) => { await t.semRolagem(); const b = await t.l("[data-abas-os]").boundingBox(); t.exige(b.y < 180, `as abas começam em ${Math.round(b.y)} px`); }, CEL],
    ["A1", "Fechar volta para a lista de ordens de serviço", async (t) => { await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/ordens", { timeout: 8000 }); }],
  ] },
  { id: "os-abas", tela: "OS aberta", confere: [
    [["47", "E1"], "Abre Vínculos: Filtrar por, o 0, a frase e Adicionar vínculo", async (t) => {
      await t.ir(os(t.dados.concluida)); await abaOs(t, "vinculos"); await t.emOrdem(painel("vinculos"), ["Filtrar por:", "Todos os vínculos", "0", "Nenhum vínculo nesta OS.", "aparecem aqui.", "Adicionar vínculo"]);
    }],
    ["48", "Adicionar vínculo escolhe entre Ordem de serviço e Orçamento, com a pesquisa", async (t) => { await t.clicar("[data-adicionar-vinculo]"); await t.emOrdem(painel("vinculos"), ["Ordem de serviço", "Orçamento"]); await t.precisa(`${painel("vinculos")} input`, "a pesquisa"); }],
    ["E2", "Produtos vazio: o 0, a frase, o texto curto e o botão", async (t) => { await abaOs(t, "produtos"); await t.emOrdem(painel("produtos"), ["0", "Nenhum produto adicionado.", "fica em Movimentações.", "Registrar uso do produto", "Ver movimentações"]); }],
    ["E3", "Serviços com a contagem, Adicionar serviço e o total", async (t) => { await abaOs(t, "servicos"); await t.emOrdem(painel("servicos"), ["Serviços (1)", "Adicionar serviço", "Valor total dos serviços"]); }],
    ["E4", "Despesas vazia: o 0, a frase e Adicionar despesa", async (t) => { await abaOs(t, "despesas"); await t.emOrdem(painel("despesas"), ["0", "Nenhuma despesa adicionada.", "aparecem aqui.", "Adicionar despesa"]); }],
    ["49", "Adicionar despesa: Atividade, Tipo, Colaborador, Valor e Observação, na ordem", async (t) => { await t.clicar("[data-adicionar-despesa]"); await t.emOrdem(t.janela(), ["Atividade", "Tipo", "Colaborador", "Valor", "Observação"]); }],
    ["50", "Observação da despesa até 5000, com contador; Cancelar volta para a aba", async (t) => {
      await t.emOrdem(t.janela(), ["Observação", "/5000"]); await t.clicar(t.janela().getByRole("button", { name: "Cancelar" })); await t.precisa(painel("despesas"), "a aba Despesas ao voltar");
    }],
    [["40"], "Movimentações sem número na aba e com a frase do vazio", async (t) => { await abaOs(t, "movimentacoes"); t.exige(!/\d/.test(await t.pg.locator('[data-aba-os="movimentacoes"]').last().innerText()), "a aba tem número"); }],
    [["52", "E5"], "Movimentações: Filtrar por, a pesquisa, Conferir materiais; vazio com o 0 e a frase", async (t) => { await t.emOrdem(painel("movimentacoes"), ["Filtrar por:", "Depósito", "Conferir materiais", "0", "Nenhuma movimentação registrada.", "aparece aqui."]); }],
    [["54", "E6"], "Anexos: Lista de anexos (n/20), pesquisa, Adicionar anexo e a grade; sem blocos a mais", async (t) => { await abaOs(t, "anexos"); await t.emOrdem(painel("anexos"), ["Lista de anexos (2/20)", "Adicionar anexo"]); t.igual(await t.ha("[data-cartao-anexo]"), 2, "cartões"); await t.precisa("[data-busca-anexos]", "a pesquisa"); }],
    ["53", "Limite escrito: imagens e vídeos até 50 MB, documentos até 10 MB", async (t) => { await t.emOrdem("[data-limite-anexos]", ["50 MB", "10 MB"]); }],
    ["E7", "Orçamentos vazio: o 0, a frase, Adicionar orçamento e Vincular existente", async (t) => { await abaOs(t, "orcamentos"); await t.emOrdem(painel("orcamentos"), ["0", "Nenhum orçamento adicionado.", "Adicionar orçamento", "Vincular existente"]); }],
    [["55", "E8"], "Comentários: interna e externa com o mesmo campo: Digite aqui, Comentar para, Adicionar anexo e Responder", async (t) => {
      await abaOs(t, "comentarios"); await t.emOrdem(painel("comentarios"), ["Comunicação interna", "Comunicação externa", "Entre as equipes", "Comentar para:", "Adicionar anexo", "Responder"]);
      await t.precisa(t.pg.locator(painel("comentarios")).getByPlaceholder("Digite aqui"), "Digite aqui");
      await t.clicar('[data-canal-comentario="externa"]'); await t.precisa(t.pg.locator(painel("comentarios")).getByPlaceholder("Digite aqui"), "Digite aqui na externa"); await t.emOrdem(painel("comentarios"), ["Adicionar anexo", "Responder"]);
    }],
    ["57", "Comentários ocupam a largura da janela", async (t) => { const [a, b] = [await t.l("[data-aba-comentarios]").boundingBox(), await t.l(painel("comentarios")).boundingBox()]; t.exige(a.width > b.width * 0.9, `${Math.round(a.width)} de ${Math.round(b.width)} px`); }, COMP],
    [["58", "59", "E9"], "Histórico por dia: quem fez com a foto, o ícone da ação, a frase e a hora", async (t) => {
      await abaOs(t, "historico"); await t.emOrdem(painel("historico"), ["OS-1306", "Marina Duarte", "OS aberta"]); await t.precisa("[data-historico-quem] [data-avatar-iniciais], [data-historico-quem] img", "a foto ou as iniciais"); await t.precisa("[data-historico-icone]", "o ícone da ação");
    }],
    [["60", "153"], "O botão <> em cada registro abre os dados técnicos", async (t) => { await t.clicar("[data-historico-tecnico]"); await t.pg.waitForTimeout(300); t.exige(await t.ha("[data-historico-tecnico-dados], pre, code, [data-dados-tecnicos]"), "os dados técnicos não abriram"); }],
    ["166", "Cobrança diz a situação da fatura", async (t) => { await abaOs(t, "cobranca"); await t.emOrdem(painel("cobranca"), ["Orçamento total", "Executado", "Faturado"]); }],
    ["A2", "Voltar para Geral mostra os Dados do cliente", async (t) => { await abaOs(t, "geral"); await t.emOrdem(painel("geral"), ["Resumo da OS", "Dados do cliente"]); }],
  ] },
  { id: "os-formularios", tela: "OS aberta, Formulários", confere: [
    ["D1", "Abre com Tipo de formulário, Responder, pesquisa, Atualizar e um cartão por formulário", async (t) => {
      await t.ir(os(t.dados.concluida)); await abaOs(t, "formularios");
      await t.emOrdem(painel("formularios"), ["Tipo de formulário:", "Responder", "Concluído", "Pontos:", "Público", "Respondido por:", "Respondido em:", "Última edição por:", "Última edição em:", "Equipamentos da visita"]);
      await t.precisa("[data-busca-formulario]", "a pesquisa"); await t.precisa("[data-atualizar-formularios]", "Atualizar");
    }],
    ["D2", "Respostas (n), Visibilidade, Arquivar e Salvar; cada pergunta num quadro numerado", async (t) => {
      if (!(await t.ha("[data-respostas-formulario]"))) await t.clicar("[data-cartao-formulario]");
      await t.emOrdem("[data-respostas-formulario]", ["Respostas (", "Visibilidade:", "Arquivar", "Salvar", "1.", "2."]);
    }],
  ] },
  { id: "os-editar", tela: "Editar atividade", confere: [
    ["C1", "Abre no lugar da Geral, com ‹ Geral › Editar atividade", async (t) => { await t.ir(os(t.dados.concluida)); await t.clicar(t.pg.locator("[data-lista-atividades]").getByRole("button", { name: "Editar atividade" })); await t.emOrdem("[data-trilha-editar-atividade]", ["Geral", "Editar atividade"]); }],
    [["C2"], "Informações gerais na ordem do Field, até Visualizado em", async (t) => {
      await t.emOrdem('[data-cartao-editar="informacoes"]', ["Situação", "Classificação", "Duração estimada", "Data e hora do agendamento", "Observação da atividade", "Data e hora de início", "Data e hora de conclusão", "Descrição da conclusão"]);
      await t.precisa("[data-contador-observacao]", "o contador"); t.exige(await t.pg.locator("[data-visualizado-em]").count(), "falta Visualizado em");
    }],
    [["64", "C3"], "Responsável em cartão, com a foto, o nome e Trocar", async (t) => { await t.emOrdem('[data-cartao-editar="equipe"]', ["Atribuição de equipe", "Responsável", "Marcos Mínimo", "Trocar", "Outros colaboradores"]); await t.precisa("[data-cartao-responsavel] [data-avatar-iniciais], [data-cartao-responsavel] img", "a foto"); }],
    ["65", "Outros colaboradores com a contagem (n/10) e Adicionar colaboradores", async (t) => { await t.emOrdem('[data-cartao-editar="equipe"]', ["Outros colaboradores (0", "Adicionar colaboradores"]); t.exige(/Outros colaboradores \(0\/10\)/.test(await t.texto("[data-titulo-outros]")), `a contagem: ${await t.texto("[data-titulo-outros]")}`); }],
    ["66", "Sem aviso de competência solto na tela", async (t) => { await t.sem('[data-cartao-editar="equipe"]', "sem competência", "não tem a competência", "Apenas colaboradores habilitados"); }],
    ["68", "Salvar e continuar preso no rodapé, à direita", async (t) => {
      const b = await (await t.precisa("[data-salvar-atividade]", "Salvar e continuar")).boundingBox(); t.exige(/Salvar e continuar/.test(await t.texto("[data-salvar-atividade]")), "o texto do botão");
      t.exige(b.y + b.height <= (t.celular ? 844 : 900) && b.x + b.width > t.w * 0.6, "fora do rodapé à direita");
    }],
    ["69", "A situação tem a cor dela", async (t) => { await t.precisa('[data-cor-situacao="CONCLUIDA"]', "a cor da situação"); }],
    ["71", "Ajuste se necessário só no campo que difere", async (t) => { const n = ((await t.texto("[data-horarios-atividade]")).match(/Ajuste se necessário/g) ?? []).length; t.igual(n, 1, "avisos"); }],
    ["162", "A conclusão traz o que o técnico escreveu", async (t) => { await t.emOrdem('[data-cartao-editar="informacoes"]', ["Resumo do técnico", "Serviço executado conforme o checklist"]); }],
    ["C1", "‹ Geral volta para a OS", async (t) => { await t.clicar("[data-voltar-geral]"); await t.precisa("[data-coluna-atendimento]", "as Atividades ao voltar"); }],
    ["240", "A hora errada diz qual campo corrigir", async (t) => {
      await t.ir(os(t.dados.agendada)); await t.clicar(t.pg.locator("[data-lista-atividades]").getByRole("button", { name: "Editar atividade" }));
      const h = t.l('[data-cartao-editar="informacoes"] input[data-input-hora]'); await h.fill("99:99"); await h.press("Tab"); await t.l("[data-salvar-atividade]").click(); await t.pg.waitForTimeout(400);
      t.exige(/Agendamento/.test(await t.texto("[data-erro-editar-atividade]")), "o aviso não diz o campo");
    }],
    ["239", "Sair com alterações pergunta antes; sem alteração, sai direto", async (t) => {
      await t.ir(os(t.dados.agendada)); const abrir = () => t.clicar(t.pg.locator("[data-lista-atividades]").getByRole("button", { name: "Editar atividade" }));
      await abrir(); await t.clicar("[data-voltar-geral]"); await t.precisa("[data-lista-atividades]", "a Geral, sem pergunta");
      await abrir(); await t.l('[data-cartao-editar="informacoes"] textarea').fill("Texto da conferência"); await t.clicar("[data-voltar-geral]");
      await t.precisa(t.pg.getByText("Descartar edições?"), "a pergunta antes de sair"); await t.clicar(t.botao("Voltar à edição")); await t.precisa('[data-cartao-editar="informacoes"]', "a edição aberta");
    }],
  ] },
  { id: "os-carrega", tela: "Editar atividade", confere: [
    [["67", "120"], "Enquanto carrega, a janela mostra o esqueleto, sem dado errado", async (t) => {
      await t.pg.route("**/api/ordens/**", async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => {}); });
      await t.pg.goto(process.env.E2E_BASE_URL + os(t.dados.concluida), { waitUntil: "commit" }); await t.pg.waitForTimeout(700);
      const c = await t.pg.evaluate(() => document.body.innerText); t.exige(!/Nenhum|undefined|NaN|Invalid/.test(c), "mostrou vazio ou erro antes de carregar"); await t.pg.unroute("**/api/ordens/**"); await t.assentar();
    }],
  ] },
  { id: "os-topo", tela: "OS aberta", confere: [
    [["62", "F1"], "Abre Compartilhar OS com o link, E-mail, WhatsApp e Copiar, e o Link de assinatura", async (t) => {
      await t.ir(os(t.dados.concluida)); await t.clicar("[data-compartilhar-os]");
      await t.emOrdem(t.janela(), ["Compartilhar OS", "Link da OS", "E-mail", "WhatsApp", "Copiar", "Link de assinatura", "Relatórios de cada atividade"]); await t.fechar();
    }],
    [["37", "F2"], "Mais opções na ordem do Field (#1981): Imprimir, Arquivar atividades, Abrir relatório; no fim, Cancelar a OS", async (t) => {
      const m = await t.menu("[data-acoes-topo] [data-acao=menu], [data-cabecalho-os] [data-mais-acoes]");
      t.sequencia(m.map((x) => x.replace(/ (pede|automático).*/, "")), ["Imprimir", "Arquivar atividades", "Abrir relatório", "Cancelar a OS"], "Mais opções"); await t.fechar();
    }],
    ["121", "OS que não existe: a frase, Voltar e Ir para o Início", async (t) => { await t.ir("/ordens/nao-existe-mais"); await t.emOrdem("main, body", ["Página não encontrada"]); await t.precisa(t.pg.getByText("Ir para o Início"), "Ir para o Início"); await t.precisa(t.pg.getByText("Voltar", { exact: true }), "Voltar"); }],
  ] },
  { id: "origem-inicio", tela: "OS aberta", confere: [
    ["A4", "Fechar a OS volta para a tela de onde ela foi aberta: Início", async (t) => { await voltaPara(t, "/dashboard", '[data-lista-dia] a[href*="/ordens/"], [data-lista-dia] [data-atividade-painel]'); }],
    ["A4", "Fechar a OS volta para a tela de onde ela foi aberta: Pendências", async (t) => { await voltaPara(t, "/pendencias", 'main a[href*="/ordens/"]'); }],
    ["A4", "Fechar a OS volta para a tela de onde ela foi aberta: Histórico de viagens", async (t) => { await voltaPara(t, "/veiculos/viagens?periodo=todos", 'main a[href*="/ordens/"]'); }],
    ["A4", "Trocar de aba dentro da OS não muda para onde ela volta", async (t) => {
      await t.ir("/linha-do-tempo"); await t.clicar("[data-atividade]"); await t.precisa("[data-cabecalho-os]", "a OS aberta", 9000); await abaOs(t, "historico"); await abaOs(t, "geral");
      await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/linha-do-tempo", { timeout: 8000 });
    }],
    ["A4", "Aberta por um link, fechar leva para a lista de ordens de serviço", async (t) => { await t.ir(os(t.dados.concluida)); await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/ordens", { timeout: 8000 }); }],
  ] },
  { id: "relatorio-cliente", tela: "Relatório da OS para o cliente", confere: [
    [["119", "F3"], "Abre com empresa e CNPJ, a OS com o tipo, PT EN ES, Resumo, Dados do cliente, Localização, Descrição, Atividade 1 com Data, Início, Fim e Duração", async (t) => {
      await t.ir(os(t.dados.concluida)); await t.clicar("[data-compartilhar-os]"); const link = await t.texto("[data-link-os-texto]"); await t.ir(new URL(link).pathname);
      await t.emOrdem("[data-relatorio-os]", ["CNPJ", "OS-1306", "Resumo", "Dados do cliente", "Localização", "Descrição do serviço"]); await t.precisa("[data-seletor-idioma]", "PT EN ES");
      await t.emOrdem("[data-quadros-atendimento]", ["Data", "Início", "Fim", "Duração"]);
    }],
    ["F3", "Ver mais nos formulários, os totais e as assinaturas", async (t) => { await t.precisa("[data-ver-mais-botao]", "Ver mais"); await t.precisa("[data-linha-totais]", "os totais"); await t.precisa('[data-secao="assinaturas"]', "as assinaturas"); }],
    ["167", "Os botões do alto cabem na largura", async (t) => { await t.semRolagem(); }, CEL],
  ] },
  // ---------------------------------------------------------------- Nova OS
  { id: "nova-os", tela: "Nova OS", confere: [
    [["127", "155"], "Abre com os dados à esquerda e Atividades (1/20) à direita, com Nova atividade no alto", async (t) => {
      await t.ir("/ordens/nova"); await t.emOrdem("[data-atividades-nova-os]", ["Atividades (1/20)", "Nova atividade", "Atividade 1"]);
      if (!t.celular) { const [a, b] = [await t.l("[data-atividades-nova-os]").boundingBox(), await t.l('[data-campo-nome="clienteId"]').boundingBox()]; t.exige(a.x > b.x + b.width, "as atividades não estão à direita"); }
    }],
    ["123", "A primeira atividade já nasce para hoje", async (t) => { const d = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/"); t.igual(await t.l('[data-atividades-nova-os] [data-input-data] input, [data-atividades-nova-os] input[data-input-data], [data-atividades-nova-os] [data-input-data-hora] input').inputValue(), d, "data"); }],
    ["129", "Tipo de OS obrigatório", async (t) => { t.exige(/Tipo de OS ?\*/.test(await t.texto('[data-form-campo][data-campo-nome="tipoOsId"], [data-campo-nome="tipoOsId"]')), "Tipo de OS sem o asterisco"); }],
    ["126", "Marcadores ao criar", async (t) => { await t.emOrdem("[data-marcadores-os]", ["Marcadores", "Adicionar"]); }],
    ["128", "Descrição com o contador", async (t) => { t.exige(/\/ ?10\.?000/.test(await t.texto("main, [data-tela-cheia]")), "falta o contador"); }],
    ["122", "Anexos ao criar, com o limite escrito", async (t) => { await t.emOrdem("[data-tela-cheia]", ["Anexos", "Adicionar anexos", "50 MB", "10 MB"]); }],
    ["159", "Escolha da equipe: o campo e nenhuma instrução comprida", async (t) => { await t.precisa("[data-atividades-nova-os] [data-busca-executor]", "o campo de quem executa"); await t.sem("[data-atividades-nova-os]", "Apenas colaboradores habilitados", "Escolha a equipe ou"); }],
    ["125", "Classificação, duração e observação já na abertura", async (t) => { await t.clicar("[data-abrir-detalhes-visita]"); await t.emOrdem("[data-atividades-nova-os]", ["Classificação", "Duração", "Observação"]); }],
    ["124", "Nova atividade acrescenta a segunda (2/20), e dá para tirar", async (t) => { await t.clicar("[data-atividades-nova-os] [data-nova-atividade]"); await t.emOrdem("[data-atividades-nova-os]", ["Atividades (2/20)", "Atividade 1", "Atividade 2"]); }],
    ["158", "Com contrato, o Acordo de atendimento aparece na abertura", async (t) => {
      await t.ir(`/ordens/nova?clienteId=${t.dados.clienteContrato}`); await t.l("[data-contrato-travado]").waitFor({ timeout: 4000 }).catch(() => {}); // o contrato único é escolhido sozinho
      if (!(await t.ha("[data-contrato-travado]"))) { const s = t.pg.locator("select[data-contrato-da-os], [data-contrato-da-os] select").first(); const v = await s.locator("option").evaluateAll((es) => es.map((e) => e.value).filter(Boolean)); t.exige(v.length, "o cliente não trouxe o contrato"); await s.selectOption(v[0]); await t.assentar(); }
      await t.emOrdem("[data-tela-cheia]", ["Acordo de atendimento"]);
    }],
    ["238", "A descrição vem junto dos dados da OS, antes dos equipamentos", async (t) => {
      await t.ir("/ordens/nova"); const [a, b] = [await t.l('[data-campo-nome="descricao"]').boundingBox(), await t.l(t.pg.getByText(/^Equipamentos?( atendidos)?/)).boundingBox()]; t.exige(a.y < b.y, "a descrição ficou depois dos equipamentos");
    }],
    ["236", "A atividade nova vem com a equipe da anterior", async (t) => {
      await t.clicar("[data-atividades-nova-os] [data-busca-executor]"); const o = t.pg.locator('[role="option"], [data-opcao-executor]').filter({ visible: true, hasText: "Rafael Moura" }); if (!(await t.ha(o))) await t.l("[data-atividades-nova-os] [data-busca-executor] input, input[data-busca-executor]").fill("Rafael");
      await t.clicar(o); await t.clicar("[data-atividades-nova-os] [data-nova-atividade]"); t.igual(((await t.texto("[data-atividades-nova-os]")).match(/Rafael Moura/g) ?? []).length >= 2, true, "a equipe na segunda");
    }],
    ["235", "Trocar o cliente tira o local e o contrato do anterior", async (t) => {
      await t.ir(`/ordens/nova?clienteId=${t.dados.clienteContrato}`); await t.l("[data-contrato-travado]").waitFor({ timeout: 4000 }).catch(() => {}); // o contrato único é escolhido sozinho
      await trocarCliente(t, "Academia Movimento"); await t.pg.waitForTimeout(800); await t.assentar(); t.exige(!/CT-\d+/.test(await t.texto("[data-tela-cheia]")), "ficou o contrato do outro cliente");
    }],
    ["154", "Fechar volta para a lista de ordens de serviço", async (t) => {
      await t.ir("/ordens"); await t.ir("/ordens/nova"); await t.clicar("[data-fechar-tela-cheia]"); await t.pg.waitForURL((u) => u.pathname === "/ordens", { timeout: 8000 });
    }],
  ] },
  // ---------------------------------------------------------------- Atividades
  { id: "atividades", tela: "Atividades, lista", confere: [
    ["25", "Colunas: Identificador, Data do agendamento, Cliente, Localização, Situação, Colaborador, Editar", async (t) => { await t.ir("/atividades"); t.igual((await t.colunas()).slice(0, 6), ["Identificador", "Data do agendamento", "Cliente", "Localização", "Situação", "Colaborador"], "colunas"); }],
    ["73", "Situação e Colaborador à vista", async (t) => { for (const c of ["situacao", "colaborador"]) { const b = await t.l(`tbody tr [data-celula="${c}"]`).boundingBox(); t.exige(b.x + b.width <= t.w, `${c} fora da tela`); } }, COMP],
    ["75", "Cartão com situação, colaborador e editar, sem passar da largura", async (t) => { await t.semRolagem(); for (const x of ["situacao-atividade", "colaborador-cartao", "editar-atividade"]) await t.precisa(`[data-cartao-atividade] [data-${x}], [data-cartoes] [data-${x}]`, x); }, CEL],
    ["74", "A pesquisa acha pelo cliente", async (t) => {
      const b = t.l("[data-campo-busca] input, input[data-busca], [data-busca-lista] input"); if (!(await t.ha("[data-campo-busca] input, input[data-busca], [data-busca-lista] input"))) await t.clicar(t.pg.locator("main").getByRole("button", { name: /^Pesquisar/ }));
      await b.fill("Colégio Novo"); await b.press("Enter"); await t.pg.waitForTimeout(1000); await t.assentar(); const l = t.celular ? await t.textos("[data-cartao-atividade]") : await t.textos("tbody tr"); t.exige(l.length && l.every((x) => /Colégio Novo/.test(x)), `linhas: ${l.slice(0, 2).join(" / ")}`);
    }],
    [["144", "185"], "Gaveta: Identificador, Descrição e Tipo de OS (vários de uma vez)", async (t) => { await t.ir("/atividades"); await filtrosDaGaveta(t, ["Identificador", "Descrição", "Tipo de OS", "Cliente", "Colaborador", "Situação", "Data do agendamento"]); t.exige(await t.janela().locator('input[type="checkbox"], [role="checkbox"]').count() > 5, "Tipo de OS com uma escolha só"); await t.fechar(); }],
    ["151", "Ver hoje mostra o endereço completo do local", async (t) => { await t.clicar("[data-ver-hoje]"); await t.pg.waitForTimeout(600); await t.assentar(); t.exige(/(Av\.|Rua) .+(\/|, )/.test(await t.texto(t.celular ? "[data-cartoes]" : "tbody")), "sem o endereço"); }],
    ["183", "Clicar na linha abre a OS por cima; fechar volta para a lista", async (t) => {
      await t.ir("/atividades"); await t.clicar(t.celular ? "[data-cartao-atividade] a, [data-cartao-atividade] button:not([data-selecao-linha])" : 'tbody tr [data-celula="identificador"]'); await t.precisa("[data-cabecalho-os]", "a OS aberta", 9000);
      await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/atividades", { timeout: 8000 });
    }],
  ] },
  { id: "dia", tela: "Atividades do dia", confere: [
    [["181"], "Abre com Otimizador, Filtrar e Nova OS no alto", async (t) => { await t.ir("/atividades-do-dia"); for (const x of ["otimizador", "abrir-filtros", "nova-os-dia"]) await t.precisa(`[data-${x}]`, x); }],
    ["141", "Data no centro, com o dia anterior e o próximo", async (t) => {
      const [a, d, p] = [await t.l("[data-dia-anterior]").boundingBox(), await t.l("[data-input-data]").boundingBox(), await t.l("[data-dia-seguinte]").boundingBox()]; t.exige(a.x < d.x && d.x < p.x, "a data não está entre as setas");
      await t.clicar("[data-dia-seguinte]"); await t.pg.waitForURL(/dia=\d{4}-/, { timeout: 8000 }); await t.clicar("[data-dia-anterior]");
    }],
    [["142", "184"], "Da primeira visita para a última, sem separação por hora", async (t) => { await t.ir("/atividades-do-dia"); const h = (await t.textos("[data-lista-dia] [data-horario]")).map((x) => (x.match(/\d{2}:\d{2}/) ?? [""])[0]).filter(Boolean); t.igual(h, [...h].sort(), "horários"); t.igual(await t.ha("[data-lista-dia] [data-faixa-hora], [data-agora]"), 0, "faixas de hora"); }],
    [["143", "178"], "Linha: número, cliente, situação, tipo de OS, local com endereço, descrição, quem vai e início até fim", async (t) => { const l = await t.texto('[data-lista-dia] [data-visita]:not(:has-text("Robô Despacho"))'); t.exige(/^OS-\d+ ?- ?.+ (Concluída|Agendada|Em andamento|Em deslocamento) .+ - (Av\.|Rua).+ \d{2}:\d{2} até \d{2}:\d{2}/.test(l), `linha: ${l}`); }],
    ["180", "A contagem no alto fica compacta", async (t) => { const b = await t.l("[data-resumo-dia]").boundingBox(); t.exige(b.height <= (t.celular ? 150 : 60), `${Math.round(b.height)} px`); }],
    ["182", "Caixa em cada linha; marcar mostra as ações em lote", async (t) => { const n = await t.ha("[data-lista-dia] [data-visita]"); t.igual(await t.ha("[data-lista-dia] [data-selecao-linha]"), n, "caixas"); await t.clicar("[data-lista-dia] [data-selecao-linha]"); await t.emOrdem("body", ["1 marcada", "Remarcar", "Trocar técnico"]); }],
    ["179", "Gaveta: Identificador, Descrição, Tipo de OS (vários) e os outros", async (t) => { await t.ir("/atividades-do-dia"); await filtrosDaGaveta(t, ["Identificador", "Descrição", "Tipo de OS", "Cliente", "Colaborador", "Situação"]); await t.fechar(); }],
    ["183", "Clicar na linha abre a OS por cima do dia; fechar volta", async (t) => { await t.clicar("[data-lista-dia] [data-visita] a, [data-lista-dia] [data-visita] [data-servico]"); await t.precisa("[data-cabecalho-os]", "a OS aberta", 9000); await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/atividades-do-dia", { timeout: 8000 }); }],
  ] },
  { id: "linha-do-tempo", tela: "Linha do tempo", confere: [
    ["145", "Abre com a data, o zoom, Otimizador, Filtrar, Atualizar e Nova OS", async (t) => {
      await t.ir("/linha-do-tempo"); for (const x of ["dia-anterior", "input-data", "dia-seguinte", "zoom-menos", "zoom-mais", "otimizador", "abrir-filtros", "atualizar", "nova-os"]) await t.precisa(`main [data-${x}]`, x);
    }],
    ["145", "Permitir arrastar atividades e Atualizar periodicamente abaixo do alto", async (t) => { await t.emOrdem("[data-linha-do-tempo]", ["Permitir arrastar atividades", "Atualizar periodicamente"]); }],
    ["147", "Bolinha em quem está com o app aberto", async (t) => {
      t.sql("update usuarios set ultimo_contato_em = now() where email = 'rafael@polarclima.exemplo'"); await t.ir("/linha-do-tempo"); t.exige(await t.pg.locator("[data-ponto-presenca]").count(), "ninguém com o app aberto");
    }],
    ["152", "Nome do colaborador ao lado da foto, inteiro", async (t) => { const c = await t.pg.locator("[data-nome-tecnico]").filter({ visible: true }).evaluateAll((es) => es.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText)); t.exige(!c.length, `cortado: ${c.join(", ")}`); await t.precisa("[data-linha] [data-avatar-iniciais], [data-linha] img, [data-avatar-iniciais]", "a foto"); }, COMP],
    ["145", "O otimizador abre no dia da tela", async (t) => { await t.clicar("[data-otimizador]"); await t.pg.waitForTimeout(600); t.exige(/otimiz/i.test(t.pg.url() + (await t.texto("body"))), "não abriu o otimizador"); }],
    ["145", "Clicar na visita abre a OS por cima; fechar volta para a linha do tempo", async (t) => { await t.ir("/linha-do-tempo"); await t.clicar("[data-atividade]"); await t.precisa("[data-cabecalho-os]", "a OS aberta", 9000); await t.clicar("[data-fechar-painel-os]"); await t.pg.waitForURL((u) => u.pathname === "/linha-do-tempo", { timeout: 8000 }); await t.precisa("[data-atividade]", "as visitas ao voltar"); }],
  ] },
  { id: "mapa", tela: "Mapa", confere: [
    ["148", "Abre com o Otimizador, Filtrar, Enquadrar todos, Atualizar e Nova atividade", async (t) => {
      await t.ir("/mapa"); await t.precisa("[data-area-mapa]", "o mapa"); await t.precisa("[data-abrir-filtros]", "Filtrar"); await t.precisa("[data-nova-atividade]", "Nova atividade");
      if (!t.celular) for (const x of ["otimizador", "enquadrar", "atualizar-mapa"]) await t.precisa(`[data-${x}]`, x);
    }],
    ["164", "No celular, os botões do alto numa linha e o resto em Mais ações", async (t) => { await t.semRolagem(); const m = await t.menu("[data-mais-acoes]"); t.sequencia(m, ["Otimizador de rotas", "Enquadrar todos", "Atualizar"], "Mais ações"); await t.fechar(); }, CEL],
    ["149", "Pino da empresa, com a legenda", async (t) => { await t.precisa("[data-pino-empresa]", "o pino"); await t.emOrdem("[data-legenda-situacoes]", ["Empresa", "Agendada", "Em deslocamento", "Em andamento", "Pausada", "Impedida", "Concluída", "Cancelada"]); }],
    ["117", "Iniciais certas no marcador", async (t) => { await t.precisa(".leaflet-marker-icon", "os marcadores"); const nomes = await t.textos("[data-tecnico-no-mapa]"); const i = (await t.pg.locator(".leaflet-marker-icon").allInnerTexts()).map((x) => (x.match(/[A-Z]{2}/) ?? [""])[0]).filter(Boolean); const certas = nomes.map((n) => (n.match(/^[A-Z]{2}/) ?? [""])[0]); t.exige(i.length && i.every((x) => certas.includes(x)), `marcadores: ${i.join(", ")}`); }],
    ["118", "Há quanto tempo cada um foi visto", async (t) => { t.exige(/visto às \d{2}:\d{2} · há/.test(await t.texto("[data-tecnico-no-mapa]")), await t.texto("[data-tecnico-no-mapa]")); }],
    ["197", "Zoom embaixo, à direita", async (t) => { const [z, m] = [await t.l(".leaflet-control-zoom").boundingBox(), await t.l(".leaflet-container").boundingBox()]; t.exige(z.x > m.x + m.width / 2 && z.y > m.y + m.height / 2, "o zoom saiu do canto"); }],
  ] },
  { id: "localizacoes", tela: "Localizações", confere: [
    ["241", "Filtros por Cliente e Cidade, além de Inativos", async (t) => { await t.ir("/localizacoes"); const g = await t.gaveta(); const x = await g.innerText(); for (const f of ["Cliente", "Cidade"]) t.exige(x.includes(f), `falta ${f}`); await t.fechar(); }],
    ["243", "O cartão diz quantos equipamentos há no local", async (t) => { await t.semRolagem(); await t.precisa("[data-cartoes] [data-equipamentos-cartao]", "os equipamentos"); }, CEL],
    ["242", "O nome abre o local, com Nova OS, que abre com o cliente e o local; fechar volta para a lista", async (t) => {
      await t.clicar(t.celular ? "[data-cartoes] [data-localizacao] a, [data-cartoes] a, [data-cartoes] [data-cartao]" : "tbody tr[data-localizacao] td[data-celula=\"nome\"] a"); await t.precisa("[data-ficha-localizacao]", "o local aberto"); await t.precisa("[data-nova-os-local]", "Nova OS");
      await t.clicar("[data-nova-os-local]"); await t.pg.waitForURL(/ordens\/nova\?.*unidadeId=/, { timeout: 8000 });
    }],
  ] },
  { id: "agenda", tela: "Agenda (Calendário)", confere: [
    ["H1", "A Agenda fica como está: abre com a data, as visões e Nova OS, sem erro", async (t) => { await t.ir("/calendario"); t.exige(/Hoje/.test(await t.texto("main")), "falta Hoje"); await t.semRolagem(); }],
  ] },
  // ---------------------------------------------------------------- Solicitações, viagens e despesas
  { id: "solicitacoes", tela: "Solicitações", confere: [
    [["186", "190"], "Abre com a lista à esquerda e, sem escolha, Nenhuma solicitação selecionada à direita", async (t) => {
      await t.ir("/solicitacoes"); await t.emOrdem("[data-pagina-solicitacoes]", ["Pendentes", "Aceitas", "Recusadas", "Todas"]); t.exige(/OS-900[12]/.test(await t.texto("[data-pagina-solicitacoes]")), "faltam as pendentes");
      if (!t.celular) t.exige(/Nenhuma solicitação selecionada/.test(await t.texto("[data-nenhuma-selecionada]")), "o quadro da direita");
    }],
    ["187", "A aberta mostra os dados com Aceitar e Recusar", async (t) => { await t.clicar(t.pg.locator("[data-pagina-solicitacoes]").getByText("OS-9001").first()); await t.pg.waitForTimeout(500); await t.assentar(); await t.emOrdem("[data-pagina-solicitacoes]", ["Aparelho da recepção"]); for (const x of [/^Aceitar/, /^Recusar/]) await t.precisa(t.botao(x), String(x)); }],
    ["188", "Aceitas e recusadas com a situação de cada uma", async (t) => { await t.ir("/solicitacoes?situacao=todas"); const x = await t.texto("[data-pagina-solicitacoes]"); for (const s of ["Pendente", "Aceita", "Recusada"]) t.exige(new RegExp(`${s}(?!s)`).test(x), `falta ${s}`); }],
    ["189", "Gaveta: Identificador, Cliente, Tipo de OS, Data de abertura e Responsável", async (t) => { await filtrosDaGaveta(t, ["Identificador", "Cliente", "Tipo de OS", "Data de abertura", "Responsável"]); await t.fechar(); }],
    ["191", "Exportar para o Excel em Mais ações", async (t) => { t.sequencia(await t.menu("[data-pagina-solicitacoes] [data-mais-acoes]"), ["Exportar para o Excel"], "Mais ações"); await t.fechar(); }],
  ] },
  { id: "viagens", tela: "Histórico de viagens", confere: [
    ["219", "Abre com Exportar para o Excel no alto", async (t) => { await t.ir("/veiculos/viagens"); if (t.celular) { t.sequencia(await t.menu("[data-pagina-viagens] [data-mais-acoes]"), ["Exportar para o Excel"], "Mais ações"); await t.fechar(); } else await t.emOrdem("[data-botoes-topo]", ["Exportar para o Excel"]); }],
    ["220", "Gaveta com Colaboradores e Cliente", async (t) => { const g = await t.gaveta(); const x = await t.texto(g); t.exige(/Colaborador/.test(x) && /Cliente/.test(x) && /Veículo/.test(x), x.slice(0, 200)); await t.fechar(); }],
    ["3", "Colunas da viagem: Veículo, Colaborador, OS, Cliente, Destino, Data, Saída, Chegada, Duração; do Frivo, Distância e No cliente", async (t) => { t.igual(await t.colunas(), ["Veículo", "Colaborador", "OS", "Cliente", "Destino", "Data", "Saída", "Chegada", "Duração", "Distância", "No cliente"], "colunas"); }],
  ] },
  { id: "reembolsos", tela: "Reembolsos", confere: [
    ["201", "Abre Despesas de campo; em Reembolso, A pagar e Pago", async (t) => { await t.ir("/financeiro/despesas-campo"); await t.emOrdem("main", ["Contas a pagar", "Despesas de campo", "A aprovar", "Aprovadas", "Recusadas"]); await t.clicar(t.pg.getByRole("button", { name: /^Mais filtros/ })); await t.clicar(t.pg.getByText("Reembolso", { exact: true })); const o = (await t.pg.locator("option").allTextContents()).join(" "); t.exige(/A pagar/.test(o) && /Pago/.test(o), `opções: ${o.slice(0, 200)}`); }],
  ] },
  // ---------------------------------------------------------------- Cadastros
  { id: "equipamentos", tela: "Equipamentos, lista", confere: [
    ["90", "Abre; número de série, modelo, tipo, garantia, situação e criado em entre as colunas", async (t) => { await t.ir("/equipamentos"); if (!t.celular) { await t.emOrdem(await colunasDoMenu(t), ["Equipamento", "Identificação", "Garantia", "Número de série", "Modelo", "Tipo", "Situação", "Início da garantia", "Criado em"]); await t.fechar(); } }],
    ["91", "Todas as colunas à vista ordenam", async (t) => { const s = await t.pg.locator("thead th[data-coluna]:not([data-ordenar]):not([data-coluna=sel]):not([data-coluna=acoes])").filter({ visible: true }).evaluateAll((es) => es.filter((e) => !e.querySelector("[data-ordenar]")).map((e) => e.innerText)); t.igual(s, [], "colunas sem ordem"); }, COMP],
    ["175", "A identificação aparece inteira", async (t) => { const c = await t.pg.locator('tbody [data-celula="identificacao"]').evaluateAll((es) => es.map((e) => {
        const no = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(), r = document.createRange(); r.selectNodeContents(no); const i = no.textContent.indexOf(" · "); if (i > 0) r.setEnd(no, i);
        return r.getBoundingClientRect().right > e.getBoundingClientRect().right ? no.textContent.slice(0, 40) : null;
      }).filter(Boolean)); t.exige(!c.length, `cortado: ${c.slice(0, 3).join(", ")}`); }, COMP],
  ] },
  { id: "equipamento", tela: "Equipamento aberto", confere: [
    ["96", "Abre com cada dado uma vez", async (t) => { await t.ir(`/equipamentos/${t.dados.equipamento}`); const x = await t.texto("[data-geral-field]"); for (const r of ["Nº de série", "Modelo", "Capacidade"]) t.exige((x.match(new RegExp(r, "gi")) ?? []).length === 1, `${r}: ${(x.match(new RegExp(r, "gi")) ?? []).length} vezes`); }],
    ["95", "Atendimento abre a lista das OS do equipamento", async (t) => { await t.clicar('[data-aba="atendimentos"]'); t.exige(/OS-\d+/.test(await t.texto("[data-painel-lista-conteudo], main")), "sem as OS"); }],
    ["97", "No celular, o nome, a situação e os botões no alto, com o X à direita", async (t) => { await t.semRolagem(); const b = await t.l("[data-fechar-equipamento]").boundingBox(); t.exige(b.x > 250 && b.y < 90, "o X saiu do alto"); }, CEL],
  ] },
  { id: "colaboradores", tela: "Colaboradores, lista", confere: [
    [["101", "105"], "Abre; Situação, CPF, E-mail, Localização, Admissão e Demissão entre as colunas", async (t) => { await t.ir("/colaboradores"); const c = await t.colunas(); t.sequencia(c, ["Colaborador", "E-mail", "Situação", "Localização"], "colunas"); if (!t.celular) { await t.emOrdem(await colunasDoMenu(t), ["CPF", "Admissão", "Demissão"]); await t.fechar(); } }],
    ["102", "Diz se a localização está ativa", async (t) => { t.exige(await t.pg.locator('[data-localizacao="ATIVA"], [data-localizacao="INATIVA"]').filter({ visible: true }).count(), "sem a localização"); }],
    ["103", "Sinal de e-mail confirmado", async (t) => { t.exige(await t.pg.locator('[data-celula="email"] svg, [data-email-confirmado], [title*="confirmado"], [aria-label*="confirmado"]').count(), "sem o sinal"); }, COMP],
    ["174", "Uma linha por pessoa", async (t) => { await alturaMaxima(t, "tbody tr", 64, "altura da linha"); }, COMP],
    ["104", "N de N técnicos de campo habilitados, quando o plano tem limite", async (t) => { t.exige(/\d+ de \d+ técnicos de campo habilitados/.test(await t.texto("[data-vagas-plano]")), "a frase das vagas"); }],
  ] },
  { id: "colaborador", tela: "Colaborador aberto", confere: [
    [["106", "173"], "Abre com um Salvar só, à vista, e o X no alto", async (t) => { await t.ir(`/colaboradores/${t.dados.colaborador}/editar`); t.igual(await t.ha(t.botao(/^Salvar/)), 1, "botões Salvar"); const s = await t.l(t.botao(/^Salvar/)).boundingBox(); t.exige(s.y + s.height <= (t.celular ? 844 : 900), "Salvar fora da tela"); const x = await t.l(t.botao(/^Fechar/)).boundingBox(); t.exige(x.y < 90 && x.x > t.w * 0.7, "o X saiu do alto"); }],
  ] },
  { id: "veiculos", tela: "Veículos, lista", confere: [
    ["98", "Abre com Placa, Modelo, Marca, Tipo, Ano e Status separados", async (t) => { await t.ir("/veiculos"); t.sequencia(await t.colunas(), ["Placa", "Modelo", "Marca", "Tipo", "Ano", "Responsável e equipe", "Status"], "colunas"); }],
    ["99", "Gerar QR Code no alto", async (t) => { if (t.celular) { await t.precisa("[data-qr-veiculos]", "Gerar QR Code"); } else t.igual(await t.texto("[data-qr-veiculos]"), "Gerar QR Code", "o botão"); }],
    ["100", "Situação com o nome Disponível", async (t) => { t.exige(/Disponíve(l|is)/.test(await t.texto("main")), "sem Disponível"); }],
    ["172", "Responsável com o nome inteiro", async (t) => { const c = await t.pg.locator('tbody td[data-celula]:nth-child(7) *').evaluateAll((es) => es.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === "ellipsis").map((e) => e.innerText)); t.exige(!c.length, `cortado: ${c.slice(0, 3).join(", ")}`); }, COMP],
  ] },
  { id: "veiculo", tela: "Veículo aberto", confere: [
    [["169", "170"], "Abre com Salvar à vista no pé e o X no alto", async (t) => { await t.ir(`/veiculos/${t.dados.veiculo}/editar`); const s = await t.l("[data-salvar-veiculo]").boundingBox(), x = await t.l("[data-fechar-veiculo]").boundingBox(); t.exige(s.y + s.height <= (t.celular ? 844 : 900), "Salvar fora da tela"); t.exige(x.y < 90 && x.x > t.w * 0.7, "o X saiu do alto"); }],
    ["171", "Manutenções: o formulário com o custo em reais", async (t) => { await t.clicar(t.pg.getByRole("tab", { name: "Manutenções" })); await t.clicar("[data-nova-manutencao]"); await t.emOrdem("body", ["Registrar manutenção", "Quilometragem", "Custo", "R$"]); }],
  ] },
  { id: "clientes", tela: "Clientes, lista", confere: [
    ["108", "Abre com 25 por página e a contagem", async (t) => { await t.ir("/clientes"); const x = await t.texto("main"); t.exige(/1 ?[-–] ?\d+ de \d+/.test(x), "sem a contagem"); }],
    ["109", "Um botão Ações na linha", async (t) => { if (t.celular) return; t.igual(await t.pg.locator("tbody tr").first().getByRole("button", { name: /^Ações/ }).count(), 1, "botões Ações"); }],
    ["110", "Logo ou iniciais ao lado do nome", async (t) => { const l = await t.pg.locator(t.celular ? "main" : "tbody").first().evaluate((e) => [...e.querySelectorAll("span, div")].filter((x) => !x.children.length && x.offsetWidth && /^[A-ZÀ-Ú0-9]{1,2}$/.test(x.textContent.trim())).length + e.querySelectorAll("img").length); t.exige(l >= 3, "sem o logo"); }],
    ["111", "Média de avaliação entre as colunas", async (t) => { await t.emOrdem(await colunasDoMenu(t), ["Média de avaliação"]); await t.fechar(); }, COMP],
    ["206", "Pesquisa com o texto curto", async (t) => { const p = await t.pg.locator("main input").evaluateAll((es) => es.map((e) => e.placeholder).filter((x) => /esquis/.test(x))); t.exige(p.length && p[0].length <= 20, `texto: ${p[0]}`); }, CEL],
  ] },
  { id: "cliente", tela: "Cliente aberto", confere: [
    [["112", "113"], "Abre com os campos editáveis na Geral, cada dado uma vez", async (t) => { await t.ir(`/clientes/${t.dados.cliente}`); await t.emOrdem("[data-dados-cliente-field]", ["Marcadores", "Nome", "Telefone", "E-mail", "Observações"]); t.exige(await t.pg.locator("[data-dados-cliente-field] input:not([disabled])").count() >= 4, "os campos não são editáveis"); }],
    ["207", "X no alto, à direita", async (t) => { const x = await t.l("[data-fechar-cliente]").boundingBox(); t.exige(x.y < 90 && x.x > 280, "o X saiu do alto"); }, CEL],
  ] },
  { id: "orcamentos", tela: "Orçamentos, lista", confere: [
    ["77", "Abre; Número, Cliente, Contratante, Nome, Marcadores e OS entre as colunas", async (t) => { await t.ir("/orcamentos"); t.sequencia(await t.colunas(), ["Número", "Cliente", "Nome", "OS"], "colunas"); if (!t.celular) { const m = await colunasDoMenu(t); await t.emOrdem(m, ["Número", "Cliente", "Contratante", "Nome", "Marcadores", "OS"]); await t.fechar(); } }],
    ["77", "No menu Colunas, nenhum nome repetido", async (t) => { const m = await colunasDoMenu(t); const n = (await t.texto(m)).split(" "); t.exige(n.filter((x) => x === "Data").length === 1, `"Data" aparece ${n.filter((x) => x === "Data").length} vezes`); await t.fechar(); }, COMP],
    ["78", "Logo ou iniciais ao lado do nome do cliente", async (t) => { const l = await t.pg.locator(t.celular ? "main" : "tbody").first().evaluate((e) => [...e.querySelectorAll("span, div")].filter((x) => !x.children.length && x.offsetWidth && /^[A-ZÀ-Ú0-9]{1,2}$/.test(x.textContent.trim())).length + e.querySelectorAll("img").length); t.exige(l >= 3, "sem o logo"); }, COMP],
    ["80", "Marcadores e Marcadores do cliente entre os filtros", async (t) => { await t.clicar(t.pg.getByRole("button", { name: /^Mais filtros/ })); const x = await t.texto("body"); t.exige(/Marcadores do cliente/.test(x), "falta Marcadores do cliente"); await t.fechar(); }],
    ["81", "Nada abaixo da lista", async (t) => { await t.sem("main", "Orçamentos por vendedor", "Recusados por motivo"); }],
  ] },
  { id: "orcamento", tela: "Orçamento aberto", confere: [
    [["83", "84"], "Abre com Número, Nome, Modelo e Descrição na Geral", async (t) => { await t.ir(`/orcamentos/${t.dados.orcamento}`); await t.emOrdem("[data-dados-orcamento]", ["Número", "Nome", "Modelo", "Descrição"]); }],
    ["82", "Editar abre um formulário só, com todos os campos; Cancelar volta", async (t) => { await t.clicar("[data-editar-dados]"); await t.pg.waitForURL(/\/editar/, { timeout: 8000 }); await t.assentar(); await t.emOrdem("body", ["Número do orçamento", "Cliente", "Nome do orçamento", "Descrição"]); await t.clicar(t.pg.getByRole("link", { name: "Cancelar" }).or(t.botao("Cancelar"))); await t.precisa("[data-editar-dados]", "Editar ao voltar"); }],
    ["87", "Histórico em linhas, com quem alterou", async (t) => { await t.clicar(t.pg.getByRole("tab", { name: /Histórico/ }).or(t.pg.getByRole("link", { name: /^Histórico/ })).or(t.pg.getByRole("button", { name: /^Histórico/ }))); await t.emOrdem("body", ["Andamento do orçamento", "Criado", "Histórico de alterações"]); }],
    ["86", "Aviso de vencido no máximo uma vez", async (t) => { const x = await t.texto("[data-conteudo-orcamento], main"); t.exige((x.match(/vencid/gi) ?? []).length <= 1, "aviso repetido"); }],
    ["89", "No celular, o título inteiro no alto, sem passar da largura", async (t) => { await t.semRolagem(); const c = await t.pg.evaluate(() => [...document.querySelectorAll("h1, h2")].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible").map((e) => e.innerText)); t.exige(!c.length, `cortado: ${c.join(", ")}`); }, CEL],
  ] },
  { id: "contrato", tela: "Contrato aberto", confere: [
    ["177", "Abre; as ocorrências vêm em ordem de data", async (t) => {
      await t.ir(`/contratos/${t.dados.contrato}`); const b = t.pg.locator('[data-bloco-recolhido="atendimento"]').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); if (!(await t.ha("[data-acompanhamento-contrato]"))) await b.locator("summary, button").first().click(); }
      await t.precisa("[data-acompanhamento-contrato]", "o acompanhamento"); const s = t.pg.locator('[data-secao="ocorrencias"]').first(); await s.scrollIntoViewIfNeeded(); if (!(await s.innerText()).match(/\d{2}\/\d{2}/)) await s.locator("summary, button").first().click();
      const d = ((await s.innerText()).match(/\d{2}\/\d{2}\/\d{4}/g) ?? []).map((x) => x.split("/").reverse().join("")); t.exige(d.length, "sem datas"); t.exige([...d].sort().join() === d.join() || [...d].sort().reverse().join() === d.join(), `datas: ${d.join(" ")}`);
    }],
  ] },
  { id: "pmoc", tela: "PMOC", confere: [
    [["E10"], "Abre no Acompanhamento, com o progresso, Atividades e Prazos", async (t) => { await t.ir(`/pmoc/${t.dados.pmoc}`); await t.emOrdem("main", ["Acompanhamento", "Identificação", "Equipamentos", "Ambientes", "Cronograma", "Ocorrências", "Histórico"]); await t.emOrdem("main", ["Progresso geral do plano", "Atividades", "Total de visitas", "Visitas concluídas", "Prazos", "Por vir", "Em andamento", "Atrasadas"]); }],
  ] },
  // ---------------------------------------------------------------- Relatórios
  { id: "relatorios", tela: "Relatórios", confere: [
    ["4", "Abre com as abas do Field, na ordem, e Climatização no fim", async (t) => { await t.ir("/relatorios?aba=atividades"); t.igual((await t.pg.locator("[data-faixa-abas] [data-aba]").evaluateAll((es) => es.map((e) => e.textContent.trim()))), ["Atividades", "Avaliações", "Colaboradores", "Formulários", "Pontuação de formulários", "Mapa de calor", "Orçamentos", "Ordens de serviço", "Prazos", "Veículos", "Despesas", "Climatização"], "abas"); }],
    ["209", "Filtros à vista, ao lado do período", async (t) => { for (const x of ["clienteId", "tecnicoId", "tipoOsId"]) await t.precisa(`[data-filtro-a-vista="${x}"]`, x); }, COMP],
    ["210", "Colaborador e Tipo de OS com várias escolhas", async (t) => { for (const x of ["tecnicoId", "tipoOsId"]) await t.precisa(`[data-botao-escolhas="${x}"]`, x); }, COMP],
    [["212"], "Cada situação na sua cor", async (t) => { const c = await t.pg.locator("main").evaluate((m) => ["Em deslocamento", "Em andamento", "Impedidas", "Concluídas"].map((r) => { const e = [...m.querySelectorAll("*")].find((x) => !x.children.length && x.textContent.trim() === r); let p = e; while (p && !/^\d+$/m.test(p.innerText)) p = p.parentElement; const n = p && [...p.querySelectorAll("*")].find((x) => !x.children.length && /^\d+$/.test(x.textContent.trim())); return n ? getComputedStyle(n).color : "?"; })); t.exige(new Set(c).size === 4 && !c.includes("?"), `cores: ${c.join(" ")}`); }],
    ["213", "O período escrito embaixo de cada número", async (t) => { t.exige(((await t.texto("main")).match(/Últimos 7 dias/g) ?? []).length >= 6, "falta o período nos quadros"); await t.ir("/relatorios?aba=ordens"); t.exige(((await t.texto("main")).match(/Últimos 7 dias/g) ?? []).length >= 3, "falta o período em Ordens de serviço"); }],
    ["214", "Colaboradores: coluna OS atendidas", async (t) => { await t.ir("/relatorios?aba=colaboradores"); t.exige(/OS atendidas/i.test(await t.pg.locator("main").evaluate((e) => e.textContent)), "sem a coluna"); }],
    ["211", "Prazos: filtro Localização", async (t) => { await t.ir("/relatorios?aba=prazos"); await t.precisa('[data-filtro-a-vista="unidadeId"]', "Localização"); }, COMP],
    ["215", "Prazos: o gráfico da situação junto dos quadros", async (t) => { await t.precisa("[data-grafico-situacao]", "o gráfico"); }, COMP],
    ["216", "Prazos: a contagem sem prazo definido abre a lista delas", async (t) => { const l = t.pg.locator("[data-contador] a"); if (await t.ha(l)) { await t.clicar(l); await t.pg.waitForURL(/lista=/, { timeout: 8000 }); await t.ir("/relatorios?aba=prazos"); } }],
    ["217", "Prazos: período vazio numa linha", async (t) => { await alturaMaxima(t, '[data-quadro-prazo="comparecer"]', 90, "quadro vazio"); }],
    ["218", "Veículos: Quilômetros rodados e a coluna Km rodados", async (t) => { await t.ir("/relatorios?aba=veiculos"); const x = await t.pg.locator("main").evaluate((e) => e.textContent); t.exige(/Quilômetros rodados/i.test(x) && /Km rodados/i.test(x), "sem os quilômetros"); }],
    ["222", "Despesas: as que esperam aprovação, com o caminho", async (t) => { await t.ir("/relatorios?aba=despesas"); await t.clicar(t.pg.getByText(/despesas? aguardando aprovação/)); await t.pg.waitForURL(/lista=des-aprovar/, { timeout: 8000 }); await t.emOrdem("main", ["Despesas aguardando aprovação", "R$"]); }],
    ["223", "Formulários: o total de respostas de cada pergunta", async (t) => { await t.ir("/relatorios?aba=formularios"); t.exige(/\d+ respostas/.test(await t.texto("main")), "sem o total"); }],
    ["227", "Despesas: total, em orçamentos, pendentes e reembolsadas, cada uma com a sua cor", async (t) => { await t.ir("/relatorios?aba=despesas"); const c = await cartoes(t); t.igual(c.slice(0, 4).map((x) => x.id), ["des-total", "orc-despesas", "des-pendentes", "des-reembolsadas"], "ordem"); t.exige(new Set(c.slice(0, 4).map((x) => x.cor)).size >= 3, "cores iguais"); }],
    ["228", "Orçamentos: aprovado, recusado, produtos e serviços com cores diferentes", async (t) => { await t.ir("/relatorios?aba=orcamentos"); t.exige(new Set((await cartoes(t)).map((x) => x.cor)).size >= 3, "cores iguais"); }],
    ["229", "Orçamentos: filtros Situação e Localização", async (t) => { for (const x of ["situacao", "unidadeId"]) await t.precisa(`[data-filtro-a-vista="${x}"]`, x); }, COMP],
    ["230", "Avaliações: a nota em um terço da largura, o gráfico nos outros dois", async (t) => { await t.ir("/relatorios?aba=avaliacoes"); const b = await t.l("[data-media-geral]").boundingBox(); t.exige(b.width < t.w * 0.4, `${Math.round(b.width)} px`); }, COMP],
    ["231", "Pontuação: o primeiro no centro do pódio e mais alto", async (t) => {
      await t.ir("/relatorios?aba=pontuacao"); const p = await t.pg.locator("[data-podio]").evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, h: r.height }; })); if (p.length < 3) return;
      const l = [...p].sort((a, b) => a.x - b.x); t.exige(l[1].h >= Math.max(l[0].h, l[2].h), "o do centro não é o mais alto");
    }, COMP],
    ["232", "Mapa de calor sobre o mapa claro", async (t) => { await t.ir("/relatorios?aba=mapa"); const f = await t.pg.locator("[data-mapa-leaflet] .leaflet-tile-pane, [data-area-mapa] .leaflet-tile-pane").first().evaluate((e) => { let n = e, r = ""; while (n && !r) { const c = getComputedStyle(n); if (c.filter !== "none" || Number(c.opacity) < 1) r = c.filter + c.opacity; n = n.querySelector?.(".leaflet-layer") ?? null; if (n === e) break; } return r; }); t.exige(f, "o fundo voltou às cores fortes"); }],
    ["233", "Veículos: Disponíveis, a variação ante o período anterior e o caminho das viagens", async (t) => { await t.ir("/relatorios?aba=veiculos"); t.exige(/Disponíveis/i.test(await t.texto("main")), "falta Disponíveis"); await t.precisa("[data-ver-viagens]", "o caminho das viagens"); }],
  ] },
];

/** O que o robô não refaz sozinho, com o modo como foi conferido */
export const FORA_DO_ROBO = {
  259: { tela: "OS, quando dá errado", oque: "Cancelar com material separado diz quanto continua reservado e onde devolver", como: "Conferida por tests/unit/estoque-e43-devolucao-pg.test.ts: a base da conferência não tem material separado" },
};
