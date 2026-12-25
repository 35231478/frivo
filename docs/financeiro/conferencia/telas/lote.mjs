// Ações em lote de Contas a receber e a pagar: o menu, a janela de cada ação e o aviso no fim. Dados de sementes/a.ts.
import { RECEBER, PAGAR, abrir, ate, escolher, marcar, cadaUmaAbre } from "./receber-pagar.mjs";
const DO_CA = ["Download de cobrança", "Renegociar", "Definir como recebido", "Definir como em aberto", "Alterar vencimento e/ou previsão", "Alterar valor", "Alterar conta", "Editar", "Excluir"];
const A_MAIS = ["Cancelar", "Emitir boletos", "Emitir NF-e"];
/** Marca as linhas e abre Ações em lote: os itens, na ordem, com o motivo dos apagados */
async function menuLote(t, rota, q, textos) {
  await abrir(t, rota, q); await marcar(t, ...textos); await t.menu("[data-acoes-lote]");
  return t.achar("[role=menuitem]").evaluateAll((l) => l.map((e) => ({ nome: e.innerText.trim(), apagado: e.disabled || e.getAttribute("aria-disabled") === "true", motivo: e.title || e.getAttribute("aria-description") || "" })));
}
const abertas = (t) => menuLote(t, RECEBER, "Ajuste de termostato", ["do salão", "da adega"]);
async function janelaLote(t, acao, titulo) {
  await escolher(t, acao);
  t.certo(await ate(t, async () => (await t.janela()).startsWith(titulo)), `${acao} abre "${await t.janela()}", não "${titulo}"`);
}
/** Os campos ficam lado a lado: o alto de cada um na mesma altura */
export async function ladoALado(t, rotulos, oque, alvo = "[role=dialog] label") {
  const cs = []; for (const r of rotulos) cs.push(await t.caixa(alvo, new RegExp(`^\\s*${r}\\s*\\*?\\s*$`)));
  t.certo(cs.every((c, i) => Math.abs(c.y - cs[0].y) < 12 && (!i || c.x > cs[i - 1].x)), `${oque} não ficam lado a lado: ${rotulos.map((r, i) => `${r} (${Math.round(cs[i].x)}, ${Math.round(cs[i].y)})`).join(", ")}`);
}

export default [{
  id: "acoes-em-lote", nome: "Ações em lote (receber e pagar)", rota: null,
  linhas: {
    35: { confere: "Com nenhuma marcada servindo, a ação fica apagada e diz o motivo ao passar o mouse", faz: async (t) => {
      const casos = [
        ["2 recebidas", RECEBER, "Higienização de split", ["sala 1", "sala 2"], ["Renegociar", "Definir como recebido", "Alterar vencimento e/ou previsão", "Alterar valor", "Excluir"], ["Definir como em aberto", "Editar"]],
        ["2 abertas", RECEBER, "Ajuste de termostato", ["do salão", "da adega"], ["Download de cobrança", "Definir como em aberto"], ["Renegociar", "Definir como recebido", "Excluir"]],
        ["2 parcelas", RECEBER, "Câmara de resfriamento", ["2/3", "3/3"], ["Emitir NF-e"], ["Renegociar"]],
        ["2 pagas", PAGAR, "Lavagem do veículo", ["veículo 1", "veículo 2"], ["Definir como pago", "Alterar vencimento e/ou previsão", "Alterar valor"], ["Definir como em aberto"]],
      ];
      for (const [quais, rota, q, textos, apagadas, acesas] of casos) {
        const itens = await menuLote(t, rota, q, textos);
        for (const n of apagadas) { const i = itens.find((x) => x.nome === n); t.certo(i, `${quais}: o menu não tem ${n}`); t.certo(i.apagado, `${quais}: ${n} continua aceso`); t.certo(i.motivo.length > 8, `${quais}: ${n} apaga sem dizer o motivo`); }
        for (const n of acesas) t.certo(!itens.find((x) => x.nome === n)?.apagado, `${quais}: ${n} está apagado e serve`);
      }
    } },
    36: { confere: "Emitir boletos não fica no meio do menu: é extra do Frivo, no fim, depois do separador", faz: async (t) => {
      const itens = (await abertas(t)).map((x) => x.nome);
      t.certo(itens.indexOf("Emitir boletos") > itens.indexOf("Excluir") || !itens.includes("Emitir boletos"), `Emitir boletos fica no meio do menu: ${itens.join(", ")}`);
      t.certo(await t.pg.evaluate(() => { const e = [...document.querySelectorAll("[role=menuitem]")], a = e.find((x) => /^Excluir$/.test(x.innerText.trim())), b = e.find((x) => /Emitir boletos/.test(x.innerText));
        const s = document.querySelector("[role=menu] [role=separator], [role=menu] hr"); return !b || (!!s && !!(a.compareDocumentPosition(s) & 4) && !!(s.compareDocumentPosition(b) & 4)); }), "não há separador entre Excluir e Emitir boletos");
    } },
    37: { confere: "O menu segue a ordem do Conta Azul e termina em Excluir; depois dele, só os extras do Frivo", faz: async (t) => {
      const itens = (await abertas(t)).map((x) => x.nome);
      t.ordem(itens, DO_CA, "Ações em lote");
      const depois = itens.slice(itens.indexOf("Excluir") + 1).filter((x) => !A_MAIS.includes(x)); t.certo(!depois.length, `depois de Excluir vem ${depois.join(", ")}`);
      const novos = itens.filter((x) => !DO_CA.includes(x) && !A_MAIS.includes(x)); t.certo(!novos.length, `há ação nova no menu: ${novos.join(", ")}`);
    } },
    38: { confere: "Editar vale para várias contas e muda cliente, data, categoria, centro de custo, observações e anexo", faz: async (t) => {
      await abertas(t); await janelaLote(t, "Editar", "Editar 2 contas");
      t.ordem(await t.textos("[role=dialog] label, [role=dialog] legend"), [/^Cliente/, /^Data de competência/, /^Categoria/, /^Centro de custo/, /^Observações/, /^Anexo/], "Editar em lote");
      const obs = `Conferência em lote ${Date.now()}`;
      await t.pg.locator("[role=dialog] textarea").fill(obs);
      await t.clicar("[role=dialog] button", /^Salvar \(2\)$/);
      t.certo(await ate(t, async () => (await t.janela()) === "" && await t.ha("[data-toast=sucesso]"), 15000), `Salvar (2) não fecha a janela com o aviso (na tela: "${await t.janela()}")`);
      for (const q of ["do salão", "da adega"]) {
        await abrir(t, RECEBER, `Ajuste de termostato ${q}`); await t.clicar("tbody tr [data-abrir-detalhes]");
        t.certo(await ate(t, () => t.ha("[data-secao=observacoes]"), 8000), "o detalhe não abre"); await t.clicar("[data-secao=observacoes] button[aria-expanded]");
        t.certo(await ate(t, async () => (await t.texto("[role=dialog]")).includes(obs)), `a observação do lote não entrou na conta ${q}`);
      }
    } },
    39: { confere: "Alterar vencimento e/ou previsão mostra as duas datas lado a lado, e basta uma delas", faz: async (t) => {
      await abertas(t); await janelaLote(t, "Alterar vencimento e/ou previsão", "Alterar vencimento e/ou previsão");
      await ladoALado(t, ["Novo vencimento", "Nova previsão de recebimento"], "as duas datas");
      await t.pg.getByLabel("Nova previsão de recebimento").first().fill("28/12/2030"); await t.pg.keyboard.press("Tab");
      t.certo(await ate(t, () => t.achar("[data-confirmar-lote]").isEnabled()), "só com a previsão, a janela não deixa confirmar");
    } },
    40: { confere: "Definir como em aberto só pede a confirmação, sem campo de motivo", faz: async (t) => {
      await menuLote(t, RECEBER, "Higienização de split", ["sala 1", "sala 2"]); await janelaLote(t, "Definir como em aberto", "Definir como em aberto");
      const n = await t.quantos("[role=dialog] :is(input, textarea, select)"); t.certo(n === 0, `a janela pede ${n} campo(s) antes de confirmar`);
      t.certo(await t.achar("[data-confirmar-lote]").isEnabled(), "o botão de confirmar abre apagado");
    } },
    41: { confere: "Depois de aplicar, a janela fecha sozinha e um aviso no canto diz o resultado", faz: async (t) => {
      await abertas(t); await janelaLote(t, "Alterar vencimento e/ou previsão", "Alterar vencimento e/ou previsão");
      const dia = `${String(1 + (new Date().getSeconds() % 27)).padStart(2, "0")}/01/2031`;
      await t.pg.getByLabel("Nova previsão de recebimento").first().fill(dia); await t.pg.keyboard.press("Tab");
      await t.clicar("[data-confirmar-lote]");
      t.certo(await ate(t, () => t.ha("[data-toast]"), 15000), `não aparece aviso no canto (na tela: "${await t.janela()}")`);
      t.igual(await t.janela(), "", "janela aberta depois de aplicar");
      const c = await t.caixa("[data-toast]"); t.certo(c.x + c.width > t.largura - 60 && c.y < 200, `o aviso não fica no canto (${Math.round(c.x)}, ${Math.round(c.y)})`);
      await t.temTexto(/\b2\b/, "[data-toast-texto]");
    } },
    726: { confere: "O aviso das que ficam de fora concorda com uma e com várias (1 já recebida, 2 já recebidas)", faz: async (t) => {
      for (const [q, marca, n, uma] of [["CR-70", ["Higienização de split, sala 1", "Limpeza dos dutos"], 1, /\b1\b[^.]*recebidas/], ["CR-70", ["Higienização de split, sala 1", "Higienização de split, sala 2", "Limpeza dos dutos"], 2, /\b2\b[^.]*recebida\b/]]) {
        await abrir(t, RECEBER, q); await marcar(t, ...marca); await t.menu("[data-acoes-lote]");
        await janelaLote(t, "Definir como recebido", "Definir como recebido");
        const texto = await t.texto("p:has(> [data-resumo-ignoradas])");
        t.certo(new RegExp(`\\b${n}\\b[^.]*receb`).test(texto), `com ${n} já recebida(s), a janela não diz quantas ficam de fora: ${texto.slice(0, 200)}`);
        t.certo(!uma.test(texto), `com ${n}, o aviso erra a concordância: "${texto.match(uma)?.[0]}"`);
      }
    } },
  },
}].map(cadaUmaAbre);
