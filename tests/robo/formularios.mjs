// ROBÔ DE VARREDURA — cadastros: novo, validação vazia, salvar, conferir na lista, editar e excluir (README).
// Genérico: vale para as rotas ".../novo" e ".../nova". A escrita fica LIBERADA nesta fase (só para localhost; a rede de
// fora continua bloqueada) e o robô só edita e exclui o registro que ele mesmo criou (o nome leva a marca
// "Robô varredura" e um código único). Os formulários que o preenchimento genérico não consegue completar entram no
// relatório como "não exercitado", com a etapa em que parou: não são achados.

/** Cadastros que o robô não cria: geram boleto/cobrança na hora de salvar, ou pedem a câmera. */
export const CADASTROS_FORA = [
  { rota: /^\/financeiro\/(faturas|contas-receber)\/nova$/, motivo: "salvar gera cobrança/boleto (fora do robô)" },
  { rota: /\/foto$/, motivo: "pede a câmera" },
];

const SALVAR = /^(salvar|criar|cadastrar|adicionar|registrar|concluir|gravar)$|^(salvar|criar|cadastrar) (o |a )?\S+$/i;
const SUCESSO = /salv[oa]|criad[oa]|cadastrad[oa]|registrad[oa]|atualizad[oa]|exclu[íi]d[oa]|removid[oa]/i;

/** CPF e CNPJ válidos (dígitos verificadores certos): os formulários validam. */
export function cpfValido(semente = 123456789) {
  const b = String(semente).padStart(9, "0").slice(-9).split("").map(Number);
  const dv = (arr) => { const s = arr.reduce((t, d, i) => t + d * (arr.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  const d1 = dv(b); const d2 = dv([...b, d1]);
  return [...b, d1, d2].join("");
}
export function cnpjValido(semente = 12345678) {
  const b = [...String(semente).padStart(8, "0").slice(-8).split("").map(Number), 0, 0, 0, 1];
  const dv = (arr) => { const pesos = arr.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = arr.reduce((t, d, i) => t + d * pesos[i], 0) % 11; return s < 2 ? 0 : 11 - s; };
  const d1 = dv(b); const d2 = dv([...b, d1]);
  return [...b, d1, d2].join("");
}

/** Roda no navegador: preenche os campos visíveis do formulário principal. Devolve quantos preencheu. */
export function preencherCampos({ marca, cpf, cnpj, soInvalidos }) {
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const rotulo = (el) => {
    const id = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent;
    return `${el.name || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""} ${id || el.closest("label")?.textContent || el.closest("div")?.querySelector("label")?.textContent || ""}`.toLowerCase();
  };
  const definir = (el, v) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };
  const hoje = new Date().toISOString().slice(0, 10);
  const raiz = document.querySelector("main form, [role=dialog] form, form") ?? document.querySelector("main") ?? document.body;
  let n = 0;
  let nomeFeito = false;
  for (const el of raiz.querySelectorAll("input, textarea, select")) {
    if (!visivel(el) || el.disabled || el.readOnly) continue;
    const tipo = (el.getAttribute("type") || el.tagName).toLowerCase();
    if (["hidden", "submit", "button", "file", "checkbox", "radio", "range", "color", "search"].includes(tipo)) continue;
    const obrigatorio = el.required || el.getAttribute("aria-required") === "true";
    const invalido = el.getAttribute("aria-invalid") === "true" || (el.validity && !el.validity.valid);
    const r = rotulo(el);
    const ehNome = /nome|raz[aã]o|t[ií]tulo|descri|apelido|identifica/.test(r);
    if (soInvalidos ? !invalido : !(obrigatorio || (ehNome && !nomeFeito) || invalido)) continue;
    if (el.value && !invalido) continue;
    let v;
    if (tipo === "select") { const op = [...el.options].find((o) => o.value); if (!op) continue; v = op.value; }
    else if (tipo === "email" || /e-?mail/.test(r)) v = `robo.${marca.split(" ").pop()}@exemplo.test`;
    else if (tipo === "tel" || /telefone|celular|whats/.test(r)) v = "11987654321";
    else if (tipo === "number" || /valor|pre[cç]o|quantidade|qtd/.test(r)) v = "1";
    else if (tipo === "date") v = hoje;
    else if (tipo === "datetime-local") v = `${hoje}T09:00`;
    else if (tipo === "time") v = "09:00";
    else if (tipo === "month") v = hoje.slice(0, 7);
    else if (tipo === "url") v = "https://exemplo.test";
    else if (/cnpj/.test(r)) v = cnpj;
    else if (/cpf/.test(r)) v = cpf;
    else if (/cep/.test(r)) v = "01310100";
    else if (/placa/.test(r)) v = "ROB1A23";
    else { v = ehNome && !nomeFeito ? marca : `${marca} campo`; if (ehNome) nomeFeito = true; }
    definir(el, v);
    n++;
  }
  return n;
}

/** Roda no navegador: as mensagens de erro visíveis (para o relatório). */
export function mensagensDeErro() {
  const t = [...document.querySelectorAll("[role=alert], [aria-invalid=true] ~ *, .text-destructive, [data-erro], [id$=-erro], [id$=-error]")]
    .map((e) => e.textContent.trim()).filter((x) => x && x.length < 160);
  return [...new Set(t)].slice(0, 4).join(" | ");
}

export async function clicarSalvar(page) {
  // a tela recém-aberta ainda pode estar hidratando: espera algum botão de salvar aparecer
  await page.getByRole("button", { name: SALVAR }).or(page.locator("button[type=submit]")).locator("visible=true").first().waitFor({ timeout: 8000 }).catch(() => {});
  // um diálogo VISÍVEL (o formulário que abre por cima) manda; senão, a página inteira (o "Salvar" fica no cabeçalho)
  const dialogo = page.locator("[role=dialog]:visible");
  const escopo = (await dialogo.count()) ? dialogo.last() : page.locator("body");
  let b = escopo.getByRole("button", { name: SALVAR }).locator("visible=true").first();
  if (!(await b.count())) b = escopo.locator("button[type=submit]:visible").first();
  if (!(await b.count())) return false;
  // o aviso do passo anterior ("Cliente salvo") pode estar por cima do botão: sem clique normal, dispara o evento
  await b.click({ timeout: 3000 }).catch(() => b.dispatchEvent("click").catch(() => {}));
  await page.waitForTimeout(1500);
  await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
  return true;
}

const textoDaTela = (page) => page.evaluate(() => document.body.innerText).catch(() => "");

/** Salvou? Saiu da tela do formulário ou apareceu um aviso de sucesso (espera até 6 s: salvar pode demorar). */
export async function sucesso(page, urlForm) {
  for (let i = 0; i < 12; i++) {
    if (new URL(page.url()).pathname !== new URL(urlForm).pathname) return true;
    if (SUCESSO.test(await page.locator("[data-sonner-toast], [role=status]").allInnerTexts().then((x) => x.join(" ")).catch(() => ""))) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

/** Procura o registro na lista (usa a busca da lista, se houver). */
export async function naLista(page, base, rotaLista, marca) {
  await page.goto(base + rotaLista, { waitUntil: "load", timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(800);
  const busca = page.locator("main input[type=search], main input[placeholder*=usca], main input[placeholder*=esquis]").first();
  if (await busca.count()) { await busca.fill(marca.split(" ").pop()).catch(() => {}); await page.waitForTimeout(1500); }
  return (await textoDaTela(page)).includes(marca);
}

/**
 * Exercita um cadastro. Devolve { rota, etapas: {abriu, validouVazio, salvou, naLista, editou, excluiu}, parou?, achados }.
 * `controle.escrita` é liberada aqui e volta a "bloqueada" no fim.
 */
export async function exercitarCadastro(page, { base, rota, controle, monitor }) {
  const fora = CADASTROS_FORA.find((c) => c.rota.test(rota));
  const r = { rota, etapas: {}, parou: null, achados: [] };
  if (fora) { r.parou = fora.motivo; return r; }
  const rotaLista = rota.replace(/\/(novo|nova)$/, "") || "/";
  const id = Date.now().toString(36).slice(-6);
  const marca = `Robô varredura ${id}`;
  const semente = Number.parseInt(id, 36) % 99999999;
  controle.escrita = "livre";
  try {
    const resp = await page.goto(base + rota, { waitUntil: "load", timeout: 45_000 }).catch(() => null);
    if (!resp || resp.status() >= 400) { r.parou = `abrir: status ${resp?.status() ?? "sem resposta"}`; return r; }
    const urlForm = page.url();
    if (new URL(urlForm).pathname !== rota) { r.parou = `abrir: redirecionou para ${new URL(urlForm).pathname}`; return r; }
    r.etapas.abriu = true;
    // 1. vazio: não pode salvar
    if (!(await clicarSalvar(page))) { r.parou = "sem botão de salvar"; return r; }
    if (await sucesso(page, urlForm)) {
      r.etapas.validouVazio = false;
      r.achados.push({ tipo: "salvou-vazio", detalhe: `${rota}: o formulário vazio foi salvo (ou saiu da tela) sem mostrar o que falta` });
      r.parou = "salvou vazio";
      return r;
    }
    r.etapas.validouVazio = true;
    // 2. preenche e salva (até três rodadas: a segunda e a terceira só corrigem os campos que ficaram inválidos)
    for (let rodada = 0; rodada < 3; rodada++) {
      await page.evaluate(preencherCampos, { marca, cpf: cpfValido(semente), cnpj: cnpjValido(semente), soInvalidos: rodada > 0 });
      if (rodada > 0) {
        // seletores do sistema (combobox): abre e escolhe a primeira opção dos que estão inválidos ou vazios
        const combos = page.locator("main [role=combobox][aria-invalid=true], [role=dialog] [role=combobox][aria-invalid=true]");
        for (let i = 0; i < Math.min(await combos.count(), 6); i++) {
          await combos.nth(i).click({ timeout: 1500 }).catch(() => {});
          await page.locator("[role=option]").first().click({ timeout: 1500 }).catch(() => page.keyboard.press("Escape"));
        }
      }
      await clicarSalvar(page);
      if (await sucesso(page, urlForm)) { r.etapas.salvou = true; break; }
    }
    if (!r.etapas.salvou) { r.parou = `salvar: ${(await page.evaluate(mensagensDeErro).catch(() => "")) || "não saiu da tela nem confirmou"}`; return r; }
    // 3. aparece na lista
    r.etapas.naLista = await naLista(page, base, rotaLista, marca);
    if (!r.etapas.naLista) { r.parou = "não apareceu na lista (ou a lista não mostra o nome)"; return r; }
    // 4. editar: abre o registro, acha "Editar", troca o nome
    await page.getByText(marca).first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const editar = page.getByRole("link", { name: /^editar/i }).or(page.getByRole("button", { name: /^editar/i })).locator("visible=true").last();
    if (await editar.count()) { await editar.click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(1500); }
    // o campo com o nome do registro (pelo valor atual: o campo controlado do React nem sempre tem o atributo value)
    const temCampo = await page.evaluate((m) => {
      const el = [...document.querySelectorAll("input, textarea")].find((e) => e.value === m && !e.readOnly && !e.disabled && e.offsetParent);
      if (el) el.setAttribute("data-robo-nome", "");
      return !!el;
    }, marca).catch(() => false);
    if (!temCampo) { r.parou = "editar: não achou o formulário de edição com o nome"; return r; }
    const campo = page.locator("[data-robo-nome]").first();
    const urlEdit = page.url();
    await campo.fill(`${marca} editado`).catch(() => {});
    await clicarSalvar(page);
    // a prova é a lista mostrar o nome novo (há edição que salva sem sair da tela nem mostrar aviso)
    await sucesso(page, urlEdit);
    r.etapas.editou = await naLista(page, base, rotaLista, `${marca} editado`);
    if (!r.etapas.editou) { r.parou = "editar: não confirmou a alteração"; return r; }
    // 5. excluir: o botão na ficha, no "..." ou na linha; confirma (o registro é do robô)
    await page.getByText(`${marca} editado`).first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const EXCLUIR = /^(excluir|apagar|remover|inativar|desativar)/i;
    let excluir = page.getByRole("button", { name: EXCLUIR }).locator("visible=true").last();
    if (!(await excluir.count())) {
      const mais = page.locator("main button[aria-haspopup=menu]").first();
      if (await mais.count()) { await mais.click({ timeout: 2000 }).catch(() => {}); excluir = page.getByRole("menuitem", { name: EXCLUIR }).first(); }
    }
    if (!(await excluir.count())) { r.parou = "excluir: sem botão de excluir ou inativar"; return r; }
    page.once("dialog", (d) => d.accept().catch(() => {}));
    await excluir.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(600);
    const confirmar = page.locator("[role=alertdialog], [role=dialog]").last().getByRole("button", { name: /^(excluir|apagar|remover|inativar|desativar|confirmar|sim)/i }).first();
    if (await confirmar.count()) await confirmar.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(1500);
    r.etapas.excluiu = !(await naLista(page, base, rotaLista, `${marca} editado`));
    if (!r.etapas.excluiu) r.parou = "excluir: o registro continuou na lista";
    return r;
  } finally {
    controle.escrita = "bloqueada";
    r.achados.push(...monitor.colher().filter((a) => a.tipo !== "erro-console" || !/validation|valida/i.test(a.detalhe)));
  }
}
