// Importações: a planilha de receitas e despesas (em etapas) e a fila de documentos. Documentos e regras da semente c.ts.
const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const MES = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() - 1, 1)).toISOString().slice(0, 7);
const br = (d) => `${String(d).padStart(2, "0")}/${MES.slice(5)}/${MES.slice(0, 4)}`;
let vez = Date.now() % 1e8;
const unico = (s) => `${s} ${(vez++).toString(36).toUpperCase()}`;
const reais = (n) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const valorUnico = () => 2000 + (vez++ % 7000) + 0.41;
const toast = async (t, re) => { await t.pg.locator("body").getByText(re).first().waitFor({ timeout: 8000 }).catch(() => t.certo(false, `não apareceu o aviso ${re}`)); };

/* ───── Planilha ───── */
const PLANILHA = "/financeiro/contas-receber/importar";
/** Um CPF ou CNPJ fictício que passa na conta do dígito e não se repete */
function documento(tamanho) {
  const d = String(vez++).padStart(tamanho - 2, "4").slice(-(tamanho - 2)).split("").map(Number);
  for (let k = 0; k < 2; k++) {
    const s = d.reduce((a, n, i) => { const p = d.length + 1 - i; return a + n * (tamanho === 11 ? p : p > 9 ? p - 8 : p); }, 0) % 11;
    d.push(s < 2 ? 0 : 11 - s);
  }
  return d.join("");
}
const planilha = (linhas) => ({
  name: `robo-${vez++}.csv`, mimeType: "text/csv",
  buffer: Buffer.from("vencimento;valor;categoria;descricao;cliente_ou_fornecedor;cnpj_cpf;centro_de_custo\n" + linhas.map((l) => [br(12), l.valor < 0 ? `-${reais(-l.valor)}` : reais(l.valor), l.categoria, l.descricao, l.pessoa ?? "", l.doc ?? "", l.centro ?? ""].join(";")).join("\n")),
});
async function enviarPlanilha(t, linhas) {
  await t.ir(PLANILHA); const arq = planilha(linhas);
  await t.pg.locator("[data-importar-lancamentos] input[data-campo=arquivo]").setInputFiles(arq);
  await t.achar("[data-lida]").waitFor(); return arq.name;
}
const continuar = (t) => t.clicar("[data-acao=continuar]");
const etapa = (t) => t.achar("[data-importar-lancamentos]").first().getAttribute("data-importar-lancamentos");
const confirmar = async (t) => {
  const conta = t.achar("[data-campo=conta]").first(); // sem conta padrão na empresa, a tela pede a escolha
  if ((await conta.count()) && !(await conta.inputValue())) { await conta.selectOption({ label: "Caixa Horizonte" }); await t.pronta(500); }
  await t.clicar("[data-acao^=confirmar-impor]"); await t.achar("[data-resultado]").waitFor({ timeout: 15_000 }); };
/** Uma entrada e uma saída nas categorias da semente */
const duas = () => { const nome = unico("Planilha do robô"); return [{ valor: valorUnico(), categoria: "Serviços da conferência", descricao: `${nome} entrada`, pessoa: `Cliente ${nome}`, doc: documento(14) }, { valor: -valorUnico(), categoria: "Material da conferência", descricao: `${nome} saída` }]; };
const ateConferencia = async (t) => { for (let i = 0; i < 3 && (await etapa(t)) !== "conferencia"; i++) await continuar(t); };

/* ───── Documentos ───── */
const FILA = "/financeiro/importacoes";
const abrirDoc = async (t, nome) => { await t.clicar("[data-item-fila] a", nome); await t.achar("[data-confirmar-lancamento]").waitFor(); };
/** Uma NF-e de mentira, sem valor fiscal: a tela a lê sem IA */
function nota(emitente, valor, cnpj = documento(14)) {
  const n = String(vez++).slice(-8), v = valor.toFixed(2), raiz = `3526${MES.slice(5)}${cnpj}55001${n.padStart(9, "0")}1${n}`;
  const resto = [...raiz].reverse().reduce((a, d, i) => a + d * (2 + (i % 8)), 0) % 11, chave = raiz + (resto < 2 ? 0 : 11 - resto);
  return { name: `robo-${n}.xml`, mimeType: "text/xml", buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${Number(n)}</nNF><dhEmi>${MES}-10T10:00:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>2</tpAmb></ide><emit><CNPJ>${cnpj}</CNPJ><xNome>${emitente}</xNome><enderEmit><xLgr>RUA EXEMPLO</xLgr><nro>1</nro><xBairro>CENTRO</xBairro><cMun>3550308</cMun><xMun>SAO PAULO</xMun><UF>SP</UF></enderEmit></emit><dest><CNPJ>90341722000101</CNPJ><xNome>EMPRESA EXEMPLO</xNome></dest><det nItem="1"><prod><cProd>1</cProd><cEAN>SEM GTIN</cEAN><xProd>ITEM EXEMPLO</xProd><NCM>84213990</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>${v}</vUnCom><vProd>${v}</vProd><indTot>1</indTot></prod></det><total><ICMSTot><vProd>${v}</vProd><vNF>${v}</vNF></ICMSTot></total><cobr><dup><nDup>001</nDup><dVenc>${MES}-20</dVenc><vDup>${v}</vDup></dup></cobr></infNFe></NFe></nfeProc>`) };
}
const enviarNota = async (t, n) => { await t.ir(FILA); await t.pg.locator("input[data-campo-arquivos]").setInputFiles(n); await t.pg.waitForTimeout(500); await t.pronta(800); };
const cartao = (t) => t.achar("[data-lancamento-fila]").first();
async function criarDespesa(t, { pago } = {}) {
  await t.clicar("[data-criar-despesa]"); const f = t.achar("[data-formulario-documento]").first(); await f.waitFor(); await t.pronta(500);
  await t.clicar(f.locator("button[name=categoriaId]"));
  await t.pg.keyboard.type("Material da conf"); await t.pg.waitForTimeout(250); await t.clicar("[role=option]", "Material da conferência");
  if (pago) {
    await t.clicar(f.locator("label"), /^Pago$/);
    t.certo(await f.locator("input[data-pago]").isChecked(), "a caixa Pago não marca");
    await t.clicar(f.locator("button[name=contaBancariaId], button[name=contaId], button[name=conta]")); await t.pg.keyboard.type("Caixa Hor"); await t.pg.waitForTimeout(250); await t.clicar("[role=option]", /Caixa Horizonte/);
  }
}
/** A situação da despesa em Contas a pagar, pela descrição */
async function situacaoEmContasAPagar(t, texto) {
  await t.ir(`/financeiro/contas-pagar?periodo=todos&fornecedor=${encodeURIComponent(texto)}`);
  const l = t.achar("main tbody tr", texto).first(); return (await l.count()) ? t.texto(l) : "";
}

export default [{
  id: "importar-planilha", nome: "Importar receitas e despesas", rota: PLANILHA,
  retrato: { menus: [["Baixar modelo", "[data-baixar-modelo]"]], cliques: [["Fechar", "[data-acao=fechar-importacao]"]], celular: { cliques: [["Fechar", "[data-acao=fechar-importacao]"]] } },
  linhas: {
    245: { confere: "Uma planilha só lança a receita (valor positivo) e a despesa (sinal de menos)", faz: async (t) => {
      const linhas = duas(); await enviarPlanilha(t, linhas);
      t.igual(await t.texto("[data-contagem-lida]"), "1 receita e 1 despesa", "leitura"); await ateConferencia(t);
      t.igual(await t.texto("[data-total=receitas]"), `Receitas (1) R$ ${reais(linhas[0].valor)}`, "receitas"); t.igual(await t.texto("[data-total=despesas]"), `Despesas (1) R$ ${reais(-linhas[1].valor)}`, "despesas");
      await confirmar(t); await t.temTexto("1 receita e 1 despesa lançadas", "[data-resumo-final]");
      // As telas que levam à planilha abrem a mesma importação
      await t.ir("/financeiro/contas-pagar/importar"); t.igual(await t.janela(), "Importar receitas e despesas", "janela em Contas a pagar");
    } },
    246: { confere: "O que não existe aparece em listas com caixa, por tipo, e nasce na hora", faz: async (t) => {
      const n = unico("Nova da planilha");
      await enviarPlanilha(t, [{ valor: valorUnico(), categoria: `${n} receita`, descricao: `${n} 1`, pessoa: `${n} cliente`, doc: documento(14), centro: `${n} centro` }, { valor: -valorUnico(), categoria: `${n} despesa`, descricao: `${n} 2`, pessoa: `${n} fornecedor`, doc: documento(14) }]);
      await continuar(t); t.igual(await etapa(t), "cadastros", "etapa");
      t.igual(await t.textos("[data-novos] h2"), ["Categorias de receita novas", "Categorias de despesa novas", "Centros de custo novos"], "listas");
      await t.temTexto("1 de 1 para criar", "[data-novos=centros]");
      // Desmarcado, a linha fica com erro; marcado de novo, entra
      const caixa = t.achar("[data-novos=centros] [data-novo] input[type=checkbox]"); await caixa.uncheck(); await t.temTexto("0 de 1 para criar", "[data-novos=centros]"); await caixa.check();
      await continuar(t); t.igual(await t.textos("[data-novos] h2"), ["Clientes novos", "Fornecedores novos"], "listas de pessoas");
      await continuar(t); await t.temTexto("0 linhas", "[data-total=erro]"); await confirmar(t);
      await t.temTexto("2 categorias, 1 centro de custo, 1 cliente e 1 fornecedor", "[data-nascidos]").catch(() => t.temTexto("2 categorias, 1 centro de custo, 1 cliente, 1 fornecedor", "[data-nascidos]"));
      await t.ir("/financeiro/centros-custo"); await t.temTexto(`${n} centro`);
    } },
    247: { confere: "A conta financeira se escolhe na última etapa e vale para a planilha inteira", faz: async (t) => {
      const linhas = duas(); await enviarPlanilha(t, linhas); t.igual(await t.quantos("[data-campo=conta]"), 0, "conta pedida antes da última etapa"); await ateConferencia(t);
      await t.temTexto("Conta financeira", "[data-importar-lancamentos]"); await t.achar("[data-campo=conta]").first().selectOption({ label: "Caixa Horizonte" }); await t.pronta(500);
      await confirmar(t);
      for (const [rota, l] of [["contas-receber", linhas[0]], ["contas-pagar", linhas[1]]]) {
        await t.ir(`/financeiro/${rota}?periodo=todos&${rota === "contas-pagar" ? "fornecedor" : "q"}=${encodeURIComponent(l.descricao)}`); await t.achar("main tbody tr", l.descricao).first().getByText(l.descricao).first().click(); await t.pg.waitForTimeout(500); await t.pronta(800);
        t.certo(/Caixa Horizonte/.test(await t.texto("body")), `${l.descricao} não ficou na conta escolhida`);
      }
    } },
    248: { confere: "Lista dos arquivos importados com Arquivo, Usuário, Data e Situação", faz: async (t) => {
      const nome = await enviarPlanilha(t, duas()); await ateConferencia(t); await confirmar(t); await t.clicar("[data-acao=fechar-importacao]"); await t.ir(PLANILHA); await t.esc(); await t.pronta(400);
      t.ordem(await t.textos("[data-lotes] > div > span"), ["Arquivo", "Usuário", "Data", "Situação"], "colunas");
      const l = await t.texto(t.achar("[data-lote]", nome).first()); t.certo(/Marina Duarte/.test(l) && /\d{2}\/\d{2}\/\d{4}/.test(l) && /Importada/.test(l), `linha do arquivo: ${l}`);
    } },
    249: { confere: "Tela cheia com ×, etapas, Fechar à esquerda e Continuar à direita", faz: async (t) => {
      t.igual(await t.janela(), "Importar receitas e despesas", "título"); const c = await t.achar("[role=dialog]").last().boundingBox();
      t.certo(c.width >= 1400 && c.height >= 850, `a janela tem ${Math.round(c.width)} x ${Math.round(c.height)}`);
      t.certo(await t.ha("[role=dialog] button[aria-label=Fechar]"), "falta o ×"); t.igual((await t.textos("[data-passo]")).map((x) => x.replace(/^(\d) ?/, "$1 ")), ["1 Arquivo", "2 Conferência"], "etapas");
      const [f, k] = [await t.caixa("[data-acao=fechar-importacao]"), await t.caixa("[data-acao=continuar]")];
      t.certo(f.x < 100 && k.x + k.width > 1340 && Math.abs(f.y - k.y) < 4, "Fechar à esquerda e Continuar à direita, na mesma linha");
      await t.clicar("[data-acao=fechar-importacao]"); t.igual(await t.janela(), "", "janela depois de Fechar"); await t.temTexto("Importar receitas e despesas");
    } },
  },
}, {
  id: "importacoes", nome: "Importações", rota: FILA,
  retrato: {
    antes: (t) => abrirDoc(t, "Papelaria Girassol Exemplo"),
    menus: [["Ações do lançamento", "[data-acoes-lancamento]"]],
    cliques: [["Criar despesa", "[data-criar-despesa]"], ["Pesquisar lançamento", "[data-buscar]"], ["Automações", "[role=tab]", "Automações"], ["Integrações", "[role=tab]", "Integrações"]],
    celular: { cliques: [["Criar despesa", "[data-criar-despesa]"], ["Pesquisar", "[data-buscar]"]] },
  },
  linhas: {
    250: { confere: "Importações no menu lateral, com a fila que continua ao recarregar", rota: "/financeiro", faz: async (t) => {
      const item = t.achar("aside a[href^='/financeiro/importacoes']").first(); t.certo(await item.waitFor({ timeout: 15_000 }).then(() => 1, () => 0), "não há Importações no menu lateral");
      t.certo(/^Importações/.test(((await item.textContent()) ?? "").trim() || (await item.getAttribute("aria-label")) || (await item.getAttribute("title")) || ""), "o item do menu não se chama Importações"); await item.click(); await t.pg.waitForURL(/\/financeiro\/importacoes/); await t.pronta();
      for (let i = 0; i < 2; i++) { for (const d of ["fatura-cartao.pdf", "recibo-cliente.pdf"]) await t.temTexto(d, "[data-lista-fila]"); await t.ir(FILA); }
    } },
    251: { confere: "O documento chega por e-mail ou WhatsApp direto na lista", fora: "depende do endereço que recebe os e-mails e do número ligado ao WhatsApp" },
    252: { confere: "Segundo item do menu Financeiro, logo abaixo do Painel", rota: "/financeiro", faz: async (t) => {
      const itens = await t.pg.evaluate(() => [...document.querySelectorAll("aside a[href^='/financeiro']")].filter((e) => e.getBoundingClientRect().width).map((e) => e.getAttribute("href").split("?")[0]));
      t.igual(itens.slice(0, 2), ["/financeiro", "/financeiro/importacoes"], "primeiros itens do menu Financeiro");
    } },
    253: { confere: "Abas Pendentes (com a contagem), Automações e Integrações", faz: async (t) => {
      const abas = await t.textos("[role=tab]"); t.ordem(abas.map((x) => x.replace(/ ?\(\d+\)/, "")), ["Pendentes", "Automações", "Integrações"], "abas");
      const n = Number(abas[0].match(/\((\d+)\)/)?.[1]); t.certo(n > 0 && n === await t.quantos("[data-item-fila]"), `a aba diz ${abas[0]} e a lista tem ${await t.quantos("[data-item-fila]")}`);
      await t.clicar("[role=tab]", "Automações"); t.certo(await t.ha("[data-lista-automacoes]"), "Automações não abre as regras");
      await t.clicar("[role=tab]", "Integrações"); t.igual((await t.textos("[data-integracao] h2")).map((x) => x.split(" ")[0]), ["E-mail", "WhatsApp"], "Integrações");
    } },
    254: { confere: "Regra com nome, até 10 condições e ordem, que cria a despesa sozinha", faz: async (t) => {
      const nome = unico("Conta do robo"), emitente = nome.toUpperCase();
      await t.clicar("[role=tab]", "Automações"); await t.pronta(400); await t.clicar("[data-nova-automacao]");
      const mais = t.achar("[data-adicionar-condicao]").first(); for (let i = 1; i < 10; i++) await mais.click();
      t.igual(await t.quantos("[data-condicao]"), 10, "condições"); t.certo(await mais.isDisabled(), "deixa passar da 10ª condição");
      for (let i = 1; i < 10; i++) await t.achar("[data-tirar-condicao]").last().click();
      await t.achar("[data-campo-automacao=nome]").fill(nome); await t.achar("[data-condicao-valor]").fill(emitente);
      await t.clicar("[data-form-automacao] button[name=categoriaId]"); await t.pg.keyboard.type("Material da conf"); await t.clicar("[role=option]", "Material da conferência");
      await t.clicar("[data-conciliar-sozinha]"); await t.clicar("[data-salvar-automacao]"); await t.pronta(500);
      const regra = t.achar("table [data-automacao]", nome).first();
      try {
        await t.temTexto("Cria a conta sozinha", regra); t.certo(await t.ha("button", "Ordenar automações") || (await t.quantos("table [data-automacao]")) === 1, "não há Ordenar automações");
        await enviarNota(t, nota(emitente, valorUnico())); await t.ir(`${FILA}?aba=lancados`); await abrirDoc(t, emitente);
        await t.temTexto(`Criado pela regra ${nome}`, "[data-gravado-por]");
      } finally {
        await t.ir(FILA); await t.clicar("[role=tab]", "Automações"); await t.pronta(400);
        await regra.locator("button").last().click(); await t.clicar("[role=menuitem]", "Excluir automação"); await t.clicar("[role=dialog] button, [role=alertdialog] button", /^\s*Excluir\s*$/);
      }
    } },
    255: { confere: "Pesquisar lançamento ao lado de Criar despesa; Encontramos, com Anexar e Anexar e informar pagamento", faz: async (t) => {
      const nome = unico("Fornecedor do robo").toUpperCase(), valor = valorUnico(), cnpj = documento(14);
      await enviarNota(t, nota(nome, valor, cnpj)); await t.ir(FILA); await abrirDoc(t, nome);
      const [a, b] = [await t.caixa("[data-criar-despesa]"), await t.caixa("[data-buscar]")]; t.certo(b.x > a.x && Math.abs(a.y - b.y) < 4, "Pesquisar lançamento não está ao lado de Criar despesa"); t.igual(await t.texto("[data-buscar]"), "Pesquisar lançamento", "botão");
      await t.clicar("[data-buscar]"); t.certo(/Pesquisar lançamento/.test(await t.janela()), `Pesquisar lançamento abriu ${await t.janela()}`); await t.esc();
      await criarDespesa(t); await t.clicar("[data-salvar]"); await t.pronta(1000);
      await enviarNota(t, nota(nome, valor, cnpj)); await t.ir(FILA); await abrirDoc(t, nome);
      await t.temTexto("Encontramos um lançamento parecido", "[data-encontramos]"); t.igual(await t.textos("[data-encontramos] button"), ["Anexar", "Anexar e informar pagamento"], "botões");
      await t.clicar("[data-anexar-editar]"); await t.pg.waitForTimeout(800); await t.pronta(800);
      t.certo(/informar pagamento/i.test(await t.janela()), `Anexar e informar pagamento levou a ${t.rota()} ${await t.janela()}`);
      await t.ir(`${FILA}?aba=lancados`); t.igual((await t.textos("[data-item-fila]")).filter((x) => x.includes(nome)).length, 2, "documentos lançados");
    } },
    256: { confere: "Receitas e despesas na mesma lista, e Transformar em troca uma pela outra", faz: async (t) => {
      await t.temTexto(/Receita/, "[data-lista-fila]"); await t.temTexto(/Despesa/, "[data-lista-fila]"); await abrirDoc(t, "Energia Clara Exemplo");
      for (const [item, botao] of [["Transformar em receita", "Criar receita"], ["Transformar em despesa", "Criar despesa"]]) {
        await t.clicar("[data-acoes-lancamento]"); await t.clicar("[role=menuitem]", item); await t.pronta(600);
        t.igual(await t.texto("[data-criar-despesa]"), botao, "botão depois de transformar");
      }
      await cartao(t).locator("input[type=checkbox]").check(); t.igual((await t.menu("[data-barra-lancamentos] button", /^Transformar em/)).map((x) => x.toLowerCase()), ["despesa", "receita"], "Transformar em ▾"); await t.esc();
    } },
    257: { confere: "Um arquivo com vários lançamentos mostra um cartão para cada um, com o seu Criar", faz: async (t) => {
      await t.temTexto("2 lançamentos", t.achar("[data-item-fila]", "fatura-cartao.pdf").first()); await abrirDoc(t, "fatura-cartao.pdf");
      await t.temTexto("Confirme os 2 lançamentos deste arquivo", "[data-confirmar-lancamento]"); t.igual(await t.quantos("[data-lancamento-fila]"), 2, "cartões"); t.igual(await t.textos("[data-lancamento-fila] [data-criar-despesa]"), ["Criar despesa", "Criar despesa"], "botões");
      t.igual(await t.textos("[data-valor-lancamento]"), ["R$ 61,00", "R$ 23,50"], "valores");
    } },
    258: { confere: "Filtrar por tipo de documento, acima da lista", faz: async (t) => {
      const f = t.achar("[data-filtro-tipo]").first(); t.certo((await f.boundingBox()).y < (await t.caixa("[data-item-fila]")).y, "o filtro não fica acima da lista");
      await f.selectOption({ label: "Boleto" }); await t.pg.waitForTimeout(400); await t.pronta(600);
      const s = await t.texto("[data-lista-fila]"); t.certo(s.includes("Papelaria Girassol Exemplo") && !s.includes("Energia Clara Exemplo") && !s.includes("fatura-cartao.pdf"), "Boleto não filtra a lista");
    } },
    259: { confere: "Formulário inteiro ao lado do documento", faz: async (t) => {
      await abrirDoc(t, "Energia Clara Exemplo"); await t.clicar("[data-criar-despesa]"); await t.achar("[data-formulario-documento]").first().waitFor(); await t.pronta(600);
      const [doc, f] = [await t.caixa("[data-documento-aberto]"), await t.caixa("[data-formulario-documento]")]; t.certo(f.x >= doc.x + doc.width && f.y < doc.y + 60, "o formulário não fica ao lado do documento");
      const s = await t.texto("[data-formulario-documento]");
      for (const c of ["Data de competência", "Habilitar rateio", "Centro de custo", "Código de referência", "Parcelamento", "Forma de pagamento", "Conta de pagamento", "Pago"]) t.certo(s.includes(c), `falta ${c} no formulário`);
      await t.clicar("[data-formulario-documento] button", /^\s*Voltar\s*$/); t.certo(await t.ha("[data-criar-despesa]"), "Voltar não devolve o documento");
    } },
    723: { confere: "Criar despesa com Pago marcado cria a conta já paga", faz: async (t) => {
      const nome = unico("Pago na hora do robo").toUpperCase(); await enviarNota(t, nota(nome, valorUnico())); await t.ir(FILA); await abrirDoc(t, nome);
      await criarDespesa(t, { pago: true }); await t.clicar("[data-salvar]"); await t.pg.locator("[data-formulario-documento]").first().waitFor({ state: "hidden", timeout: 15_000 });
      const s = await situacaoEmContasAPagar(t, nome); t.certo(/Pago/.test(s), `em Contas a pagar: ${s || "a despesa não apareceu"}`);
    } },
  },
}];
