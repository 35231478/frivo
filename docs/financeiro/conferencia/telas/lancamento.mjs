// O lançamento: Detalhes, Informar recebimento ou pagamento, Editar, Nova receita e Nova despesa, Marcar como perda. Dados de sementes/a.ts.
import { RECEBER, PAGAR, abrir, abrirPelaLinha, acoes, ate, linha, cadaUmaAbre, chegou } from "./receber-pagar.mjs";
import { ladoALado } from "./lote.mjs";
const LADOS = [
  { lado: "receita", rota: RECEBER, q: "Troca de compressor", quem: "Cliente", informar: "Informar recebimento", mov: "recebimento", nova: "/financeiro/contas-receber/nova", semConta: "Visita técnica na sala" },
  { lado: "despesa", rota: PAGAR, q: "Locação da plataforma", quem: "Fornecedor", informar: "Informar pagamento", mov: "pagamento", nova: "/financeiro/contas-pagar/nova", semConta: "Frete de condensadoras" },
];
/** Repete na receita e na despesa */
const nosDois = (faz) => async (t) => { for (const l of LADOS) await faz(t, l); };
const informar = (t, l, q = l.q, texto = q) => abrirPelaLinha(t, l.rota, q, l.informar, texto);
const editar = async (t, l, q = l.q, texto = q) => { await abrirPelaLinha(t, l.rota, q, "Editar lançamento", texto); t.certo(await ate(t, () => t.ha("[role=dialog] label", /^\s*Vencimento/), 12000), `${l.lado}: Editar lançamento não abre o formulário (na tela: "${await t.janela()}")`); await t.pronta(400); };
/** O painel do Editar: abre por cima do detalhe, que continua na página */
const ED = "[data-painel-detalhe] >> nth=-1 >>";
const nova = (t, l) => abrir(t, l.nova);
/** O nome (dt) e o valor (dd) dos campos de um bloco */
const campos = (t, bloco) => t.achar(`${bloco} dt`).evaluateAll((l) => l.map((e) => [e.innerText.replace(/\s+/g, " ").trim(), e.nextElementSibling?.innerText.replace(/\s+/g, " ").trim() ?? ""]));
const valorDe = (t, rotulo) => t.pg.locator(`input[aria-label="${rotulo}"]`).filter({ visible: true }).first().inputValue();
const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const vermelha = (c) => { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map(Number); return r > 140 && r > g * 1.7 && r > b * 1.7; };
/** Escolhe numa caixa de pesquisa (BuscaSelect) dentro de `alvo` */
export async function escolherNaCaixa(t, alvo, texto) {
  for (let i = 0; i < 3 && !(await t.ha("[role=listbox], [role=option]")); i++) { await t.clicar(`${alvo} [role=combobox]`); await ate(t, () => t.ha("[role=option]"), 1500); }
  await t.pg.keyboard.type(texto, { delay: 15 });
  t.certo(await ate(t, () => t.ha("[role=option]", texto)), `a caixa não oferece ${texto}`);
  await t.clicar("[role=option]", texto);
}
const PERGUNTA = "Descartar edições?";
/** A pergunta está na tela? (ela não é a última janela do documento: não serve t.janela) */
export const perguntando = (t) => t.ha(`[role=dialog][aria-label="${PERGUNTA}"] [data-confirmar-sim]`);
/** Sai do jeito dado: tem de perguntar, e Voltar à edição mantém a tela */
async function pergunta(t, sair, oque) {
  await sair();
  t.certo(await ate(t, () => perguntando(t), 4000), `${oque}: sai sem perguntar ${PERGUNTA} (na tela: "${await t.janela()}")`);
  await t.clicar("[data-confirmar-nao]", "Voltar à edição");
  t.certo(await ate(t, async () => !(await perguntando(t))), `${oque}: Voltar à edição não fecha a pergunta`);
}
const lapis = async (t, alvo, oque, onde) => t.certo(await t.ha(`${alvo} [data-lapis]`), `${onde}: ${oque} não tem lápis`);

export default [{
  id: "informar", nome: "Informar recebimento e Informar pagamento", rota: null,
  retrato: { rota: `${RECEBER}&q=Padaria%20Gr%C3%A3o&conta=conf-a-r-parc1&painel=receber`, antes: chegou("[data-painel-informar] [data-bloco=informar]"), menus: [["Outras ações", "[data-outras-acoes-informar]"]], cliques: [["Observações", "[data-inserir-observacao-informar]"], ["Anexos", "[data-inserir-anexos-informar]"], ["Categoria e centro", "[data-secao=categorias-informar] button[aria-expanded]"], ["Cancelar", "[data-cancelar-informar]"]] },
  linhas: {
    44: { confere: "O bloco do alto traz cliente ou fornecedor, código, competência, categoria, centro de custo e recorrente", faz: nosDois(async (t, l) => {
      await informar(t, l); const c = await campos(t, "[data-bloco=lancamento-informar]");
      t.igual(c.map((x) => x[0]), [l.quem, "Código de referência", "Data de competência", "Categoria", "Centro de custo", "Recorrente"], `${l.lado}, bloco do alto`);
      for (const [n, v] of c) t.certo(v && v !== "—", `${l.lado}: ${n} está vazio na conta preenchida`);
      t.igual(c.at(-1)[1], "Não", `${l.lado}, Recorrente de uma conta única`);
      const y = (await t.caixa("[data-bloco=lancamento-informar]")).y; t.certo(y < (await t.caixa("[data-bloco=parcela-informar]")).y && (await t.caixa("[data-bloco=parcela-informar]")).y < (await t.caixa("[data-bloco=informar]")).y, `${l.lado}: os blocos não seguem lançamento, parcela, ${l.mov}`);
    }) },
    45: { confere: "Categoria e centro de custo têm lápis e gravam ali mesmo", faz: nosDois(async (t, l) => {
      await informar(t, l);
      await lapis(t, "[data-informar-categoria]", "Categoria", l.lado);
      const antes = await t.texto("[data-informar-centro]"), novo = antes.includes("Instalações") ? "Manutenção" : "Instalações";
      await t.clicar("[data-informar-centro] [data-lapis]"); await escolherNaCaixa(t, "[data-informar-centro]", novo); await t.clicar("[data-informar-centro] [data-salvar-inline]");
      t.certo(await ate(t, async () => !(await t.ha("[data-informar-centro] [data-salvar-inline]")) && (await t.texto("[data-informar-centro]")).includes(novo), 9000), `${l.lado}: o lápis do centro de custo não grava ${novo}`);
      t.igual(await t.janela(), l.informar, "tela depois do lápis");
    }) },
    46: { confere: "Informações da parcela mostra vencimento, número, descrição com lápis e valor total", faz: async (t) => {
      for (const [l, q, texto, n, valor] of [[LADOS[0], "Câmara de resfriamento", "2/3", "2/3", "R$ 1.500,00"], [LADOS[1], "Locação da plataforma", undefined, "1/1", "R$ 860,00"]]) {
        await informar(t, l, q, texto); const c = Object.fromEntries(await campos(t, "[data-bloco=parcela-informar]"));
        t.igual(Object.keys(c), ["Vencimento", "Parcela", "Descrição"], `${l.lado}, informações da parcela`);
        t.certo(/^\d\d\/\d\d\/\d{4}$/.test(c.Vencimento), `${l.lado}: o vencimento é "${c.Vencimento}"`); t.igual(c.Parcela, n, `${l.lado}, número da parcela`);
        t.certo(c["Descrição"].includes(q), `${l.lado}: a descrição é "${c["Descrição"]}"`); await lapis(t, "[data-informar-descricao]", "Descrição", l.lado);
        t.igual((await t.texto("[data-bloco=parcela-informar] [data-valor-grande]")).replace(/ /g, " "), `Valor total ${valor}`, l.lado);
      }
    } },
    47: { confere: "A conta vencida abre com a data do vencimento", decisao: "Decisão do Edione: a vencida abre com a data do vencimento; a conta a vencer abre com hoje, porque a baixa não aceita data futura", faz: async (t) => {
      for (const [l, q, d, oque] of [[LADOS[0], "Troca de compressor", -12, "vencida"], [LADOS[1], "Locação da plataforma", -11, "vencida"], [LADOS[0], "Instalação de cortina de ar", 0, "a vencer"], [LADOS[1], "Revisão do furgão", 0, "a vencer"]]) {
        await informar(t, l, q); const v = await valorDe(t, `Data do ${l.mov}`);
        t.certo(d ? [dia(d - 1), dia(d), dia(d + 1)].includes(v) : v === dia(0), `${l.lado} ${oque} ("${q}"): a data abre em ${v}, não em ${d ? "vencimento" : "hoje"} (${dia(d)})`);
      }
    } },
    48: { confere: "A conta sem escolha abre com a borda vermelha", faz: nosDois(async (t, l) => {
      await informar(t, l, l.semConta);
      const caixa = "[data-bloco=informar] [data-seletor-cadastro=contas-bancarias] [role=combobox]";
      await ate(t, async () => vermelha(await t.estilo(caixa, "borderColor")), 4000); const cor = await t.estilo(caixa, "borderColor");
      t.certo(vermelha(cor), `${l.lado}: a Conta vazia abre com a borda ${cor}`);
      await informar(t, l); await t.pg.waitForTimeout(400); const cheia = await t.estilo(caixa, "borderColor");
      t.certo(!vermelha(cheia), `${l.lado}: a Conta escolhida também fica vermelha`);
    }) },
    49: { confere: "No fim, Informações de categoria e centro de custo, recolhida, abre o rateio", faz: async (t) => {
      for (const [l, q, linhas] of [[LADOS[0], "Reforma da sala de máquinas", ["Serviços avulsos", "Contratos de manutenção", "Instalações", "Manutenção"]], [LADOS[1], "Compra para duas frentes", ["Materiais e peças", "Combustível"]]]) {
        await informar(t, l, q);
        const secoes = await t.textos("[data-painel-informar] h3"); t.igual(secoes.at(-1), "Informações de categoria e centro de custo", `${l.lado}, a última seção`);
        t.certo(!(await t.ha("[data-secao=categorias-informar] table, [data-secao=categorias-informar] [role=table]")), `${l.lado}: a seção abre expandida`);
        await t.clicar("[data-secao=categorias-informar] button[aria-expanded]");
        const s = await t.texto("[data-secao=categorias-informar]"); for (const x of linhas) t.certo(s.includes(x), `${l.lado}: o rateio não mostra ${x}: ${s.slice(0, 200)}`);
      }
    } },
    50: { confere: "Com algo digitado, Esc, × e Cancelar perguntam Descartar edições?", faz: nosDois(async (t, l) => {
      await informar(t, l);
      await t.pg.locator("[data-encargo=juros]").first().fill("12,34"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(200);
      await pergunta(t, () => t.pg.keyboard.press("Escape"), `${l.lado}, Esc`);
      await pergunta(t, () => t.clicar("[data-painel-informar] [data-fechar-detalhe]"), `${l.lado}, ×`);
      await pergunta(t, () => t.clicar("[data-cancelar-informar]"), `${l.lado}, Cancelar`);
      t.certo(/12,34/.test(await t.pg.locator("[data-encargo=juros]").first().inputValue()), `${l.lado}: o digitado some depois de Voltar à edição`);
      await t.clicar("[data-cancelar-informar]"); await t.clicar("[data-confirmar-sim]", "Descartar edições");
      t.certo(await ate(t, async () => (await t.janela()) !== l.informar), `${l.lado}: Descartar edições não fecha`);
    }) },
    51: { confere: "O alto tem só o título, sem o número da conta", faz: nosDois(async (t, l) => {
      await informar(t, l); t.igual(await t.texto("[data-painel-informar] header"), l.informar, `${l.lado}, alto da tela`);
    }) },
    52: { confere: "Os encargos começam em zero e a sugestão do atraso é só uma oferta", decisao: "Decisão do Edione de 22/12: o que o Frivo tem a mais e é útil continua; a sugestão de multa e juros fica, sem se aplicar sozinha", faz: async (t) => {
      await informar(t, LADOS[0], "Câmara de resfriamento", "1/3");
      for (const k of ["juros", "multa", "desconto"]) t.certo(/^(0,00)?$/.test(await t.pg.locator(`[data-encargo=${k}]`).first().inputValue()), `${k} não começa em zero`);
      t.certo(!(await t.ha("[data-sugestao-encargos]")), "a sugestão aparece com a data do vencimento, sem atraso");
      const data = t.pg.locator('input[aria-label="Data do recebimento"]').filter({ visible: true }).first(); await data.fill(dia(0)); await data.press("Tab"); // recebida hoje: há atraso
      t.certo(await ate(t, () => t.ha("[data-sugestao-encargos]"), 8000), "a sugestão de multa e juros sumiu da conta vencida");
      await t.clicar("[data-aplicar-encargos]"); t.certo(!/^(0,00)?$/.test(await t.pg.locator("[data-encargo=multa]").first().inputValue()), "Aplicar multa e juros não preenche a multa");
    } },
  },
}, {
  id: "editar-lancamento", nome: "Editar parcela e Editar lançamento", rota: null,
  retrato: { rota: `${RECEBER}&q=Padaria%20Gr%C3%A3o&conta=conf-a-r-vencida&painel=editar`, antes: chegou("[data-painel-detalhe] >> nth=-1 >> label"), menus: [["Outras ações", ED + " [data-mais-salvar]"]], cliques: [["Renegociar saldo em aberto", ED + " button", /Renegociar saldo/], ["Aba Anexo", ED + " [data-abas-observacoes] button", "Anexo"], ["Voltar", ED + " button", /^Voltar$/]] },
  linhas: {
    53: { confere: "Categoria, centro de custo e descrição são texto com lápis, e o lápis abre o campo", faz: nosDois(async (t, l) => {
      await editar(t, l);
      for (const c of ["Categoria", "Centro de custo", "Descrição"]) t.certo(await t.ha(`${ED} [data-lapis-fechado="${c}"] [data-lapis]`), `${l.lado}: ${c} não abre como texto com lápis`);
      await t.clicar(ED + ' [data-lapis="Descrição"]'); t.certo(await t.ha(ED + ' [data-lapis-aberto="Descrição"] :is(input, textarea)'), `${l.lado}: o lápis da descrição não abre o campo`);
      t.certo(await t.ha(ED + ' [data-lapis-fechado="Categoria"]'), `${l.lado}: o lápis da descrição abre também a categoria`);
    }) },
    54: { confere: "Mostra Recorrente: Sim ou Não", faz: async (t) => {
      for (const [l, q, texto, v] of [[LADOS[0], "Troca de compressor", undefined, "Não"], [LADOS[0], "Climatizador locado", undefined, "Sim"], [LADOS[1], "Locação da plataforma", undefined, "Não"], [LADOS[1], "Rastreador da frota", undefined, "Sim"]]) {
        await editar(t, l, q, texto); t.igual(await t.texto(ED + " [data-campo-recorrente]"), v, `${l.lado}, Recorrente de "${q}"`);
      }
    } },
    55: { confere: "O valor em destaque é o Valor total", faz: async (t) => {
      for (const [l, q, v] of [[LADOS[0], "Projeto de renovação de ar", "R$ 2.400,00"], [LADOS[1], "Locação da plataforma", "R$ 860,00"]]) {
        await editar(t, l, q); t.igual((await t.texto(ED + " [data-valor-grande]")).replace(/ /g, " "), `Valor total ${v}`, `${l.lado}, valor em destaque`);
      }
    } },
    56: { confere: "Cliente ou fornecedor, código e competência na mesma linha, com a categoria ao lado", faz: nosDois(async (t, l) => { await editar(t, l); await ladoALado(t, [l.quem, "Código de referência", "Data de competência", "Categoria"], `${l.lado}: os campos`); }) },
    57: { confere: "Habilitar rateio é uma chave, ao lado da categoria, e liga e desliga", faz: nosDois(async (t, l) => {
      await editar(t, l);
      await ladoALado(t, ["Habilitar rateio", "Categoria"], `${l.lado}: a chave e a categoria`);
      const [a, b] = [await t.caixa(ED + " [data-habilitar-rateio]"), await t.caixa(ED + " label", /^\s*Categoria/)]; t.certo(b.x - a.x < 240, `${l.lado}: há outro campo entre a chave e a categoria (${Math.round(b.x - a.x)}px)`);
      t.certo(await t.pg.locator(ED + " [data-habilitar-rateio] [role=switch]").count(), `${l.lado}: não é uma chave`);
      await t.clicar(ED + " [data-habilitar-rateio]"); t.certo(await ate(t, () => t.ha(ED + " [data-rateio]")), `${l.lado}: ligar a chave não abre o rateio`);
      await t.clicar(ED + " [data-habilitar-rateio]"); if (await t.ha("[data-confirmar-sim]")) await t.clicar("[data-confirmar-sim]");
      t.certo(await ate(t, async () => !(await t.ha(ED + " [data-rateio]"))), `${l.lado}: desligar a chave não fecha o rateio`);
    }) },
    58: { confere: "A previsão fica junto do vencimento", faz: nosDois(async (t, l) => { await editar(t, l); await ladoALado(t, ["Vencimento", `Previsão de ${l.mov}`], `${l.lado}: vencimento e previsão`); }) },
    59: { confere: "O NSU só aparece quando a forma é cartão", faz: async (t) => {
      await editar(t, LADOS[0]);
      const forma = t.achar(ED + " select").filter({ hasText: "Boleto" }).first();
      for (const [f, tem] of [["PIX", false], ["BOLETO", false], ["CARTAO", true], ["PIX", false]]) {
        await forma.selectOption(f); await t.pg.waitForTimeout(250);
        t.igual(await t.ha(ED + " label", /NSU/), tem, `NSU na tela com a forma ${f}`);
      }
    } },
    60: { confere: "O botão do rodapé se chama Outras ações", faz: nosDois(async (t, l) => {
      await editar(t, l); const b = await t.textos(ED + " :is([data-rodape-lancamento], footer) button");
      t.ordem(b, ["Voltar", "Outras ações", "Salvar"], `${l.lado}, rodapé`); t.certo(!b.includes("Mais"), `${l.lado}: o rodapé tem um botão Mais`);
      const itens = await t.menu(ED + " button", "Outras ações"); t.certo(itens.length > 0, `${l.lado}: Outras ações abre vazio`);
    }) },
    61: { confere: "Marcar como perda fica só no menu de ações", faz: async (t) => {
      const itens = await acoes(t, RECEBER, "Troca de compressor"); t.certo(itens.includes("Marcar como perda"), `o menu Ações não tem Marcar como perda: ${itens.join(", ")}`);
      await editar(t, LADOS[0]); await t.semTexto(/perda/i, "[role=dialog]");
    } },
    713: { confere: "O rodapé é uma faixa da largura da tela, colada embaixo", faz: nosDois(async (t, l) => {
      await editar(t, l); const c = await t.caixa(ED + " :is(footer, [data-rodape-lancamento])"), alto = t.pg.viewportSize().height;
      t.certo(c.x <= 1 && c.width >= t.largura - 2 && Math.abs(c.y + c.height - alto) <= 1, `${l.lado}: o rodapé vai de ${Math.round(c.x)} a ${Math.round(c.x + c.width)} de ${t.largura} e acaba em ${Math.round(c.y + c.height)} de ${alto}`);
      const raio = await t.estilo(ED + " :is(footer, [data-rodape-lancamento])", "borderRadius"); t.certo(/^0px/.test(raio), `${l.lado}: o rodapé tem cantos arredondados (${raio})`);
    }) },
    735: { confere: "Receita e despesa abrem com os mesmos blocos, campos e botões, na mesma ordem", faz: async (t) => {
      const v = []; for (const l of LADOS) { await editar(t, l);
        const p = t.pg.locator("[data-painel-detalhe]").last(); // o Editar abre por cima do detalhe
        v.push({ blocos: await t.textos(p.locator(":is(h2, h3)")), campos: await t.textos(p.locator("label")), botoes: await t.textos(ED + " :is([data-rodape-lancamento], footer) button") }); }
      const comum = (l) => l.map((x) => x.replace(/Cliente|Fornecedor/, "Pessoa").replace(/recebimento|pagamento/gi, "movimento").replace(/\s*\*$/, "")).filter((x) => x !== "Obra" && x !== "Origem"); // Obra só existe na despesa; Origem, só na receita
      for (const k of ["blocos", "campos", "botoes"]) t.igual(comum(v[1][k]), comum(v[0][k]), `${k} da despesa contra os da receita`);
    } },
  },
}, {
  id: "detalhes-lancamento", nome: "Detalhes da receita e da despesa", rota: null,
  retrato: { rota: `${RECEBER}&q=Padaria%20Gr%C3%A3o&conta=conf-a-r-vencida`, antes: chegou("[data-tabela-movimentos]"), menus: [["Ações da parcela", "[data-tabela-movimentos] button", /Ações/]], cliques: [["Observações", "[data-secao=observacoes] button[aria-expanded]"], ["Anexos", "[data-secao=anexos] button[aria-expanded]"], ["Editar", "[data-detalhes-editar]"], ["Informar recebimento", "[data-detalhes-receber]"], ["Voltar", "[data-detalhes-voltar]"]] },
  linhas: {
    62: { confere: "Categoria e centro de custo têm lápis no detalhe e gravam ali", faz: nosDois(async (t, l) => {
      await abrir(t, l.rota, l.q); await t.clicar("tbody tr [data-abrir-detalhes]"); t.certo(await ate(t, () => t.ha("[data-lapis]"), 8000), `${l.lado}: o detalhe não tem nenhum lápis (na tela: "${await t.janela()}")`);
      t.ordem(await t.pg.locator("[data-lapis]").filter({ visible: true }).evaluateAll((e) => e.map((x) => x.dataset.lapis)), ["Categoria", "Centro de custo"], `${l.lado}, lápis`);
      const cel = "[role=dialog] div:has(> dt):has([data-lapis='Centro de custo'], [data-editando='Centro de custo'])", novo = (await t.texto(cel)).includes("Instalações") ? "Manutenção" : "Instalações";
      await t.clicar("[data-lapis='Centro de custo']"); await escolherNaCaixa(t, "[data-editando='Centro de custo']", novo); await t.clicar("[data-editando='Centro de custo'] [data-salvar-inline]");
      t.certo(await ate(t, async () => await t.ha("[data-lapis='Centro de custo']") && (await t.texto(cel)).includes(novo), 9000), `${l.lado}: o lápis não grava o centro de custo ${novo}`);
    }) },
    63: { confere: "A parcela vencida diz Em aberto, com o atraso embaixo", faz: nosDois(async (t, l) => {
      await abrir(t, l.rota, l.q); await t.clicar("tbody tr [data-abrir-detalhes]"); await ate(t, () => t.ha("[data-tabela-movimentos]"), 8000);
      const s = await t.texto("[data-tabela-movimentos]"); t.certo(/Em aberto venceu há \d+ dias/.test(s), `${l.lado}: a situação não é Em aberto com o atraso: ${s.slice(-120)}`); t.certo(!/Vencid[oa]/.test(s), `${l.lado}: a parcela diz Vencido`);
    }) },
  },
}, {
  id: "nova-receita-despesa", nome: "Nova receita e Nova despesa", rota: null,
  retrato: { rota: "/financeiro/contas-receber/nova", antes: chegou("[data-form-lancamento]"), menus: [["Mais opções de salvar", "[data-salvar-mais]"]], cliques: [["Habilitar rateio", "[data-habilitar-rateio]"], ["Aba Anexo", "[data-abas-observacoes] button", "Anexo"], ["Voltar", "[data-voltar]"]] },
  linhas: {
    64: { confere: "Cliente ou fornecedor, competência, descrição e valor ficam na mesma linha", faz: nosDois(async (t, l) => { await nova(t, l); await ladoALado(t, [l.quem, "Data de competência", "Descrição", "Valor"], `${l.lado}: os campos`, "label"); }) },
    65: { confere: "A despesa segue com o campo Obra", decisao: "Decisão do Edione de 22/12: o que o Frivo tem a mais e é útil continua", faz: async (t) => {
      await nova(t, LADOS[1]); t.certo(await t.ha("label", /^Obra$/), "a Nova despesa perdeu o campo Obra");
    } },
    66: { confere: "Ajuda rápida fica ao lado do título e abre o texto", faz: nosDois(async (t, l) => {
      await nova(t, l); const nome = l.lado === "receita" ? "Nova receita" : "Nova despesa";
      const [h, a] = [await t.caixa(":is(h1, h2)", nome), await t.caixa("button", "Ajuda rápida")];
      t.certo(Math.abs(h.y + h.height / 2 - a.y - a.height / 2) < 12 && a.x > h.x && a.x - h.x - h.width < 40, `${l.lado}: Ajuda rápida não fica ao lado do título`);
      await t.clicar("button", "Ajuda rápida"); t.certo(await ate(t, () => t.pg.evaluate(() => [...document.querySelectorAll("[role=tooltip]")].some((e) => e.innerText.trim().length > 20))), `${l.lado}: Ajuda rápida não abre texto`);
    }) },
    67: { confere: "Na receita o cliente é obrigatório", decisao: "Decisão do Edione: docs/contas-receber/proposta.md, item 1.8", faz: async (t) => {
      await nova(t, LADOS[0]); t.certo(await t.ha("label", /^\s*Cliente\s*\*\s*$/), "o Cliente da Nova receita deixou de ser obrigatório");
      await nova(t, LADOS[1]); t.certo(await t.ha("label", /^\s*Fornecedor\s*$/), "o Fornecedor da Nova despesa passou a obrigatório");
    } },
    68: { confere: "Com algo digitado, o Esc pergunta Descartar edições?", faz: nosDois(async (t, l) => {
      await nova(t, l); await t.pg.getByLabel(/^Descrição/).first().fill("Texto da conferência"); await t.pg.waitForTimeout(200);
      await pergunta(t, () => t.pg.keyboard.press("Escape"), `${l.lado}, Esc`);
      t.igual(await t.pg.getByLabel(/^Descrição/).first().inputValue(), "Texto da conferência", `${l.lado}, a descrição depois de Voltar à edição`);
    }) },
    706: { confere: "Uma linha separa o título de cada bloco dos campos", faz: nosDois(async (t, l) => {
      await nova(t, l); const b = await t.achar("[data-bloco] h2").evaluateAll((h) => h.map((e) => [e.innerText.trim(), Math.max(parseFloat(getComputedStyle(e).borderBottomWidth), parseFloat(getComputedStyle(e.parentElement).borderBottomWidth) * (e.parentElement.dataset.bloco ? 0 : 1))]));
      t.ordem(b.map((x) => x[0]), ["Informações do lançamento", "Condição de pagamento"], `${l.lado}, blocos`);
      const sem = b.filter((x) => !(x[1] >= 1)).map((x) => x[0]); t.certo(!sem.length, `${l.lado}: sem a linha embaixo do título: ${sem.join(", ")}`);
    }) },
    707: { confere: "Categoria, Centro de custo, Forma e Conta têm um quarto da tela cada, no mesmo tamanho", faz: nosDois(async (t, l) => {
      await nova(t, l); const w = await t.pg.evaluate(() => Object.fromEntries([...document.querySelectorAll("label")].filter((e) => e.offsetParent).map((e) => { const nome = e.innerText.replace(/\s*\*\s*$/, "").trim(); let c = document.getElementById(e.htmlFor); return [nome, c?.getBoundingClientRect().width ?? 0]; })));
      const nomes = ["Categoria", "Centro de custo", "Forma de pagamento", `Conta de ${l.mov}`], ls = nomes.map((n) => Math.round(w[n] ?? 0));
      t.certo(Math.max(...ls) - Math.min(...ls) <= 6 && ls.every((x) => x > t.largura * 0.2 && x < t.largura * 0.27), `${l.lado}: as larguras são ${nomes.map((n, i) => `${n} ${ls[i]}`).join(", ")} em ${t.largura}`);
    }) },
    708: { confere: "Os campos vazios ficam em branco", faz: nosDois(async (t, l) => {
      await nova(t, l); const x = await t.pg.evaluate(() => [...document.querySelectorAll("[data-form-lancamento] :is(input, select, textarea, [role=combobox])")].filter((e) => e.offsetParent).map((e) => e.tagName === "SELECT" ? e.selectedOptions[0]?.innerText : e.placeholder ?? e.innerText).map((s) => (s ?? "").trim()).filter(Boolean));
      const cheios = x.filter((s) => /opcional|selecion|escolh|não (definid|informad)|pesquis/i.test(s)); t.certo(!cheios.length, `${l.lado}: há texto dentro dos campos vazios: ${cheios.join(", ")}`);
    }) },
    709: { confere: "O R$ fica numa caixa cinza e o número vem logo depois", faz: nosDois(async (t, l) => {
      await nova(t, l); const v = await t.pg.evaluate(() => { const e = [...document.querySelectorAll("[data-form-lancamento] label")].find((x) => /^Valor/.test(x.innerText)), i = document.getElementById(e.htmlFor), p = [...i.parentElement.querySelectorAll("span, div")].find((x) => x.innerText.trim() === "R$"), r = p?.getBoundingClientRect(), q = i.getBoundingClientRect();
        return { fundo: p && getComputedStyle(p).backgroundColor, alinha: getComputedStyle(i).textAlign, vao: r ? q.x + parseFloat(getComputedStyle(i).paddingLeft) - r.right : null }; });
      t.certo(v.fundo && !/, 0\)$|rgb\(255, 255, 255\)/.test(v.fundo), `${l.lado}: o R$ não tem a caixa cinza (fundo ${v.fundo})`);
      t.certo(/left|start/.test(v.alinha) && v.vao >= 0 && v.vao < 24, `${l.lado}: o número não vem logo depois do R$ (alinhado a ${v.alinha}, vão de ${v.vao}px)`);
    }) },
    710: { confere: "Categoria e Centro de custo têm ⓘ; Data de competência não tem", faz: nosDois(async (t, l) => {
      await nova(t, l); for (const c of ["Categoria", "Centro de custo"]) t.certo(await t.ha(`button[aria-label="Ajuda: ${c}"]`), `${l.lado}: ${c} não tem ⓘ`);
      t.certo(!(await t.ha('button[aria-label="Ajuda: Data de competência"]')), `${l.lado}: Data de competência tem ⓘ`);
      await t.pg.locator('button[aria-label="Ajuda: Categoria"]').first().hover(); t.certo(await ate(t, () => t.pg.evaluate(() => [...document.querySelectorAll("[role=tooltip]")].some((e) => e.innerText.trim().length > 15))), `${l.lado}: o ⓘ da Categoria não mostra texto`);
    }) },
  },
}, {
  id: "marcar-como-perda", nome: "Marcar como perda", rota: null,
  linhas: {
    69: { confere: "A janela só confirma, com o texto do que vai acontecer", faz: async (t) => {
      await abrirPelaLinha(t, RECEBER, "Limpeza dos dutos", "Marcar como perda");
      t.certo(/^Marcar .*perda/.test(await t.janela()), `abre "${await t.janela()}"`);
      await t.temTexto(/R\$\s640,00 saem do a receber e passam a perda/, "[data-texto-perda]");
      t.certo(!(await t.ha("[role=dialog] :is(input, textarea, select)")), "a janela abre com campo para preencher");
      t.certo(await t.achar("[data-confirmar-perda]").isEnabled(), "o botão de confirmar abre apagado");
    } },
    70: { confere: "A conta em perda tem um marcador na situação, com a explicação ao passar o mouse", faz: async (t) => {
      await abrir(t, RECEBER, "Peças do balcão"); const cel = (await linha(t, "Peças do balcão")).locator("td[data-celula=situacao]");
      t.certo(/Perda/.test(await cel.innerText()), `a situação diz "${await cel.innerText()}"`); const m = cel.locator('button[aria-label^="Ajuda"]').first();
      t.certo(await m.count(), "a situação Perda não tem marcador"); await m.hover();
      t.certo(await ate(t, () => t.pg.evaluate(() => [...document.querySelectorAll("[role=tooltip]")].some((e) => /perda/i.test(e.innerText)))), "o marcador não explica ao passar o mouse");
    } },
  },
}].map(cadaUmaAbre);
