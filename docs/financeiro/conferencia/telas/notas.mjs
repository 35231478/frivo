// Notas fiscais de serviço (NFS-e), notas fiscais de produto (NF-e) e notas recebidas. Os dados vêm de sementes/e.ts: as notas
// entram prontas no banco e nenhuma conferência envia nada ao emissor.
const NFSE = "/financeiro/notas-fiscais", NFE = "/financeiro/notas-fiscais?tipo=nfe", RECEBIDAS = "/financeiro/notas-recebidas";
const linhas = (t, texto) => t.achar("main tbody tr", texto);
export async function linha(t, texto) { const l = linhas(t, texto).first(); t.certo(await l.count(), `a lista não tem a linha ${texto} (rode a semente E)`); return l; }
/** A lista lembra o último filtro: cada conferência começa sem ele, mesmo quando abre a tela de novo */
const esquecer = (t) => t.pg.addInitScript(() => { for (const k of Object.keys(localStorage)) if (/^frivo:filtros/.test(k)) localStorage.removeItem(k); });
/** Na página nova o ponteiro nasce no canto (0,0), em cima do menu lateral, que abre por cima da tela: tira o ponteiro dali */
const menuRecolhido = async (t) => t.pg.mouse.move(t.largura * 0.6, t.pg.viewportSize().height - 3).then(() => t.pg.waitForTimeout(150)).then(() => t.pg.waitForFunction(() => { const e = document.querySelector("[data-menu-lateral]"); return !e || (e.dataset.menuLateral !== "hover" && e.getBoundingClientRect().width < 80); }, null, { timeout: 4000 })).catch(() => {});
export const semFiltroLembrado = (telas) => telas.map((x) => ({
  ...x,
  linhas: Object.fromEntries(Object.entries(x.linhas).map(([n, c]) => [n, !c.faz ? c : { ...c, rota: null, faz: async (t) => { await esquecer(t); await t.ir(c.rota ?? x.rota); await menuRecolhido(t); await c.faz(t); } }])),
  retrato: x.retrato && { ...x.retrato, antes: limpa(x.retrato.antes, x.rota), ...(x.retrato.volta && { volta: { ...x.retrato.volta, antes: limpa(x.retrato.volta.antes, x.rota) } }) },
}));
const limpa = (antes, rota) => async (t) => { if (!t.esqueceu) { t.esqueceu = true; await esquecer(t); } if (t.rota() !== rota) await t.ir(rota); await menuRecolhido(t); await antes?.(t); };
/** Abre o menu da linha e devolve os itens */
const acoes = async (t, texto) => t.menu((await linha(t, texto)).locator("button[aria-haspopup=menu], button[aria-label*='Ações'], button:has-text('Ações')").last());
export const escolher = (t, item) => t.clicar("[role=menuitem], [role=menuitemcheckbox]", item instanceof RegExp ? item : new RegExp(`^\\s*${item.replace(/[/.()]/g, "\\$&")}\\s*$`));
/** Clica num link e espera a rota nova */
export async function seguir(t, rota, ...alvo) { await t.clicar(...alvo); await t.pg.waitForURL((u) => rota.test(u.pathname + u.search), { timeout: 8000 }).catch(() => {}); await t.pronta(400); t.certo(rota.test(t.rota()), `abriu ${t.rota()}`); }
/** Abre o grupo do menu lateral, na tela de agora (Operacional ou Financeiro), e devolve os itens dele */
export async function menuLateral(t, grupo) {
  await t.pg.mouse.move(700, 500); await t.pg.mouse.move(24, 420, { steps: 5 }); await t.pg.waitForTimeout(900);
  const b = t.achar("aside nav button[aria-expanded]", new RegExp(`^\\s*${grupo}\\s*$`)).first(); t.certo(await b.count(), `o menu não tem o grupo ${grupo}: ${(await t.textos("aside nav button, aside nav a")).join(", ")}`);
  if (await b.getAttribute("aria-expanded") !== "true") { await b.click(); await t.pg.waitForTimeout(400); }
  return (await b.locator("xpath=..").locator("a").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
}
/** Liga um filtro do Mais filtros */
export async function filtro(t, nome) {
  const l = await t.menu("main button", /^Mais filtros$/);
  t.certo(l.includes(nome), `Mais filtros não tem ${nome}: ${l.join(", ")}`);
  await escolher(t, nome);
}
/** Escreve no campo do filtro e aplica */
export async function escrever(t, campo, texto) { await t.achar(campo).first().fill(texto); await t.pg.keyboard.press("Enter"); await t.pronta(500); }
/** Escolhe num campo de busca (o que abre a lista ao clicar) */
export async function escolherNaBusca(t, botao, texto) { await t.clicar(botao); await t.pg.keyboard.type(texto); await t.pronta(400); await t.clicar("[role=option]", texto); await t.pronta(500); }
const numeros = (t) => t.textos("main tbody tr [data-origem] a");
export const soEstas = async (t, regex, oque) => { const l = await linhas(t).allInnerTexts(); t.certo(l.length > 0 && l.every((x) => regex.test(x)), `${oque} não filtra: ${l.map((x) => x.replace(/\s+/g, " ").slice(0, 70)).join(" / ") || "lista vazia"}`); };
/** Os quadros da faixa: rótulo sem a quantidade */
const quadros = async (t) => (await t.textos("[data-card]")).map((x) => x.replace(/\s*\(.*/, ""));
const semIcone = async (t) => {
  const q = t.achar("[data-card]"); t.igual(await q.locator("svg").count(), 0, "ícones dentro dos quadros");
  const c = await Promise.all((await q.all()).map((e) => e.boundingBox()));
  c.slice(1).forEach((b, i) => t.certo(Math.abs(b.y - c[i].y) < 2 && b.x - (c[i].x + c[i].width) < 3, "os quadros não estão colados numa faixa só"));
};
const topo = (t) => t.textos("[data-topo-notas] a, [data-topo-notas] button, [data-topo-notas] ~ * button");

export default semFiltroLembrado([{
  id: "notas-de-servico", nome: "Notas fiscais de serviço (lista)", rota: NFSE,
  retrato: {
    menus: [["Mais opções", "main button", /^\s*Mais opções\s*$/], ["Mais filtros", "main button", /^Mais filtros$/], ["Colunas (⊕)", "thead button[aria-label*='olunas']"], ["Ações da nota em aberto", "tbody tr:has-text('CNF-E5') button", /^Ações$/], ["Ações da nota com falha", "tbody tr:has-text('CNF-E3') button", /^Ações$/], ["Ações da nota emitida", "tbody tr:has-text('CNF-E1') button", /^Ações$/], ["Ações da nota cancelada", "tbody tr:has-text('CNF-E4') button", /^Ações$/]],
    cliques: [["Nova venda", "[data-nova-venda]"], ["Período", "main button", /^\s*\S+ de \d{4}\s*$/], ["Nota emitida", "tbody tr:has-text('CNF-E1') [data-valor]"], ["Fatura", "tbody tr:has-text('CNF-E1') [data-origem] a"], ["Quadro Com falha", "[data-card=falha]"]],
    volta: { antes: async (t) => { await t.clicar("[data-card=emitidas]"); await t.pronta(500); await t.pg.evaluate(() => scrollTo(0, 0)); }, abrir: (t) => t.clicar("tbody tr:has-text('CNF-E1') [data-valor]") },
    celular: { menus: [["Mais ações", "main button", /Mais (ações|opções)/], ["Mais filtros", "main button", /Mais filtros/]], cliques: [["Nova venda", "[data-nova-venda]"], ["Quadro Com falha", "[data-card=falha]"]], volta: undefined },
  },
  linhas: {
    406: { confere: "Nova venda é o primeiro botão do topo e abre a venda nova", faz: async (t) => {
      t.igual((await topo(t))[0], "Nova venda", "o primeiro botão do topo"); await seguir(t, /^\/financeiro\/faturas\/nova/, "[data-nova-venda]");
    } },
    407: { confere: "Exportar fica à vista ao lado de Nova venda e baixa a lista", faz: async (t) => {
      t.igual((await topo(t))[1], "Exportar", "o botão ao lado de Nova venda");
      const a = await t.baixar("[data-topo-notas] button", "Exportar"); t.certo(/\.(csv|xlsx)$/.test(a), `baixou ${a}`);
    } },
    408: { confere: "Imprimir fica à vista e imprime a lista", faz: async (t) => {
      await t.clicar("[data-topo-notas] button", /^\s*Imprimir\s*$/); t.certo(await t.pg.evaluate(() => window.__imprimiu), "Imprimir não chama a impressão");
    } },
    409: { confere: "Mais filtros tem Cliente e Serviço, e cada um filtra a lista", faz: async (t) => {
      await filtro(t, "Cliente"); await escolherNaBusca(t, "[data-filtro-cliente] button, button[data-filtro-cliente]", "Hotel"); await soEstas(t, /Hotel Ipê/, "Cliente");
      await t.ir(NFSE); await filtro(t, "Serviço"); await escolherNaBusca(t, "[data-filtro-servico] button, button[data-filtro-servico]", "Manutenção preventiva"); await soEstas(t, /CNF-E/, "Serviço");
      await t.ir(NFSE); await filtro(t, "Serviço"); await escolherNaBusca(t, "[data-filtro-servico] button, button[data-filtro-servico]", "Limpeza química"); t.certo(!(await numeros(t)).length, "Serviço não filtra: nenhuma nota é de limpeza química");
    } },
    410: { confere: "Mais filtros tem o número da venda, da NFS-e e do RPS, e cada um filtra a lista", faz: async (t) => {
      for (const [nome, valor, venda] of [["Número da venda", "CNF-E3", "CNF-E3"], ["Número da NFS-e", "3104", "CNF-E4"], ["Número do RPS", "4103", "CNF-E3"]]) {
        await t.ir(NFSE); await filtro(t, nome); await escrever(t, `main input[aria-label="${nome}"]`, valor); await soEstas(t, new RegExp(venda), nome);
      }
    } },
    411: { confere: "Mais filtros tem Tipo de negociação, que separa a venda avulsa da de contrato", faz: async (t) => {
      await filtro(t, "Tipo de negociação");
      const s = t.achar("[data-filtro-negociacao]").first(), l = (await s.locator("option").allInnerTexts()).slice(1); t.igual(l.length, 2, `tipos (${l.join(", ")})`);
      await s.selectOption({ index: l.findIndex((x) => /ontrato/.test(x)) + 1 }); await t.pronta(600); await soEstas(t, /CNF-E2[\s\S]*Contrato/, "Tipo de negociação");
    } },
    412: { confere: "Faixa única de quadros colados, sem ícones, na ordem do Conta Azul", faz: async (t) => { t.igual(await quadros(t), ["Em aberto", "Em transmissão", "Emitidas", "Com falha", "Canceladas", "Total do período"], "quadros"); await semIcone(t); } },
    413: { confere: "Em aberto filtra a própria lista, com as faturas prontas para envio", faz: async (t) => {
      await t.clicar("[data-card=aberto]"); await t.pronta(500);
      t.certo(t.rota().startsWith(NFSE), `Em aberto leva a ${t.rota()}`); const l = await numeros(t);
      t.certo(l.some((x) => /CNF-E5/.test(x)) && l.some((x) => /CNF-E6/.test(x)) && !l.some((x) => /CNF-E[1-4]$/.test(x)), `a lista em aberto mostra ${l.join(", ")}`);
    } },
    414: { confere: "A barra com a quantidade selecionada fica acima da tabela sem nada marcado", faz: async (t) => {
      await t.temTexto(/0 registros? selecionados?/); const [b, h] = [await t.caixa("main :text-matches('0 registros? selecionados?')"), await t.caixa("main thead")];
      t.certo(b.y < h.y, "a barra não está acima da tabela");
    } },
    415: { confere: "Marcar linhas liga Emitir notas fiscais, que abre a emissão em lote (sem enviar)", faz: async (t) => {
      const b = t.achar("[data-emitir-selecionadas]").first(); t.certo(await b.evaluate((e) => e.disabled || e.getAttribute("aria-disabled") === "true"), "Emitir notas fiscais está ligado sem nada marcado");
      for (const x of ["CNF-E5", "CNF-E6"]) await t.clicar((await linha(t, x)).locator("input[type=checkbox]"));
      await t.clicar(b); const j = await t.janela(); t.certo(/Emitir NFS-e de 2/.test(j), `abriu "${j}"`); await t.esc();
    } },
    416: { confere: "Colunas na ordem Data, Número, Venda, Cliente, Valor, Situação e Ações", faz: async (t) => t.ordem(await t.colunas(), [/^Data/, /^Número/, "Venda", "Cliente", "Valor (R$)", "Situação", "Ações"], "colunas") },
    417: { confere: "Data e Valor ordenam a lista", faz: async (t) => {
      const valores = async () => (await t.textos("main tbody [data-valor]")).map((x) => Number(x.replace(/\./g, "").replace(",", ".")));
      await t.clicar("main thead th button", /Valor/); await t.pronta(500); let v = await valores(); t.igual(v, [...v].sort((a, b) => b - a), "Valor do maior para o menor");
      await t.clicar("main thead th button", /Valor/); await t.pronta(500); v = await valores(); t.igual(v, [...v].sort((a, b) => a - b), "Valor do menor para o maior");
      await t.ir(NFSE); const minhas = async () => (await numeros(t)).filter((x) => /CNF-E/.test(x)), antes = await minhas(); await t.clicar("main thead th button", /Data/); await t.pronta(500); const agora = await minhas();
      t.certo(/CNF-E6/.test(antes[0]) && /CNF-E1/.test(agora[0]), `Data não inverte a lista: ${antes.join(", ")} e depois ${agora.join(", ")}`);
    } },
    418: { confere: "A coluna se chama Cliente", faz: async (t) => { const l = await t.colunas(); t.certo(l.includes("Cliente") && !l.includes("Tomador"), `colunas: ${l.join(", ")}`); } },
    419: { confere: "A coluna Número mostra o número da NFS-e e, embaixo, o do RPS", faz: async (t) => {
      const l = await linha(t, "CNF-E1"), n = await t.caixa(l.locator("text=/^3101$/")), r = await t.caixa(l.locator("[data-rps]"));
      t.certo(r.y > n.y, "o RPS não está embaixo do número"); t.certo(/4101/.test(await l.locator("[data-rps]").innerText()), "não mostra o número do RPS");
    } },
    420: { confere: "O selo embaixo da venda diz se é avulsa ou de contrato", faz: async (t) => {
      for (const [x, selo] of [["CNF-E1", "Avulsa"], ["CNF-E2", "Contrato"]]) {
        const l = await linha(t, x); t.igual((await l.locator("[data-negociacao]").innerText()).trim(), selo, `selo da ${x}`);
        t.certo((await t.caixa(l.locator("[data-negociacao]"))).y > (await t.caixa(l.locator("[data-origem] a"))).y, "o selo não está embaixo da venda");
      }
    } },
    421: { confere: "A nota com falha tem a barra vermelha na lateral da linha; as outras não", faz: async (t) => {
      const barra = async (x) => (await linha(t, x)).locator("td").first().evaluate((e) => getComputedStyle(e).boxShadow + getComputedStyle(e).borderLeft);
      const [f, o] = [await barra("CNF-E3"), await barra("CNF-E1")]; t.certo(/inset/.test(f) && /rgb\(1\d\d, \d\d, \d\d\)/.test(f), `sem barra vermelha na falha (${f})`); t.certo(f !== o, "a linha sem falha tem a mesma barra");
    } },
    422: { confere: "Cada linha tem o botão Ações com texto, com o menu", faz: async (t) => {
      t.igual(await t.quantos("main tbody button", /^\s*Ações\s*$/), await t.quantos("main tbody tr"), "botões Ações"); t.certo((await acoes(t, "CNF-E1")).includes("Visualizar NFS-e"), "o menu não tem Visualizar NFS-e");
    } },
    423: { confere: "Cancelar nota abre a janela que pergunta só a nota ou a nota e a venda (sem enviar)", faz: async (t) => {
      const l = await acoes(t, "CNF-E1"); t.certo(l.includes("Cancelar nota"), `o menu tem ${l.join(", ")}`); await escolher(t, "Cancelar nota"); await t.pronta(500);
      t.certo(/Cancelar nota fiscal/.test(await t.janela()), `abriu "${await t.janela()}"`); await t.temTexto("Só a nota", "[role=dialog]"); await t.temTexto("A nota e a venda", "[role=dialog]");
      await t.clicar("[role=dialog] [data-opcao=venda]"); await t.temTexto(/fatura CNF-E1|conta a receber/i, "[role=dialog]"); await t.esc();
    } },
    424: { confere: "A nota cancelada ainda oferece a DANFSE e o XML, ligados", faz: async (t) => {
      const l = await acoes(t, "CNF-E4"); t.ordem(l, [/DANFSE/, /XML/], "menu da cancelada");
      for (const x of [/DANFSE/, /XML/]) t.certo(await t.achar("[role=menuitem]", x).first().evaluate((e) => !e.disabled && e.getAttribute("aria-disabled") !== "true"), `${x} está apagado`);
    } },
    425: { confere: "A linha pronta para envio e o rascunho podem ser vistos e excluídos na lista", faz: async (t) => {
      const medicaoId = (await (await linha(t, "CNF-E5")).locator("[data-origem] a").getAttribute("href")).split("/").pop();
      const rascunho = { medicaoId, discriminacoes: { "14.01": "Manutenção de splits" } }, rota = "/api/fiscal/notas/rascunho";
      const desfazer = async () => { await t.pg.request.put(new URL(rota, t.pg.url()).href, { data: rascunho }); await t.pg.request.delete(new URL(`${rota}?medicaoId=${medicaoId}`, t.pg.url()).href); };
      let l = await acoes(t, "CNF-E5"); t.ordem(l, ["Visualizar NFS-e", "Excluir nota"], "menu da linha pronta");
      await escolher(t, "Visualizar NFS-e"); await t.pronta(500); t.certo(/Visualizar NFS-e/.test(await t.janela()), `Visualizar abriu "${await t.janela()}"`); await t.ir(NFSE);
      try {
        await acoes(t, "CNF-E5"); await escolher(t, "Excluir nota"); await t.clicar("[role=dialog] button, [role=alertdialog] button", /^Excluir$/); await t.pronta(600); await t.ir(NFSE);
        t.certo(!(await linhas(t, "CNF-E5").count()), "a linha continua na lista depois de Excluir");
        const r = await t.pg.request.put(new URL(rota, t.pg.url()).href, { data: rascunho }); t.certo(r.ok(), `não salva o rascunho (${r.status()})`);
        await t.ir(NFSE); l = await acoes(t, "CNF-E5"); t.certo(l.includes("Visualizar NFS-e") && l.some((x) => /Descartar rascunho|Excluir/.test(x)), `menu do rascunho: ${l.join(", ")}`);
      } finally { await desfazer(); }
    } },
    426: { confere: "A nota abre em tela própria, com endereço dela", faz: async (t) => { await acoes(t, "CNF-E1"); await escolher(t, "Visualizar NFS-e"); await t.pg.waitForURL(/notas-fiscais\/\w+/, { timeout: 6000 }).catch(() => {}); await t.pronta(); t.certo(/^\/financeiro\/notas-fiscais\/\w{8,}/.test(t.rota()), `a nota abre em ${t.rota()}`); await t.temTexto(/NFS-e 3101/, "[role=dialog], main"); } },
    427: { confere: "Sem nota no período, o cabeçalho da tabela fica e a mensagem entra embaixo", faz: async (t) => { await t.clicar("button[aria-label='Período seguinte']"); await t.pronta(500); t.ordem(await t.colunas(), [/^Data/, "Cliente", "Situação"], "cabeçalho com a lista vazia"); await t.temTexto(/Nenhuma nota/, "main tbody"); } },
    686: { confere: "ⓘ à vista nos títulos Data e Número, que abre a explicação", faz: async (t) => {
      for (const x of ["Data", "Número"]) {
        const b = t.achar("main thead th", new RegExp(`^\\s*${x}`)).first().locator("button[aria-label^='Ajuda'], [data-dica]").first();
        t.certo(await b.count() && await b.isVisible(), `${x} não tem ⓘ`); await b.click(); await t.pg.waitForTimeout(500); t.certo(await t.ha("[role=tooltip], [role=dialog], [data-dica-aberta], [role=note]"), `o ⓘ de ${x} não abre`); await t.pg.mouse.move(700, 890); await t.pg.waitForTimeout(300);
      }
    } },
    722: { confere: "A nota cancelada aparece na lista ao abrir, sem escolher quadro (print de 23/12 do Conta Azul)", faz: async (t) => { t.igual(t.rota(), NFSE, "rota ao abrir"); await linha(t, "CNF-E4"); t.certo(/Cancelada/.test(await (await linha(t, "CNF-E4")).innerText()), "a linha não diz Cancelada"); } },
  },
}, {
  id: "nota-de-servico", nome: "Nota fiscal de serviço (detalhe)", rota: NFSE,
  retrato: { antes: async (t) => { await t.ir(`${NFSE}?q=3101`); const id = await t.pg.locator("main [data-nota]").first().getAttribute("data-nota"); await t.ir(`${NFSE}/${id}`); } },
  linhas: {},
}, {
  id: "notas-de-produto", nome: "Notas fiscais de produto (lista)", rota: NFE,
  retrato: {
    menus: [["Nova", "main button", /^\s*Nova\s*$/], ["Ações", "main [data-acoes-nfe], main button", /^\s*Ações\s*$/], ["Ações da nota emitida", "tbody tr:has-text('501') button"], ["Ações da nota com falha", "tbody tr:has-text('503') button"], ["Ações da nota cancelada", "tbody tr:has-text('502') button"]],
    cliques: [["Quadro Pendentes", "[data-card]", /Pendentes/], ["Primeira linha", "tbody tr:has-text('501') td:nth-child(3)"]],
    celular: { menus: [["Nova", "main button", /^\s*Nova\s*$/], ["Ações", "main button", /^\s*Ações\s*$/]], cliques: [["Quadro Pendentes", "[data-card]", /Pendentes/]] },
  },
  linhas: {
    428: { confere: "Ações envia as NF-e do período ao contador, sem sair da tela (sem enviar)", faz: async (t) => {
      const l = await t.menu("main button", /^\s*Ações\s*$/); t.certo(l.includes("Enviar NF-e ao contador"), `Ações tem ${l.join(", ")}`); await escolher(t, "Enviar NF-e ao contador"); await t.pronta(500);
      t.igual(await t.janela(), "Enviar NF-e ao contador", "janela"); await t.temTexto(/Período.*Emitidas \d+.*Enviar/, "[role=dialog]"); await t.esc();
    } },
    429: { confere: "Os quadros são canceladas, pendentes e emitidas, com o valor de cada um", faz: async (t) => {
      t.ordem(await quadros(t), ["Canceladas", "Pendentes", "Emitidas"], "quadros"); await t.clicar("[data-card]", /Canceladas/); await t.pronta(500); await soEstas(t, /Cancelada/, "O quadro Canceladas");
    } },
    430: { confere: "Valor (R$) é a última coluna antes de Ações", faz: async (t) => { const l = await t.colunas(); t.igual(l.slice(-2), ["Valor (R$)", "Ações"], `últimas colunas de ${l.join(", ")}`); } },
    431: { confere: "As colunas se chamam Tipo e Situação", faz: async (t) => t.ordem(await t.colunas(), [/^Série/, "Emissão", "Cliente/Fornecedor", "Tipo", "Situação", "Valor (R$)"], "colunas") },
    432: { confere: "A nota emitida gera a NF-e de devolução a partir dela (sem emitir)", faz: async (t) => {
      const l = await acoes(t, "501"); t.certo(l.includes("Gerar NF-e de devolução"), `o menu tem ${l.join(", ")}`); await escolher(t, "Gerar NF-e de devolução"); await t.pronta(500);
      t.certo(/NF-e de devolução/.test(await t.janela()), `abriu "${await t.janela()}"`); await t.temTexto(/Capacitor.*CFOP de entrada.*Quantidade/, "[role=dialog]"); await t.esc();
    } },
    433: { confere: "A nota ainda não emitida pré-visualiza o DANFE em PDF", faz: async (t) => {
      const l = await acoes(t, "503"); t.certo(l.includes("Pré-visualizar DANFE"), `o menu tem ${l.join(", ")}`);
      const r = await t.pg.request.get(new URL(await t.achar("[role=menuitem]", "Pré-visualizar DANFE").first().getAttribute("href"), t.pg.url()).href); t.certo(r.ok() && /pdf/.test(r.headers()["content-type"]), `a prévia devolve ${r.status()}`);
    } },
    434: { confere: "Cancelar pergunta se cancela só a nota ou a nota e a venda, com o financeiro (sem enviar)", faz: async (t) => {
      await acoes(t, "501"); await escolher(t, "Cancelar"); await t.pronta(500); await t.temTexto(/Só a nota.*A nota e a venda, com o financeiro/, "[role=dialog]");
      await t.clicar("[role=dialog] [data-opcao=venda]"); await t.temTexto(/CNF-E7|conta a receber|receita/i, "[role=dialog]"); await t.esc();
    } },
    435: { confere: "O menu Nova emite NF-e de compra e de remessa avulsas", aberta: "espera o PlugNotas e o contador: falta emitir NF-e de compra e de remessa avulsas", faz: async (t) => {
      const l = await t.menu("main button", /^\s*Nova\s*$/); t.certo(l.some((x) => /ompra|ntrada/.test(x)) && l.some((x) => /emessa/.test(x)), `Nova tem ${l.join(", ")}`);
    } },
    721: { confere: "Faixa sem ícones, a mesma da nota de serviço", faz: async (t) => { await semIcone(t); t.certo(await t.ha("[data-faixa-quantidade]"), "a faixa não é a da nota de serviço"); await t.ir(NFSE); await semIcone(t); t.certo(await t.ha("[data-faixa-quantidade]"), "a nota de serviço mudou de faixa"); } },
  },
}, {
  id: "notas-recebidas", nome: "Notas recebidas", rota: RECEBIDAS,
  linhas: {
    436: { confere: "As notas recebidas ficam nas notas de compra, abertas pelo menu Estoque, com NF-e e NFS-e", rota: "/clientes", faz: async (t) => {
      const l = await menuLateral(t, "Estoque"); t.certo(l.includes("Notas de compras"), `Estoque tem ${l.join(", ")}`);
      await seguir(t, /^\/estoque\/notas/, "aside nav a", /Notas de compras/); await t.pg.mouse.move(800, 600); await t.pg.waitForTimeout(700); await t.temTexto(/NF-e.*NFS-e/); await t.clicar("main a, main button", /^NFS-e/); await t.pronta(600); await t.temTexto(/Andaimes Planalto/);
    } },
    437: { confere: "A nota entra pelo arquivo XML ou pela chave, na mesma tela", faz: async (t) => {
      await t.clicar("main button", "Importar NF de compra"); await t.temTexto(/XML/, "[role=dialog]"); t.certo(await t.pg.locator("[role=dialog] input[type=file]").count(), "a janela não recebe arquivo"); await t.esc();
      const l = await t.menu("main button", /^\s*Mais (ações|opções)\s*$/); const x = l.find((i) => /chave/i.test(i)); t.certo(x, `Mais ações tem ${l.join(", ")}`); await escolher(t, x); await t.pronta(400); await t.temTexto(/Chaves? de acesso/, "[role=dialog]"); await t.esc();
    } },
  },
}]);
