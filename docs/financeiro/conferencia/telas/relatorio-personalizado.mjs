// Relatório personalizado: montar, editar e criar com IA (180 a 182). Nada é salvo: a edição fica no endereço.
import { ANO, noCelular, tabela } from "./relatorios-comum.mjs";

const R = "/financeiro/relatorios", VENDAS = `${R}/consulta?modelo=vendas-mes&periodo=ano&ref=${ANO}-06-01`, ED = "[data-editor-relatorio]";
const editar = async (t) => { await t.clicar("[data-editar-relatorio]"); await t.achar("[data-fechar-edicao]").waitFor(); };
/** Muda algo na edição e espera a tabela de `ate` */
const espera = async (t, ate, o_que) => { await t.pg.waitForFunction(ate, null, { timeout: 9000 }).catch(() => t.certo(false, o_que)); await t.pronta(); };

export default [{
  id: "relatorio-personalizado", nome: "Relatório personalizado", rota: VENDAS,
  retrato: {
    cliques: [["Editar", "[data-editar-relatorio]"]],
    volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } }, celular: noCelular(),
  },
  linhas: {
    180: { confere: "A edição escolhe linhas, colunas, totais e gráfico, e Formatar muda o número e o destaque", faz: async (t) => {
      await editar(t);
      const linhas = await t.pg.locator(`${ED} [data-adicionar-campo=linhas] option`).allInnerTexts(); t.certo(linhas.includes("Vendedor"), `campos para as linhas: ${linhas.join(", ")}`);
      await t.pg.locator(`${ED} [data-adicionar-campo=linhas]`).selectOption({ label: "Vendedor" });
      await espera(t, () => /Vendedor/.test(document.querySelector("main table thead th")?.innerText ?? ""), "Vendedor adicionado não entra nas linhas");
      const coluna = (await t.pg.locator(`${ED} [data-campos-editor=colunas] [data-tirar-campo]`).last().getAttribute("aria-label")).replace("Tirar ", "");
      await t.pg.locator(`${ED} [data-campos-editor=colunas] [data-tirar-campo]`).last().click(); await t.pg.waitForFunction((c) => ![...document.querySelectorAll("main table thead th")].some((e) => e.innerText.trim() === c), coluna, { timeout: 9000 }).catch(() => t.certo(false, `tirar ${coluna} não tira a coluna`)); await t.pronta();
      const g = t.pg.locator(`${ED} [data-grafico-editor]`), tipos = (await g.locator("option").allInnerTexts()).map((s) => s.trim()); t.certo(tipos.length >= 3 && /barras/i.test(tipos.join()) && /linha/i.test(tipos.join()), `tipos de gráfico: ${tipos.join(", ")}`);
      await g.selectOption(""); await espera(t, () => !document.querySelector("main svg[role=img]"), "sem gráfico, o gráfico continua");
      await t.pg.locator(`${ED} [data-totais-editor]`).click(); await espera(t, () => !document.querySelector("[data-linha-montada=total]"), "sem linha de total, o total continua");
      await t.clicar(`${ED} button`, /Formatar/); const f = t.pg.locator("[data-formatar-coluna]").first(); await f.waitFor();
      await f.locator("[data-casas]").selectOption("0"); await espera(t, () => [...document.querySelectorAll("main table tbody tr")].some((l) => /\b2\.530\b(?!,)/.test(l.innerText)), "0 casas decimais não muda a tabela");
      await f.locator("[data-destaque-op]").selectOption({ index: 1 }); await f.locator("[data-destaque-valor]").fill("1"); await f.locator("[data-destaque-valor]").press("Enter");
      await t.pg.waitForTimeout(400); if (!(await t.quantos("main table [data-destaque]"))) { await f.locator("[data-destaque-op]").selectOption({ index: 2 }); }
      await espera(t, () => !!document.querySelector("main table [data-destaque]"), "o destaque não pinta nenhuma célula");
      await t.clicar(`${ED} [data-restaurar-campos]`); await espera(t, () => !!document.querySelector("[data-linha-montada=total]"), "Restaurar não volta ao relatório de antes");
    } },
    181: { confere: "Editar em relatório de cada tipo abre Salvar e Fechar edição; no personalizado, também Excluir", faz: async (t) => {
      for (const rota of [`${R}/dre`, "/financeiro/fluxo-caixa", `${R}/inadimplentes`, "/financeiro/fluxo-caixa/categorias", `${R}/retencoes`, `${R}/situacao-contratos`, `${R}/margem`, "/estoque/relatorios/giro-abc", "/estoque?voltar=relatorios"]) {
        await t.ir(rota); await editar(t); await t.achar("main button", /^\s*Salvar\s*$/).first().waitFor({ timeout: 5000 }).catch(() => t.certo(false, `${rota}: a edição não tem Salvar`));
        await t.clicar("[data-fechar-edicao]"); await t.pg.waitForFunction(() => !document.querySelector("[data-fechar-edicao]"), null, { timeout: 5000 }).catch(() => t.certo(false, `${rota}: Fechar edição não fecha`));
      }
      await t.ir(R); await t.clicar("main [data-aba]", "Personalizados"); await t.clicar("main a", "Vendas mês a mês da diretoria"); await t.pg.waitForURL(/personalizado=/); await t.pronta(); await editar(t);
      await t.achar("[data-excluir-aberto]").waitFor({ timeout: 5000 }).catch(() => t.certo(false, "o personalizado aberto não tem Excluir")); t.certo(await t.ha("[data-salvar-aberto]"), "o personalizado aberto não tem Salvar");
      await t.clicar("[data-fechar-edicao]");
    } },
    182: { confere: "Descrever o relatório e a IA montar a sugestão", rota: `${R}/novo`, fora: "o campo de descrição só aparece com o Frivo IA ligado e a chave do serviço", faz: async (t) => {
      t.certo(await t.ha("[data-descricao-relatorio]") && await t.ha("[data-gerar-com-ia]"), "sem o campo de descrição nem Montar com IA (Frivo IA desligado neste servidor)");
    } },
  },
}];
