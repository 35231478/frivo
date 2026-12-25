// Contas financeiras: a lista, Nova conta financeira, a página da conta e Nova transferência. Dados de sementes/a.ts.
import { abrir, ate, escolher, cadaUmaAbre } from "./receber-pagar.mjs";
export const CONTAS = "/financeiro/contas-financeiras";
const linhaConta = (t, nome) => t.achar("main tbody tr", nome).first();
/** Nova conta, já no passo pedido, sem salvar */
async function novaConta(t, passo = 1) {
  await t.clicar("[data-nova-conta]"); t.certo(await ate(t, () => t.ha("[data-editor-conta-financeira]"), 8000), "Nova conta financeira não abre o cadastro");
  if (passo < 2) return;
  await t.clicar("[data-tipo-conta=CORRENTE]"); await t.clicar('[data-passo="1"] [data-continuar]');
  if (passo < 3) return;
  await t.clicar('[data-passo="2"] [role=combobox]'); await t.clicar("[role=option]");
  for (const [c, v] of [["agencia", "0001"], ["conta", "12345-6"], ["nome", "Conta da conferência"]]) await t.pg.fill(`[data-campo=${c}]`, v);
  await t.pg.locator("input[name=modalidade]").first().check(); await t.clicar('[data-passo="2"] [data-continuar]');
}
/** Nova transferência, pelo Novo do topo */
async function transferencia(t) {
  await abrir(t, CONTAS); await t.menu("[data-acao=novo-painel]"); await escolher(t, "Transferência");
  t.certo(await ate(t, () => t.ha("[data-gaveta-transferencia]"), 10000), `Novo › Transferência abre "${await t.janela()}"`);
}
const escolherConta = (t, campo, nome) => t.pg.locator(`[data-campo-${campo}]`).selectOption({ label: nome });

export default [{
  id: "contas-financeiras-lista", nome: "Contas financeiras (lista)", rota: CONTAS,
  retrato: {
    menus: [["Ações da linha", "main tbody tr button", /^Ações/], ["Colunas (⊕)", "thead button[aria-label*='olunas']"]],
    cliques: [["Nova conta financeira", "[data-nova-conta]"], ["Configurar conciliação", "[data-configurar-conciliacao]"], ["Editar da linha", "main tbody tr button", /^Editar$/], ["Excluir da linha", "main tbody tr button", /^Excluir$/], ["Aba Inativas", "[role=tab], main button", /^Inativas/]],
    celular: { menus: [["Mais opções", "[data-menu-topo-celular] button"]], cliques: [["Nova conta financeira", "[data-nova-conta]"]] },
  },
  linhas: {
    107: { confere: "Ações da conta segue sem Atualizar extrato bancário", decisao: "Decisão do Edione de 11/12 (docs/financeiro/paridade-demais-telas.md, decisão 2): sem extrato automático até haver contrato", faz: async (t) => {
      await t.clicar(linhaConta(t, "Conta principal").getByText("Conta principal", { exact: true })); const itens = await t.menu("[data-acoes-conta=menu]");
      t.certo(itens.some((x) => /Importar extrato/.test(x)), `Ações da conta não importa o extrato: ${itens.join(", ")}`); t.certo(!itens.some((x) => /Atualizar extrato/i.test(x)), "aparece Atualizar extrato bancário");
    } },
    108: { confere: "Ações da conta tem Ver lançamentos arquivados, o mesmo nome da lista que ele abre", decisao: "um nome só, arquivados, no menu e na lista (linha 724, PR #1806); no Conta Azul o menu diz ignorados (a confirmar com o Edione)", faz: async (t) => {
      await t.clicar(linhaConta(t, "Conta principal").getByText("Conta principal", { exact: true })); const itens = await t.menu("[data-acoes-conta=menu]");
      t.certo(itens.includes("Ver lançamentos arquivados"), `Ações da conta: ${itens.join(", ")}`);
    } },
    195: { confere: "O topo tem Nova conta financeira e Configurar conciliação, que vale para todas as contas", faz: async (t) => {
      t.ordem(await t.textos("main button"), ["Nova conta financeira", "Configurar conciliação"], "botões do topo"); await t.clicar("[data-configurar-conciliacao]");
      t.certo(/conciliação/i.test(await t.janela()), `Configurar conciliação abre "${await t.janela()}"`); await t.esc();
      await novaConta(t); t.igual(await t.janela(), "Cadastrar conta financeira", "Nova conta financeira abre");
    } },
    196: { confere: "Os botões do topo ficam à direita, na linha do título", decisao: "Decisão do Edione de 23/12: os botões do topo ficam à direita", faz: async (t) => {
      const [h, b] = [await t.caixa("main h1"), await t.caixa("[data-configurar-conciliacao]")]; t.certo(b.x + b.width > t.largura - 60 && Math.abs(b.y - h.y) < 30, `Configurar conciliação está em (${Math.round(b.x)}, ${Math.round(b.y)})`);
    } },
    197: { confere: "Nada entre os botões e a busca: sem cartões de saldo", faz: async (t) => {
      const [b, i] = [await t.caixa("[data-nova-conta]"), await t.caixa("[data-busca-contas] input")]; t.certo(i.y - b.y < 130, `há ${Math.round(i.y - b.y)}px entre os botões e a busca`);
      const meio = await t.pg.evaluate(([a, c]) => [...document.querySelectorAll("main *")].filter((e) => !e.children.length && e.innerText?.trim()).filter((e) => { const r = e.getBoundingClientRect(); return r.top > a && r.bottom < c && /R\$/.test(e.innerText); }).map((e) => e.innerText), [b.y + b.height, i.y]); t.certo(!meio.length, `entre os botões e a busca há ${meio.join(", ")}`);
    } },
    198: { confere: "A coluna Saldo atual segue à vista", decisao: "Decisão do Edione de 09/12 (docs/fluxo-extrato/perguntas.md, pergunta 7): manter a coluna Saldo atual", faz: async (t) => {
      const c = await t.colunas(); t.certo(c.includes("Saldo atual"), `a lista perdeu a coluna Saldo atual: ${c.join(", ")}`); t.certo(/R\$/.test(await linhaConta(t, "Conta reserva").innerText()), "a linha não mostra o saldo");
    } },
    199: { confere: "Não há coluna Situação", faz: async (t) => { const c = await t.colunas(); t.ordem(c, ["Banco", "Nome da conta", "Tipo de conta", "Conciliações", "Extrato bancário"], "colunas"); t.certo(!c.includes("Situação"), "a coluna Situação voltou"); } },
    200: { confere: "Banco, Nome da conta e Conciliações ordenam pela seta", faz: async (t) => {
      const nomes = async () => (await t.pg.locator("main tbody tr").evaluateAll((l) => l.filter((r) => r.offsetParent).map((r) => r.innerText.replace(/\s+/g, " "))));
      for (const c of ["Banco", "Nome da conta", "Conciliações"]) {
        const th = t.achar("main thead th", c).first(); t.certo(await th.locator("button svg, a svg").count(), `${c} não tem a seta de ordenar`);
        const ord = async () => (await th.getAttribute("aria-sort")) ?? ""; const a = await ord(), l = await nomes(); await t.clicar(th.locator("button, a").first()); const b = await ord(); await t.clicar(th.locator("button, a").first());
        t.certo(b !== a || (await ord()) !== b || (await nomes()).join() !== l.join(), `o clique em ${c} não reordena`);
      }
      const th = t.achar("main thead th", "Nome da conta").first(); const nome = async () => (await t.pg.locator("main tbody tr").evaluateAll((l) => l.filter((r) => r.offsetParent).map((r) => ["Caixinha da oficina", "Cartão da frota", "Conta principal", "Conta reserva"].find((n) => r.innerText.includes(n))).filter(Boolean)));
      await t.clicar(th.locator("button, a").first()); const um = await nome(); await t.clicar(th.locator("button, a").first()); const dois = await nome(); t.igual([...dois].reverse(), um, "a segunda ordem contra a primeira, invertida");
    } },
    201: { confere: "Cada linha tem os botões Editar e Excluir com o nome escrito", faz: async (t) => {
      const n = await t.quantos("main tbody tr"), e = (await t.textos("main tbody tr button")).filter((x) => x === "Editar").length, x = (await t.textos("main tbody tr button")).filter((s) => s === "Excluir").length;
      t.certo(n > 0 && e === n && x === n, `${n} contas, ${e} botões Editar e ${x} botões Excluir com nome`); await t.clicar(linhaConta(t, "Conta reserva").locator("button", { hasText: /^Editar$/ })); t.certo(!!(await t.janela()), "Editar não abre nada");
    } },
    202: { confere: "Segue só Importar, sem Automatizar nem selo de automação", decisao: "Decisão do Edione de 11/12 (docs/financeiro/paridade-demais-telas.md, decisão 2): sem extrato automático até haver contrato", faz: async (t) => {
      await t.temTexto(/Importar/, "main table"); await t.semTexto(/Automatizar|Automação ativa/i);
    } },
    203: { confere: "A busca diz Pesquise pelo nome da conta, com o botão de lupa à direita, e filtra", faz: async (t) => {
      await t.temTexto(/Pesquise pelo nome da conta/, "[data-busca-contas] > *"); const i = await t.caixa("[data-busca-contas] input"), b = t.achar("[data-busca-contas] button").filter({ has: t.pg.locator("svg") }).last(), c = await b.boundingBox();
      t.certo(c && c.x + c.width / 2 > i.x + i.width / 2 && c.x + c.width >= i.x + i.width - 4, `o botão de lupa não está à direita do campo (campo de ${Math.round(i.x)} a ${Math.round(i.x + i.width)}, botão em ${Math.round(c?.x)})`); await t.pg.fill("[data-busca-contas] input", "reserva"); await b.click();
      t.certo(await ate(t, async () => (await t.quantos("main tbody tr")) === 1), `pesquisar "reserva" deixa ${await t.quantos("main tbody tr")} contas`);
    } },
  },
}, {
  id: "excluir-conta", nome: "Excluir conta financeira", rota: CONTAS,
  linhas: { 204: { confere: "Com saldo ou lançamentos em aberto, a janela pede a conta de destino; os baixados ficam no histórico como (Encerrada)", faz: async (t) => {
    await t.clicar(linhaConta(t, "Caixinha da oficina").locator("button", { hasText: /^Excluir$/ })); t.certo(await ate(t, async () => (await t.janela()) === "Excluir conta financeira", 8000), `Excluir abre "${await t.janela()}"`);
    await t.temTexto(/tem saldo de/, "[role=dialog]"); await t.temTexto(/Passar para a conta/, "[role=dialog]"); await t.temTexto(/baixados continuam no histórico, com “\(Encerrada\)”/, "[role=dialog]");
    await t.clicar("[data-confirmar-encerrar]"); t.certo(await t.ha("[data-erro-encerrar]"), "a janela exclui sem escolher a conta de destino");
    await t.clicar("[role=dialog] [role=combobox]"); const o = await t.textos("[role=option]"); t.certo(o.some((x) => /Conta principal/.test(x)) && !o.some((x) => /Caixinha da oficina/.test(x)), `os destinos são ${o.join(", ")}`);
    await t.clicar("[role=option]", "Conta reserva"); await t.clicar("[role=dialog] [data-cancelar-janela]"); t.certo(await linhaConta(t, "Caixinha da oficina").count(), "Cancelar excluiu a conta");
  } } },
}, {
  id: "pagina-da-conta-editar", nome: "Página da conta (Editar)", rota: CONTAS,
  linhas: { 205: { confere: "Ações e Voltar ficam juntos, no alto à direita, e Voltar volta à lista", faz: async (t) => {
    await t.clicar(linhaConta(t, "Conta reserva").getByText("Conta reserva", { exact: true })); await t.menu("[data-acoes-conta=menu]"); await escolher(t, "Editar conta e integração");
    t.certo(await ate(t, () => t.ha("[data-pagina-conta]"), 12000), `Editar conta e integração leva a ${t.rota()}`);
    const [a, v] = [await t.caixa("[data-acoes-conta=pagina]", /Ações/), await t.caixa("[data-voltar-lista]", /^\s*Voltar\s*$/)]; t.certo(a.y < 80 && Math.abs(a.y - v.y) < 12 && v.x - a.x - a.width < 24 && v.x + v.width > t.largura - 110, `Ações em (${Math.round(a.x)}, ${Math.round(a.y)}) e Voltar em (${Math.round(v.x)}, ${Math.round(v.y)})`);
    t.ordem(await t.menu("[data-acoes-conta=pagina]"), ["Editar saldo da conta", "Excluir conta"], "Ações"); await t.esc();
    await t.clicar("[data-voltar-lista]"); t.certo(await ate(t, async () => !(await t.ha("[data-pagina-conta]")) && t.rota().startsWith(CONTAS), 10000), `Voltar leva a ${t.rota()}`);
  } } },
}, {
  id: "nova-conta-financeira", nome: "Nova conta financeira", rota: CONTAS,
  linhas: {
    206: { confere: "Tela cheia, três passos na largura toda, Cancelar à esquerda e Salvar à direita", faz: async (t) => {
      await novaConta(t); t.igual(await t.quantos("[data-passo]"), 3, "passos"); const p = await t.caixa("[data-passo]"); t.certo(p.width > t.largura - 120, `os passos têm ${Math.round(p.width)} de ${t.largura}`);
      const d = await t.caixa("[role=dialog]"); t.certo(d.width >= t.largura - 2 && d.height >= t.pg.viewportSize().height - 2, `o cadastro ocupa ${Math.round(d.width)} x ${Math.round(d.height)}`);
      const [c, s] = [await t.caixa("[role=dialog] [data-cancelar-janela]", /^\s*Cancelar\s*$/), await t.caixa("[data-salvar-conta]", /^\s*Salvar\s*$/)]; t.certo(c.x < 80 && s.x + s.width > t.largura - 80, `Cancelar em ${Math.round(c.x)} e Salvar até ${Math.round(s.x + s.width)}`);
    } },
    207: { confere: "Cada tipo de conta tem a frase do que ele serve", faz: async (t) => {
      await novaConta(t); const x = await t.pg.locator("[data-tipo-conta]:has(input)").evaluateAll((l) => l.map((e) => [e.innerText.split("\n")[0].trim(), e.querySelector("[data-frase-tipo]")?.innerText.trim() ?? ""]));
      t.certo(x.length >= 6, `há ${x.length} tipos`); const sem = x.filter((i) => i[1].length < 12).map((i) => i[0]); t.certo(!sem.length, `sem a frase: ${sem.join(", ")}`);
      const s = x.map((i) => i[1]).join(" | "); for (const re of [/dinheiro|físico|espécie/i, /fatura/i, /maquininha|recebíve/i]) t.certo(re.test(s), `nenhuma frase fala de ${re.source}: ${s}`);
    } },
    208: { confere: "Na conta corrente, o terceiro passo deixa importar o extrato, que lê o OFX e sugere data e saldo, ou cadastrar sem extrato", faz: async (t) => {
      await novaConta(t, 3); await t.temTexto(/Defina a forma de cadastro/, '[data-passo="3"]'); t.ordem(await t.textos("[data-forma]"), [/^Importar extrato/, /^Cadastrar sem extrato/], "formas de cadastro");
      await t.clicar("[data-forma=SEM_EXTRATO]"); t.certo(await t.ha("[data-passo-saldo]"), "Cadastrar sem extrato não pede data e saldo"); await t.clicar("[data-forma=IMPORTAR]");
      const hoje = new Date(Date.now() - 864e5).toISOString().slice(0, 10).replace(/-/g, "");
      const ofx = `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:USASCII\nCHARSET:1252\nCOMPRESSION:NONE\nOLDFILEUID:NONE\nNEWFILEUID:NONE\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>001<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>${hoje}<DTEND>${hoje}<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${hoje}<TRNAMT>150.00<FITID>conf-1<MEMO>Deposito</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>650.00<DTASOF>${hoje}</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
      await t.pg.locator("[data-arquivo-ofx]").setInputFiles({ name: "extrato.ofx", mimeType: "application/x-ofx", buffer: Buffer.from(ofx) });
      t.certo(await ate(t, () => t.ha("[data-extrato-lido]"), 10000), `o OFX não é lido: ${(await t.texto('[data-passo="3"]')).slice(-200)}`); await t.temTexto(/1 lançamento/, "[data-extrato-lido]");
      t.certo(await ate(t, async () => /500,00/.test(await t.pg.locator('[aria-label="Saldo final da conta no dia anterior"]').first().inputValue())), "o extrato não sugere o saldo de 500,00 (650,00 menos o depósito de 150,00)");
      t.certo(await t.achar("[data-salvar-conta]").isEnabled(), "com o extrato lido, Salvar segue apagado");
    } },
  },
}, {
  id: "nova-transferencia", nome: "Nova transferência", rota: null,
  linhas: {
    81: { confere: "O título é Nova transferência entre contas", faz: async (t) => { await transferencia(t); t.igual(await t.janela(), "Nova transferência entre contas", "título"); } },
    82: { confere: "Uma seta no alto volta, sem ×", faz: async (t) => {
      await transferencia(t); const [s, h] = [await t.caixa("[data-gaveta-voltar]"), await t.caixa(":is(h1, h2, h3)", "Nova transferência")]; t.certo(s.x < h.x && Math.abs(s.y + s.height / 2 - h.y - h.height / 2) < 14, "a seta não fica antes do título, no alto");
      t.certo(!(await t.ha("[role=dialog] button[aria-label=Fechar]")), "o alto tem também um ×"); await t.clicar("[data-gaveta-voltar]"); t.certo(await ate(t, async () => !(await t.ha("[data-gaveta-transferencia]"))), "a seta não volta");
    } },
    83: { confere: "A descrição vem preenchida com a origem e o destino", faz: async (t) => {
      await transferencia(t); await escolherConta(t, "origem", "Conta reserva"); await escolherConta(t, "destino", "Caixinha da oficina"); await t.pg.waitForTimeout(200);
      const d = await t.pg.locator("[data-campo-descricao]").inputValue(); t.certo(/Origem: Conta reserva.*Destino: Caixinha da oficina/.test(d), `a descrição ficou "${d}"`);
      await escolherConta(t, "destino", "Conta principal"); await t.pg.waitForTimeout(200); t.certo(/Destino: Conta principal/.test(await t.pg.locator("[data-campo-descricao]").inputValue()), "trocar o destino não muda a descrição");
    } },
    84: { confere: "Tem anexo do comprovante, e a transferência salva com ele", faz: async (t) => {
      await transferencia(t); await escolherConta(t, "origem", "Conta reserva"); await escolherConta(t, "destino", "Caixinha da oficina"); await t.pg.fill("[data-campo-valor]", "0,01");
      t.certo(await t.pg.locator("[data-anexos-transferencia] input[type=file]").count(), "não há campo de anexo"); await t.pg.locator("[data-anexos-transferencia] input[type=file]").first().setInputFiles({ name: "comprovante.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
      await t.temTexto(/comprovante\.pdf/, "[data-anexos-transferencia]"); await t.clicar("[data-salvar-transferencia]");
      if (await ate(t, async () => (await t.ha("[data-toast]")) || (await t.ha("[data-confirmar-sim]")), 12000) && await t.ha("[data-confirmar-sim]")) await t.clicar("[data-confirmar-sim]", "Registrar outro"); // a mesma transferência da rodada anterior
      if (!(await ate(t, () => t.ha("[data-toast]"), 12000))) t.certo(false, `Salvar não termina: ${(await t.texto("[data-gaveta-transferencia]")).slice(0, 200)}`); await t.temTexto(/Transferência criada\.$/, "[data-toast-texto]");
    } },
    85: { confere: "Cancelar fica à esquerda e Salvar à direita", faz: async (t) => {
      await transferencia(t); const [g, c, s] = [await t.caixa("[data-gaveta-transferencia]"), await t.caixa("[role=dialog] button", /^Cancelar$/), await t.caixa("[data-salvar-transferencia]")];
      t.certo(Math.abs(c.x - g.x) < 24 && Math.abs(s.x + s.width - g.x - g.width) < 24, `a gaveta vai de ${Math.round(g.x)} a ${Math.round(g.x + g.width)}; Cancelar em ${Math.round(c.x)}, Salvar até ${Math.round(s.x + s.width)}`);
    } },
  },
}].map(cadaUmaAbre);
