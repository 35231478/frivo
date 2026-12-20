// SEG-16 (varredura de segurança 18/12): com a CSP valendo, nada das páginas principais é bloqueado (app, portal,
// app do colaborador, PDF, mapa, upload). Cada bloqueio vira falha, com a página, a diretiva e o que foi bloqueado.
// (No passo 1 a mesma conferência rodou com a CSP em Report-Only.)
//
// Grava no banco local (e desfaz no fim): um contato do portal com senha num cliente da demonstração, e um anexo
// na OS (o upload).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrir, motivoParaPular, prisma, BASE, ADMIN_DEMO, SENHA_DEMO } from "./ambiente.mjs";

const TECNICO_DEMO = process.env.E2E_TECNICO ?? "rafael@polarclima.exemplo";
const PORTAL_EMAIL = "e2e-csp@portal.exemplo";
const PORTAL_SENHA = "e2e-csp-portal-1234";
const ANEXO_NOME = "e2e-csp-anexo.pdf";

let pular = null;
before(async () => { pular = await motivoParaPular(); });

/** Escuta os avisos da CSP em todas as janelas (página e iframes) e no console */
async function vigiar(ctx, page) {
  const avisos = [];
  let onde = "?";
  await ctx.exposeBinding("__avisoCsp", (_fonte, v) => avisos.push({ onde, ...v }));
  await ctx.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      // @ts-ignore
      window.__avisoCsp({ pagina: location.pathname, diretiva: e.effectiveDirective, bloqueado: e.blockedURI, amostra: e.sample });
    });
  });
  page.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy/i.test(t)) avisos.push({ onde, console: t.slice(0, 300) });
  });
  return {
    avisos,
    async visitar(caminho, espera = 2500) {
      onde = caminho;
      const res = await page.goto(BASE + caminho, { waitUntil: "load" });
      await page.waitForTimeout(espera);
      return res;
    },
    marcar(c) { onde = c; },
  };
}

function semAvisos(avisos, tela) {
  assert.deepEqual(avisos, [], `${tela}: a CSP teria bloqueado:\n${JSON.stringify(avisos, null, 2)}`);
}

test("a escuta pega o bloqueio: uma imagem de fora da lista é bloqueada e avisada", async (t) => {
  if (pular) return t.skip(pular);
  const { ctx, page, fechar } = await abrir();
  const v = await vigiar(ctx, page);
  try {
    await v.visitar("/login", 1000);
    await page.evaluate(() => { const i = document.createElement("img"); i.src = "https://exemplo.invalid/x.png"; document.body.appendChild(i); });
    await page.waitForTimeout(1500);
    assert.ok(v.avisos.some((a) => a.diretiva === "img-src" && String(a.bloqueado).includes("exemplo.invalid")), JSON.stringify(v.avisos));
  } finally { await fechar(); }
});

test("app (escritório): painel, OS, upload de anexo, relatório para imprimir e mapa", async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  let os, atividade;
  try {
    os = await db.ordemServico.findFirst({ where: { empresa: { usuarios: { some: { email: ADMIN_DEMO } } }, atividades: { some: {} } }, select: { id: true }, orderBy: { criadoEm: "desc" } });
    atividade = os && await db.atividadeOs.findFirst({ where: { ordemServicoId: os.id }, select: { id: true, tokenRelatorio: true } });
  } finally { await db.$disconnect(); }
  if (!os) return t.skip("a demonstração não tem OS com atividade");

  const { ctx, page, erros, fechar } = await abrir({ email: ADMIN_DEMO });
  const v = await vigiar(ctx, page);
  try {
    const painel = await v.visitar("/dashboard");
    const cspDaPagina = painel.headers()["content-security-policy"] ?? "";
    assert.match(cspDaPagina, /default-src 'self'/, "a página sai com a CSP completa valendo");
    assert.match(cspDaPagina, /frame-ancestors 'self'/, "com o frame-ancestors de antes");
    assert.equal(painel.headers()["content-security-policy-report-only"], undefined, "sem o Report-Only");
    await v.visitar("/ordens");
    await v.visitar(`/ordens/${os.id}`);

    // Upload: um PDF pequeno pela aba Anexos, e a prévia dele
    await v.visitar(`/ordens/${os.id}?aba=anexos`);
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
    const envio = page.waitForResponse((r) => r.url().includes(`/api/ordens/${os.id}/anexos`) && r.request().method() === "POST", { timeout: 30_000 });
    await page.locator("input[type=file][aria-label='Arquivo do documento']").first().setInputFiles({ name: ANEXO_NOME, mimeType: "application/pdf", buffer: pdf });
    const status = (await envio).status();
    assert.ok(status === 200 || status === 201, `o anexo foi enviado (${status})`);
    await page.waitForTimeout(1500);
    const ver = page.getByRole("link", { name: `Ver ${ANEXO_NOME}` }).first();
    if (await ver.count()) {
      v.marcar("anexo (abrir)");
      const href = await ver.getAttribute("href");
      await v.visitar(href.replace(BASE, ""), 2000);
    }

    // PDF: a folha de impressão da OS e o relatório da atividade que o cliente abre (com o PDF dele)
    await v.visitar(`/ordens/${os.id}/relatorio`);
    if (atividade?.tokenRelatorio) {
      await v.visitar(`/relatorio/atividade/${atividade.id}?t=${atividade.tokenRelatorio}`);
      const r = await page.request.get(`${BASE}/relatorio/atividade/${atividade.id}/pdf?t=${atividade.tokenRelatorio}`);
      assert.equal(r.status(), 200, "o PDF da atividade abre");
      assert.match(r.headers()["content-type"] ?? "", /pdf/);
    }

    // Mapa (Leaflet: CSS e ícones do unpkg, quadros do OpenStreetMap)
    await v.visitar("/mapa", 4000);
    await v.visitar("/clientes", 2500);

    semAvisos(v.avisos, "app");
    assert.deepEqual(erros, [], "erro de página");
  } finally {
    await fechar();
    const db2 = await prisma();
    try { await db2.osAnexo.deleteMany({ where: { ordemServicoId: os.id, nome: ANEXO_NOME } }); } finally { await db2.$disconnect(); }
  }
});

test("app do colaborador: Meu dia, a OS e o perfil", async (t) => {
  if (pular) return t.skip(pular);
  const { ctx, page, erros, fechar } = await abrir({ tela: "celular", email: TECNICO_DEMO, senha: SENHA_DEMO });
  const v = await vigiar(ctx, page);
  try {
    await v.visitar("/tecnico", 3500);
    const cartao = page.locator("a[href*='/tecnico?'], a[href*='atividade=']").first();
    if (await cartao.count()) {
      v.marcar("/tecnico (atividade)");
      await cartao.click();
      await page.waitForTimeout(3000);
    }
    await v.visitar("/tecnico?ver=perfil", 2500);
    semAvisos(v.avisos, "app do colaborador");
    assert.deepEqual(erros, [], "erro de página");
  } finally { await fechar(); }
});

test("portal do cliente: entrar, painel, documentos, equipamentos e chamados", async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  let cliente, portalAntes, contatoId;
  try {
    cliente = await db.cliente.findFirst({ where: { ativo: true, empresa: { usuarios: { some: { email: ADMIN_DEMO } } }, ordensServico: { some: {} } }, select: { id: true, empresaId: true, portalAtivo: true } });
    if (cliente) {
      portalAntes = cliente.portalAtivo;
      const bcrypt = (await import("bcryptjs")).default;
      await db.contatoCliente.deleteMany({ where: { email: PORTAL_EMAIL } });
      const c = await db.contatoCliente.create({ data: {
        empresaId: cliente.empresaId, clienteId: cliente.id, nome: "Contato E2E CSP", email: PORTAL_EMAIL,
        senha: await bcrypt.hash(PORTAL_SENHA, 10), papelPortal: "ADMINISTRADOR", acessoConcedidoEm: new Date(),
      } });
      contatoId = c.id;
      await db.cliente.update({ where: { id: cliente.id }, data: { portalAtivo: true } });
    }
  } finally { await db.$disconnect(); }
  if (!cliente) return t.skip("a demonstração não tem cliente com OS");

  const { ctx, page, erros, fechar } = await abrir({ tela: "celular" });
  const v = await vigiar(ctx, page);
  try {
    await v.visitar("/portal/login", 1500);
    await page.locator("input[name=email]").fill(PORTAL_EMAIL);
    await page.locator("input[name=senha]").fill(PORTAL_SENHA);
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30_000 });
    await page.waitForTimeout(2500);
    for (const c of ["/portal/dashboard", "/portal/documentos", "/portal/equipamentos", "/portal/chamados", "/portal/orcamentos", "/portal/financeiro"]) {
      await v.visitar(c, 2000);
    }
    semAvisos(v.avisos, "portal");
    assert.deepEqual(erros, [], "erro de página");
  } finally {
    await fechar();
    const db2 = await prisma();
    try {
      if (contatoId) await db2.contatoCliente.delete({ where: { id: contatoId } }).catch(() => {});
      await db2.cliente.update({ where: { id: cliente.id }, data: { portalAtivo: portalAntes } });
    } finally { await db2.$disconnect(); }
  }
});

test("os avisos chegam a /api/csp-relatorio sem login (204)", async (t) => {
  if (pular) return t.skip(pular);
  const r = await fetch(BASE + "/api/csp-relatorio", {
    method: "POST", headers: { "content-type": "application/csp-report" },
    body: JSON.stringify({ "csp-report": { "document-uri": BASE + "/portal", "effective-directive": "img-src", "blocked-uri": "https://exemplo.invalid/x.png" } }),
    redirect: "manual",
  });
  assert.equal(r.status, 204);
});
