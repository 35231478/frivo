// Renegociar, em quatro passos, a partir de Contas a receber. Dados de sementes/a.ts.
import { RECEBER, abrir, abrirPelaLinha, ate, linha, marcar, cadaUmaAbre } from "./receber-pagar.mjs";
const reais = (s) => s.replace(/ /g, " ");
/** Abre pelo menu Ações da linha e espera as contas do cliente */
async function abrirReneg(t, q = "Limpeza dos dutos") {
  await abrirPelaLinha(t, RECEBER, q, "Renegociar");
  t.certo(await ate(t, () => t.ha("[data-renegociar] [data-renegociavel]"), 10000), `Renegociar não mostra as contas (na tela: "${await t.janela()}")`);
}
const continuar = (t) => t.clicar("[data-passo-seguinte]");
const total = (t) => t.pg.locator('input[aria-label="Total renegociado"]').first();
const encargo = (t, nome) => t.pg.locator(`[data-renegociar] input[aria-label="${nome}"]`).first().inputValue();
const marcadas = (t) => t.pg.locator("[data-escolher]:checked").count();

export default [{
  id: "renegociar", nome: "Renegociar", rota: null,
  linhas: {
    71: { confere: "Ocupa a tela toda, em quatro passos: Forma de pagamento, Lembrete, Emitir e Concluir", faz: async (t) => {
      await abrirReneg(t);
      const c = await t.caixa("[data-renegociar]"), v = t.pg.viewportSize(); t.certo(c.width >= v.width - 2 && c.height >= v.height - 2, `Renegociar ocupa ${Math.round(c.width)} x ${Math.round(c.height)} de ${v.width} x ${v.height}`);
      const passos = await t.texto("[data-passos-janela]"); t.certo(/Forma de pagamento.*Lembrete.*Emitir.*Concluir/.test(passos), `os passos são: ${passos}`);
      t.certo(await t.ha('[aria-label="Contas"]'), "o 1º passo não é o das contas e da forma"); await continuar(t);
      t.certo(await t.ha("[data-passo-lembrete]"), "o 2º passo não é o do lembrete"); await continuar(t);
      t.certo(await t.ha("[data-passo-emitir]") && await t.ha("[data-confirmar-renegociar]"), "o 3º passo não é o de emitir");
    } },
    72: { confere: "O total renegociado se troca direto, e a diferença vira juros ou desconto", faz: async (t) => {
      await abrirReneg(t); t.igual(await total(t).inputValue(), "640,00", "Total renegociado ao abrir");
      await total(t).fill("700,00"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(300); t.igual(await encargo(t, "Juros"), "60,00", "juros com o total em 700,00");
      await total(t).fill("600,00"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(300); t.igual(await encargo(t, "Desconto"), "40,00", "desconto com o total em 600,00");
      t.certo(reais(await t.texto('[data-resumo-reneg="total"]')).includes("R$ 600,00"), `o resumo não segue o total: ${await t.texto('[data-resumo-reneg="total"]')}`);
    } },
    73: { confere: "As parcelas vão até 60", faz: async (t) => {
      await abrirReneg(t); const o = await t.pg.locator("[data-qtd-parcelas] option").allInnerTexts(); t.certo(/^60x/.test(o.at(-1)), `a lista de parcelas vai até ${o.at(-1)}`);
      await t.pg.locator("[data-qtd-parcelas]").selectOption("60"); t.certo(await ate(t, async () => (await t.pg.getByLabel(/^(Vencimento|Valor) da parcela 60$/).count()) > 0), "escolher 60x não monta 60 parcelas");
    } },
    74: { confere: "Cada parcela tem percentual, juros, multa, desconto, forma, conta e descrição próprios", faz: async (t) => {
      await abrirReneg(t);
      const cab = (await t.texto("[data-tabela-parcelas] > div")).replace(/\s+/g, " "); t.certo(/Vencimento % Valor \(R\$\) Juros \(R\$\) Multa \(R\$\) Desconto \(R\$\) A receber Forma Conta Descrição/i.test(cab), `as colunas das parcelas são: ${cab}`);
      const campo = (nome) => t.pg.locator(`[data-tabela-parcelas] [aria-label="${nome}"]`);
      const nomes = await t.pg.locator("[data-tabela-parcelas] [aria-label*='parcela 2']").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label")));
      for (const n of [/percentual|%/i, /Juros/, /Multa/, /Desconto/, /Forma/, /Conta/, /Descrição/]) t.certo(nomes.some((x) => n.test(x)), `a parcela 2 não tem ${n.source}: ${nomes.join(", ")}`);
      await campo("Juros da parcela 2").fill("10,00"); await campo("Descrição da parcela 2").fill("Entrada combinada"); await campo("Forma da parcela 2").selectOption("PIX"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(300);
      await continuar(t); await continuar(t); const p2 = await t.texto('[data-revisao="2"]'), p1 = await t.texto('[data-revisao="1"]');
      t.certo(/Entrada combinada/.test(p2) && /PIX/i.test(p2) && !/Entrada combinada/.test(p1), `a conferência não mostra o que é só da parcela 2: ${p2}`);
    } },
    75: { confere: "Há desconto para pagamento antecipado, e ele aparece na conferência", faz: async (t) => {
      await abrirReneg(t); await continuar(t); await t.temTexto(/Desconto para pagamento antecipado/, "[data-passo-lembrete]");
      await t.clicar("[data-ligar-desconto]"); await t.pg.locator('input[aria-label="Desconto antecipado"]').fill("5"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(300);
      await continuar(t); await t.temTexto(/até o vencimento, desconto de R\$/, "[data-revisao-parcelas]");
    } },
    76: { confere: "Vai até o fim e, no passo Concluir, a cobrança nova já se envia ao cliente (a emissão do boleto pede um banco ligado, que a empresa de teste não tem)", faz: async (t) => {
      const descricao = `Conferência da renegociação ${Date.now()}`;
      await abrir(t, RECEBER, "Reparo da evaporadora");
      // a conta desta conferência nasce pela mesma porta da tela, com o usuário que está nela
      const r = await t.pg.evaluate(async (descricao) => { const em = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
        const l = await (await fetch("/api/contas-receber/conf-a-r-cobrada")).json().catch(() => ({})), cat = l.categoriaId ?? l.conta?.categoriaId ?? null;
        const x = await fetch("/api/contas-receber", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteId: "conf-a-restaurante", descricao, categoriaId: cat, valor: 300, dataVencimento: em(30), dataCompetencia: em(0), formaPagamento: "PIX" }) }); return x.ok ? "" : JSON.stringify(await x.json().catch(() => x.status)); }, descricao);
      t.certo(!r, `a conta da conferência não foi criada: ${r}`);
      await abrirReneg(t, descricao); t.igual(await marcadas(t), 1, "contas marcadas ao abrir pela linha");
      await t.clicar('[data-condicao-opcao="vista"]'); await continuar(t); await continuar(t); await t.clicar("[data-confirmar-renegociar]");
      t.certo(await ate(t, () => t.ha("[data-renegociacao-concluida]"), 20000), `Renegociar não chega ao passo Concluir: ${await t.texto("[role=dialog]").then((s) => s.slice(0, 200))}`);
      t.certo(await t.quantos("[data-cobranca-nova]") === 1, "o passo Concluir não mostra a cobrança nova"); await t.temTexto(/R\$\s300,00/, "[data-cobrancas-novas]");
      await t.clicar("[data-enviar-ao-cliente]"); t.certo(await t.ha("[data-enviar-whatsapp]") || await t.ha("[data-enviar-email]"), "Enviar para o cliente não oferece WhatsApp nem e-mail"); await t.temTexto(/300,00/, "[data-mensagem-renegociacao]");
    } },
    77: { confere: "O passo Lembrete programa o aviso ao cliente (sem e-mail da empresa, diz por que não)", faz: async (t) => {
      await abrirReneg(t); await continuar(t); await t.temTexto(/Lembrar o cliente por e-mail/, "[data-passo-lembrete]");
      const c = t.achar("[data-ligar-lembrete]").first();
      if (await c.isDisabled()) { const m = await t.texto("[data-sem-lembrete]"); t.certo(m.length > 20, "o lembrete está apagado sem dizer o motivo"); return; }
      await t.clicar("[data-ligar-lembrete]"); t.certo(await t.ha("[data-dias-lembrete]"), "ligar o lembrete não deixa escolher os dias");
      await continuar(t); await t.semTexto(/Lembrete: nenhum/, "[data-passo-emitir]");
    } },
    78: { confere: "Renegociar junta só contas do mesmo cliente", decisao: "Proposta da sessão, com o Edione: renegociar pede o cliente da conta (PR 1480)", faz: async (t) => {
      await abrir(t, RECEBER, "CR-70"); await marcar(t, "Limpeza dos dutos", "Recarga de gás"); await t.menu("[data-acoes-lote]");
      const i = t.achar("[role=menuitem]", /^\s*Renegociar\s*$/).first(), [apagado, motivo] = await i.evaluate((e) => [e.disabled || e.getAttribute("aria-disabled") === "true", e.title || ""]);
      t.certo(apagado && /cliente/i.test(motivo), `com contas de 2 clientes, Renegociar está ${apagado ? `apagado com o motivo "${motivo}"` : "aceso"}`);
      await abrirReneg(t); const contas = await t.textos("[data-renegociavel]"); t.certo(contas.length > 1 && !contas.some((x) => /Recarga de gás|Ajuste de termostato/.test(x)), "a lista mistura contas de outro cliente");
    } },
    79: { confere: "Editar lançamento tem Renegociar saldo em aberto, que abre com a conta marcada", faz: async (t) => {
      await abrirPelaLinha(t, RECEBER, "Projeto de renovação de ar", "Editar lançamento"); t.certo(await ate(t, () => t.ha("[role=dialog] button", /Renegociar saldo em aberto/), 8000), "o Editar não tem Renegociar saldo em aberto");
      t.certo(/\(R\$ 1\.500,00\)/.test(reais(await t.texto('[role=dialog] button:has-text("Renegociar saldo em aberto")'))), "o botão não diz o saldo de R$ 1.500,00");
      await t.clicar("[role=dialog] button", /Renegociar saldo em aberto/); t.certo(await ate(t, () => t.ha("[data-renegociar] [data-renegociavel]"), 10000), `abre "${await t.janela()}"`);
      t.igual(await marcadas(t), 1, "contas marcadas"); t.certo(/Projeto de renovação/.test(await t.texto("[data-renegociavel]:has(:checked)")), "a conta marcada é outra");
    } },
    80: { confere: "No rodapé do primeiro passo, Cancelar fica à esquerda", faz: async (t) => {
      await abrirReneg(t); const b = await t.textos("[data-renegociar] [data-rodape-janela] button"); t.igual(b[0], "Cancelar", "primeiro botão do rodapé");
      const [c, s] = [await t.caixa("[data-cancelar-renegociar]"), await t.caixa("[data-passo-seguinte]")]; t.certo(c.x < 60 && s.x + s.width > t.largura - 60, `Cancelar em ${Math.round(c.x)}, Continuar até ${Math.round(s.x + s.width)}`);
      await t.clicar("[data-cancelar-renegociar]"); if (await t.ha("[data-confirmar-sim]")) await t.clicar("[data-confirmar-sim]"); t.certo(await ate(t, async () => !(await t.ha("[data-renegociar]"))), "Cancelar não fecha");
      await linha(t, "Limpeza dos dutos");
    } },
    733: { confere: "Enter em Total renegociado vale o valor e fica no mesmo passo", faz: async (t) => {
      await abrirReneg(t); await total(t).fill("720,00"); await t.pg.keyboard.press("Enter"); await t.pg.waitForTimeout(500);
      t.certo(!(await t.ha("[data-passo-lembrete]")), "Enter pula para o Lembrete"); t.certo(await t.ha('[aria-label="Contas"]'), "Enter sai do primeiro passo"); t.igual(await encargo(t, "Juros"), "80,00", "juros depois do Enter");
    } },
  },
}].map(cadaUmaAbre);
