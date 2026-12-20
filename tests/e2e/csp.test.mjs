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

test("arquivos: a rota manda o sandbox dela; a foto abre, o PDF sai inline, um HTML antigo sai como download", async (t) => {
  // Antes: a CSP das páginas (next.config, "/:path*") substituía a da rota e o sandbox nunca chegava ao navegador
  if (pular) return t.skip(pular);
  const db = await prisma();
  let os, criados = [];
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const pdf = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n").toString("base64");
  const html = "data:text/html;base64," + Buffer.from("<html><body><script>parent.__rodou=1;document.title='rodou'</script></body></html>").toString("base64");
  try {
    os = await db.ordemServico.findFirst({ where: { empresa: { usuarios: { some: { email: ADMIN_DEMO } } } }, select: { id: true }, orderBy: { criadoEm: "desc" } });
    if (os) {
      for (const [nome, tipo, conteudo] of [["e2e-sandbox.png", "image/png", png], ["e2e-sandbox.pdf", "application/pdf", pdf], ["e2e-sandbox.html", "text/html", html]]) {
        criados.push(await db.osAnexo.create({ data: { ordemServicoId: os.id, nome, tipo, tamanho: conteudo.length, conteudo }, select: { id: true, nome: true } }));
      }
    }
  } finally { await db.$disconnect(); }
  if (!os) return t.skip("a demonstração não tem OS");
  const url = (nome) => `/api/ordens/${os.id}/anexos/${criados.find((c) => c.nome === nome).id}?inline=1`;

  const { ctx, page, fechar } = await abrir({ email: ADMIN_DEMO });
  const v = await vigiar(ctx, page);
  try {
    // A foto aberta sozinha: sai com o sandbox da rota (não com a CSP das páginas) e aparece
    const foto = await v.visitar(url("e2e-sandbox.png"), 1000);
    assert.equal(foto.status(), 200);
    const cspFoto = foto.headers()["content-security-policy"] ?? "";
    assert.match(cspFoto, /sandbox/, `a foto sai com o sandbox da rota (${cspFoto})`);
    assert.doesNotMatch(cspFoto, /default-src 'self'/, "e não com a CSP das páginas");
    assert.equal(foto.headers()["x-content-type-options"], "nosniff");
    assert.ok(await page.evaluate(() => document.images[0]?.naturalWidth > 0), "a foto aparece aberta sozinha");

    // A mesma foto dentro de uma tela do sistema (a galeria usa <img>)
    await v.visitar(`/ordens/${os.id}`, 1500);
    const naTela = await page.evaluate((f) => new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img.naturalWidth > 0); img.onerror = () => ok(false); img.src = f;
    }), url("e2e-sandbox.png"));
    assert.equal(naTela, true, "a foto aparece na tela");

    // O PDF: sem sandbox (o visualizador do navegador não abre em documento sandbox), 200 e inline. (Abrir o PDF
    // num iframe precisa do visualizador, que o Chromium "headless shell" destes testes não tem: conferido à parte
    // com o Chromium completo.)
    const rPdf = await page.request.get(BASE + url("e2e-sandbox.pdf"));
    assert.equal(rPdf.status(), 200);
    assert.match(rPdf.headers()["content-type"] ?? "", /application\/pdf/);
    assert.match(rPdf.headers()["content-disposition"] ?? "", /^inline/);
    assert.doesNotMatch(rPdf.headers()["content-security-policy"] ?? "", /sandbox/);

    // Um HTML gravado como anexo: sai como download, com sandbox (nunca abre como página do sistema)
    const rHtml = await page.request.get(BASE + url("e2e-sandbox.html"));
    assert.match(rHtml.headers()["content-disposition"] ?? "", /^attachment/);
    assert.match(rHtml.headers()["content-security-policy"] ?? "", /sandbox/);

    // A foto do link público (aqui um token que não existe) também fica sem a CSP das páginas; a página do link tem
    const rPub = await page.request.get(BASE + "/relatorio/token-que-nao-existe-e2e/foto/x");
    assert.doesNotMatch(rPub.headers()["content-security-policy"] ?? "", /default-src 'self'/);
    const rPag = await page.request.get(BASE + "/login");
    assert.match(rPag.headers()["content-security-policy"] ?? "", /default-src 'self'/, "as páginas continuam com a CSP");

    semAvisos(v.avisos.filter((a) => a.onde.startsWith(`/ordens/`)), "tela da OS com a foto e o PDF");
  } finally {
    await fechar();
    const db2 = await prisma();
    try { await db2.osAnexo.deleteMany({ where: { id: { in: criados.map((c) => c.id) } } }); } finally { await db2.$disconnect(); }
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
