// Regressão das telas testadas no QA (docs/varredura/qa.md). Só leitura: nada é gravado.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrir, motivoParaPular, BASE, ADMIN_DEMO } from "./ambiente.mjs";

let pular = null;
before(async () => { pular = await motivoParaPular(); });

test("lista de OS: coluna Tipo de OS e sem rolagem horizontal no celular", async (t) => {
  if (pular) return t.skip(pular);
  for (const tela of ["desktop", "celular"]) {
    const { page, erros, fechar } = await abrir({ tela, email: ADMIN_DEMO });
    try {
      await page.goto(BASE + "/ordens", { waitUntil: "load" });
      await page.waitForTimeout(2500);
      if (tela === "desktop") assert.match(await page.locator("main").innerText(), /Tipo de OS/i, "a lista mostra a coluna Tipo de OS");
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(sobra <= 1, `${tela}: rolagem horizontal de ${sobra}px`);
      assert.deepEqual(erros, [], `${tela}: erro de página`);
    } finally { await fechar(); }
  }
});

test("contas a receber: o menu ⋮ da linha abre e oferece Informar recebimento", async (t) => {
  if (pular) return t.skip(pular);
  const { page, fechar } = await abrir({ email: ADMIN_DEMO });
  try {
    await page.goto(BASE + "/financeiro/contas-receber", { waitUntil: "load" });
    await page.waitForTimeout(2500);
    // O menu fecha em qualquer rolagem: rola até o botão antes de clicar (como faz quem usa o mouse)
    const mais = page.locator("main tr").filter({ hasText: /Previsto|A receber|Atrasad/ }).first().getByRole("button", { name: "Mais ações" });
    if (!(await mais.count())) return t.skip("nenhuma conta em aberto no mês corrente da demonstração");
    await mais.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await mais.click();
    const menu = page.locator("[role=menu]");
    await menu.waitFor({ timeout: 5000 });
    assert.ok(await menu.locator("[data-item=receber]").count(), "o item Informar recebimento aparece");
    await page.keyboard.press("Escape");
  } finally { await fechar(); }
});

test("QR público: o visitante vê o cartão; o histórico da equipe só aparece para quem é da empresa", async (t) => {
  if (pular) return t.skip(pular);
  const { prisma } = await import("./ambiente.mjs");
  const db = await prisma();
  let qr;
  try {
    qr = await db.qrcode.findFirst({ where: { ativo: true, equipamentoId: { not: null }, empresa: { usuarios: { some: { email: ADMIN_DEMO } } } }, select: { tokenPublico: true } });
  } finally { await db.$disconnect(); }
  if (!qr) return t.skip("a demonstração não tem QR vinculado");
  const url = `${BASE}/qr/${qr.tokenPublico}`;
  const anonimo = await abrir({ tela: "celular" });
  try {
    await anonimo.page.goto(url, { waitUntil: "load" });
    await anonimo.page.waitForTimeout(2000);
    const texto = await anonimo.page.locator("body").innerText();
    assert.match(texto, /Abrir chamado/, "o cartão público tem Abrir chamado");
    assert.doesNotMatch(texto, /Histórico completo/, "o visitante não vê o link do histórico da equipe");
  } finally { await anonimo.fechar(); }
  const equipe = await abrir({ tela: "celular", email: ADMIN_DEMO });
  try {
    await equipe.page.goto(url, { waitUntil: "load" });
    await equipe.page.waitForTimeout(2000);
    assert.match(await equipe.page.locator("body").innerText(), /Histórico completo/, "quem é da empresa vê o histórico");
  } finally { await equipe.fechar(); }
});
