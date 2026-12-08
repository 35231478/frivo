// Regressão de impressão (docs/varredura/qa.md). Só leitura: nada é gravado.
// QA-58: a folha de etiquetas de QR Code, impressa em A4, precisa trazer TODAS as etiquetas escolhidas (o painel
// em volta corta a página na altura da tela) e não pode imprimir o menu inferior do celular. Corrigido na regra
// de impressão da própria tela (app/(dashboard)/qrcodes/imprimir/imprimir-client.tsx).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrir, motivoParaPular, prisma, BASE, ADMIN_DEMO } from "./ambiente.mjs";

let pular = null;
before(async () => { pular = await motivoParaPular(); });

/** Páginas de um PDF: conta os objetos /Type /Page (não /Pages) */
const paginas = (pdf) => (pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;

test("QA-58: etiquetas de QR impressas em A4 saem todas, sem o menu do celular", async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  let ids;
  try {
    const usuario = await db.usuario.findFirst({ where: { email: ADMIN_DEMO }, select: { empresaId: true } });
    // só as não canceladas: a tela não imprime etiqueta cancelada, e a conta de páginas parte de quantas saem
    ids = (await db.qrcode.findMany({ where: { empresaId: usuario.empresaId, canceladoEm: null }, select: { id: true }, take: 30 })).map((q) => q.id);
  } finally { await db.$disconnect(); }
  if (ids.length < 20) return t.skip("a demonstração tem menos de 20 QR Codes");

  const { page, fechar } = await abrir({ email: ADMIN_DEMO });
  try {
    await page.goto(`${BASE}/qrcodes/imprimir?ids=${ids.join(",")}`, { waitUntil: "load" });
    await page.locator(".etiqueta").nth(ids.length - 1).waitFor({ state: "attached", timeout: 30000 });
    await page.waitForTimeout(2000);
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    // Mesmo na etiqueta grande, cabem no máximo 12 por folha A4: 30 etiquetas pedem pelo menos 3 folhas
    assert.ok(paginas(pdf) >= Math.ceil(ids.length / 12), `${ids.length} etiquetas couberam em ${paginas(pdf)} página(s): o resto foi cortado`);
    await page.setViewportSize({ width: 718, height: 1000 }); // largura útil do A4 com margem de 1 cm
    const menu = await page.evaluate(() => [...document.querySelectorAll("nav")].some((n) => getComputedStyle(n).position === "fixed" && getComputedStyle(n).display !== "none" && n.getBoundingClientRect().height > 0));
    assert.equal(menu, false, "o menu inferior do celular sai na impressão");
  } finally { await fechar(); }
});
