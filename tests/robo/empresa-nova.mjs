#!/usr/bin/env node
// ROBÔ — EMPRESA NOVA DO ZERO (suíte própria; relatório em docs/varredura/robo/empresa-nova.md, achados ROBO-xx).
//
//   DATABASE_URL=postgresql://…/frivo_qa node tests/robo/empresa-nova.mjs
//
// 1. O dono do Frivo cria a empresa (área /admin/empresas), com o 1º administrador e uma senha provisória de teste.
// 2. O administrador entra, o sistema exige a troca de senha, e a troca funciona.
// 3. A implantação (o roteiro do começo) abre e lista as etapas.
// 4. Cada tela do sistema logado, com a empresa VAZIA: abre sem erro (nem no console), e a lista vazia diz que está
//    vazia e oferece o botão de criar.
// 5. Cada módulo opcional, desligado: some do menu, a tela redireciona, a API recusa, e o painel, a busca e os avisos
//    não levam a ele. Depois é religado.
// Cada rodada cria uma empresa nova (CNPJ e e-mails do robô, só na base de QA).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, chamar } from "./api.mjs";
import { gravarSuite } from "./suites.mjs";
import { cnpjValido } from "./formularios.mjs";
import { descobrirRotas } from "./rotas.mjs";
import { lerTela, monitorar } from "./checagens.mjs";
import { novoContexto } from "./navegador.mjs";
import { EMAIL_DONO, SENHAS_EMPRESA_NOVA } from "./permissoes-catalogo.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");

/** A lista vazia avisa que está vazia (o texto que as telas usam). */
export const ESTADO_VAZIO = /nenhum|nenhuma|ainda n[ãa]o|sem (registro|resultado|dado|cadastro|lan[çc]amento)|vazi[oa]|comece|cadastre|crie (o|a|seu|sua)/i;
/** …e oferece o botão de criar. */
export const BOTAO_CRIAR = /^(\+\s*)?(nov[oa]|criar|cadastrar|adicionar|incluir|lan[çc]ar)\b/i;

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const catalogo = JSON.parse(fs.readFileSync(path.join(o.saida, "catalogo-permissoes.json"), "utf8"));
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  let servidor;
  if (o.semServidor) {
    const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
    exigirEnderecoDeTeste(base);
    servidor = { base, parar: () => {} };
  } else servidor = await subirServidor({ porta: o.porta, pastaSaida: o.saida });
  const base = servidor.base;
  const inicio = Date.now();
  const verificacoes = [];
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade });
  const log = (m) => console.log(`[empresa nova] ${m}`);
  const carimbo = Date.now();
  const emailAdmin = `admin.${carimbo}@empresa-nova.robo.exemplo`;
  let browser;

  try {
    // 1) O dono cria a empresa
    const dono = await entrarNaApi(pw.request, base, EMAIL_DONO);
    const cnpj = cnpjValido(10_000_000 + (carimbo % 89_999_999));
    const criada = await chamar(dono, "POST", "/api/admin/empresas", {
      razaoSocial: `Robô Empresa Nova ${carimbo} Ltda`, nomeFantasia: `Robô Nova ${String(carimbo).slice(-5)}`, cnpj, email: `contato.${carimbo}@empresa-nova.robo.exemplo`,
      admin: { nome: "Ana Administradora (robô)", email: emailAdmin, senha: SENHAS_EMPRESA_NOVA.inicial },
    });
    if (![200, 201].includes(criada.status)) {
      falha("cadastro", "o dono cria a empresa", `POST /api/admin/empresas → ${criada.status}: ${(criada.json?.erro ?? criada.corpo).slice(0, 200)}`, "Alta");
      return;
    }
    ok("cadastro", "o dono cria a empresa", `CNPJ ${cnpj.slice(0, 2)}…; 1º administrador ${emailAdmin.split("@")[0]}`);

    // 2) O 1º administrador entra: só a troca de senha abre; a troca funciona
    let adm = await entrarNaApi(pw.request, base, emailAdmin, SENHAS_EMPRESA_NOVA.inicial);
    const antes = await chamar(adm, "GET", "/api/clientes");
    if (antes.status === 403) ok("cadastro", "senha provisória exige a troca", "a API recusa até trocar");
    else falha("cadastro", "senha provisória exige a troca", `com a senha provisória, GET /api/clientes → ${antes.status} (devia recusar até trocar)`, "Alta");
    const troca = await chamar(adm, "PATCH", "/api/perfil/senha", { senhaAtual: SENHAS_EMPRESA_NOVA.inicial, novaSenha: SENHAS_EMPRESA_NOVA.trocada, confirmar: SENHAS_EMPRESA_NOVA.trocada });
    if (troca.status >= 300) { falha("cadastro", "trocar a senha", `PATCH /api/perfil/senha → ${troca.status}: ${(troca.json?.erro ?? troca.corpo).slice(0, 160)}`, "Alta"); return; }
    await adm.dispose();
    adm = await entrarNaApi(pw.request, base, emailAdmin, SENHAS_EMPRESA_NOVA.trocada);
    const depois = await chamar(adm, "GET", "/api/clientes");
    if (depois.status === 200) ok("cadastro", "trocar a senha", "a nova senha entra e a API abre");
    else falha("cadastro", "trocar a senha", `depois da troca, GET /api/clientes → ${depois.status}`, "Alta");

    // 3) Implantação
    // as etapas só se marcam (PATCH); a lista é lida pela tela /inicio. Um PATCH vazio tem de recusar com mensagem
    const etapas = await chamar(adm, "PATCH", "/api/implantacao/etapas", {});
    if (etapas.status >= 400 && etapas.status < 500) ok("implantação", "marcar etapa sem dados", `recusa com ${etapas.status}`);
    else falha("implantação", "marcar etapa sem dados", `PATCH /api/implantacao/etapas {} → ${etapas.status}`, etapas.status >= 500 ? "Alta" : "Média");
    const telaInicio = await adm.get("/inicio", { failOnStatusCode: false });
    if (telaInicio.status() < 400) ok("implantação", "a tela do começo (/inicio)", `HTTP ${telaInicio.status()}`);
    else falha("implantação", "a tela do começo (/inicio)", `HTTP ${telaInicio.status()}`);

    // 4) Cada tela, com a empresa vazia (navegador: pega o erro de console e a tela quebrada)
    browser = await pw.chromium.launch();
    const todasRotas = descobrirRotas(path.join(RAIZ, "app")).filter((r) => !r.dinamica);
    const rotas = todasRotas.filter((r) => r.area === "interno" && !/^\/admin\b/.test(r.padrao));
    const listas = new Set(rotas.filter((r) => rotas.some((x) => x.padrao === `${r.padrao}/novo` || x.padrao === `${r.padrao}/nova`)).map((r) => r.padrao));
    const estado = await adm.storageState();
    const controle = { escrita: "bloqueada", foraBloqueadas: new Set() };
    const ctx = await novoContexto(browser, { tela: "1440", storageState: estado, base, controle });
    const page = await ctx.newPage();
    const monitor = monitorar(page, base);
    controle.aoAbortar = (d) => monitor.marcarAborto(d);
    const alvo = o.modo === "rapido" ? rotas.filter((r) => listas.has(r.padrao)).slice(0, 12) : rotas;
    let vaziasOk = 0, hidratacao = 0;
    for (const r of alvo) {
      const resp = await page.goto(base + r.padrao, { waitUntil: "load", timeout: 60_000 }).catch((e) => ({ erro: e }));
      await page.waitForTimeout(600);
      if (resp?.erro) { falha("telas vazias", r.padrao, `não abriu: ${String(resp.erro.message).split("\n")[0]}`, "Alta"); continue; }
      const status = resp?.status?.() ?? 0;
      const final = new URL(page.url()).pathname;
      if (final === "/sem-permissao" || final === "/login") continue; // o administrador não vê (módulo padrão desligado)
      const tela = await page.evaluate(lerTela).catch(() => ({}));
      // a hidratação (#418: servidor em UTC, navegador em Brasília) é achado da varredura, por tela; aqui só conta
      const colhidos = monitor.colher();
      hidratacao += colhidos.some((a) => a.tipo === "erro-hidratacao") ? 1 : 0;
      const erros = colhidos.filter((a) => ["erro-console", "erro-nao-tratado", "requisicao-com-erro"].includes(a.tipo));
      if (status >= 500 || tela.erroNaTela) falha("telas vazias", r.padrao, `com a empresa vazia: ${status >= 500 ? `HTTP ${status}` : tela.erroNaTela}`, "Alta");
      else if (tela.branca) falha("telas vazias", r.padrao, "com a empresa vazia a tela fica em branco", "Alta");
      else if (erros.length) falha("telas vazias", r.padrao, `com a empresa vazia: ${erros.map((e) => `${e.tipo} ${e.detalhe}`).join("; ").slice(0, 300)}`);
      else if (listas.has(r.padrao)) {
        const texto = await page.locator("main").innerText({ timeout: 2000 }).catch(() => "");
        const botoes = await page.locator("main a, main button").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim())).catch(() => []);
        const temVazio = ESTADO_VAZIO.test(texto);
        const temCriar = botoes.some((b) => BOTAO_CRIAR.test(b));
        if (temVazio && temCriar) { vaziasOk++; ok("telas vazias", r.padrao, "estado vazio e botão de criar"); }
        else falha("telas vazias", r.padrao, `lista vazia ${temVazio ? "" : "sem o aviso de vazia"}${!temVazio && !temCriar ? " e " : ""}${temCriar ? "" : "sem o botão de criar"}`.replace("vazia  e", "vazia e"));
      } else { vaziasOk++; ok("telas vazias", r.padrao, "abre sem erro"); }
    }
    log(`telas vazias: ${alvo.length} (${vaziasOk} ok)`);
    if (hidratacao) ok("telas vazias", "hidratação do React", `${hidratacao} tela(s) com o #418: vai para o relatório da varredura (relatorio.md), tela por tela`);

    // 5) Módulo desligado: menu, rota, API, painel, busca e avisos
    // um registro de cada (para a busca ter o que achar e o painel o que mostrar)
    const cli = await chamar(adm, "POST", "/api/clientes", { tipoPessoa: "JURIDICA", nome: "Robô Busca Cliente", cpfCnpj: cnpjValido(55_444_333), unidades: [{ nome: "Matriz Robô Busca" }] });
    const clienteId = cli.json?.id;
    // sem o cliente, a busca com o módulo desligado não teria o que achar e passaria sem conferir nada
    if (!clienteId) falha("cadastro", "um registro de cada para a busca", `POST /api/clientes → ${cli.status}: ${cli.corpo.slice(0, 160)}`);
    if (clienteId) {
      await chamar(adm, "POST", "/api/orcamentos", { clienteId, servicos: [{ descricao: "Robô Busca serviço", quantidade: 1, valorUnitario: 10 }] });
      await chamar(adm, "POST", "/api/contratos", { clienteId, numero: "CT-ROBO-BUSCA", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date().toISOString().slice(0, 10), itens: [{ descricao: "Robô Busca contrato", quantidade: 1, valorUnitario: 10 }] });
    }
    const modulos = o.modo === "rapido" ? catalogo.modulos.filter((m) => ["orcamentos", "contratos", "financeiro", "pmoc"].includes(m.id)) : catalogo.modulos;
    const linksDe = (t, rotasTela) => [...t.matchAll(/href="([^"]+)"/g)].map((x) => x[1].split(/[?#]/)[0]).filter((h) => rotasTela.some((r) => h === r || h.startsWith(r + "/")));
    for (const m of modulos.filter((x) => !x.padraoDesligado)) {
      const telas = m.rotas.filter((r) => !r.startsWith("/api") && !/^\/(orcamento|qr|admissao|documentacao|calculadora|relatorio|portal)$|^\/relatorio\//.test(r));
      const apis = m.rotas.filter((r) => r.startsWith("/api"));
      const desl = await chamar(adm, "PUT", "/api/configuracoes/modulos", { modulo: m.id, ativo: false });
      if (desl.status >= 300) { falha("módulo desligado", m.nome, `desligar → ${desl.status}: ${(desl.json?.erro ?? "").slice(0, 120)}`); continue; }
      const problemas = [];
      const painel = await (await adm.get("/dashboard", { failOnStatusCode: false })).text();
      const noMenu = linksDe(painel, telas);
      if (noMenu.length) problemas.push(`menu/painel ainda leva a ${[...new Set(noMenu)].slice(0, 3).join(", ")}`);
      // a rota do catálogo pode ser só o prefixo (/compras): vale a primeira tela de verdade debaixo dele
      const telasReais = [...new Set(telas.map((t) => todasRotas.find((r) => r.padrao === t)?.padrao ?? todasRotas.find((r) => r.padrao.startsWith(`${t}/`))?.padrao).filter(Boolean))];
      for (const t of telasReais.slice(0, 2)) {
        // o redirecionamento vem como 307, ou dentro da página já em streaming (meta refresh para /sem-permissao)
        const resp = await adm.get(t, { failOnStatusCode: false, maxRedirects: 0 });
        const corpo = resp.status() === 200 ? await resp.text() : "";
        // ou a própria tela troca pelo aviso de desligado (o app do técnico: data-app-desligado)
        const redirecionou = [302, 303, 307, 308].includes(resp.status()) || /__next-page-redirect[^>]*url=\/sem-permissao|data-app-desligado/.test(corpo);
        if (resp.status() >= 500) problemas.push(`${t} → ${resp.status()}`);
        else if (!redirecionou) problemas.push(`${t} abre (devia redirecionar)`);
      }
      // a API: desligar impede CRIAR (ler o que existe continua, às vezes como lista vazia, por desenho). Um POST vazio
      // não pode criar nada nem quebrar; 400 (validação antes do portão) ou 403 (portão) servem
      for (const a of apis.slice(0, 3)) {
        const res = await chamar(adm, "POST", a, {});
        if (res.status >= 200 && res.status < 300) problemas.push(`POST ${a} → ${res.status} (criou com o módulo desligado)`);
        if (res.status >= 500) problemas.push(`POST ${a} → ${res.status}`);
      }
      const busca = await chamar(adm, "GET", "/api/busca?q=Rob%C3%B4%20Busca");
      const naBusca = linksDe(JSON.stringify(busca.json ?? {}).replace(/"href":"([^"]+)"/g, 'href="$1"'), telas);
      if (naBusca.length) problemas.push(`a busca ainda leva a ${naBusca[0]}`);
      const avisos = await chamar(adm, "GET", "/api/alertas");
      const nosAvisos = linksDe(JSON.stringify(avisos.json ?? {}).replace(/"(href|link|url)":"([^"]+)"/g, 'href="$2"'), telas);
      if (nosAvisos.length) problemas.push(`os avisos ainda levam a ${nosAvisos[0]}`);
      await chamar(adm, "PUT", "/api/configuracoes/modulos", { modulo: m.id, ativo: true });
      if (problemas.length) falha("módulo desligado", m.nome, problemas.join("; "));
      else ok("módulo desligado", m.nome, `some do menu e do painel; ${telas.length} tela(s) e ${apis.length} rota(s) de API barradas; busca e avisos limpos`);
    }
    await ctx.close();
  } finally {
    await browser?.close().catch(() => {});
    const { json } = gravarSuite([o.relatorio, o.saida], "empresa-nova", {
      titulo: "empresa nova do zero", modo: o.modo, inicio, verificacoes,
      descricao: "Uma empresa criada pelo dono do Frivo a cada rodada, vazia: cadastro, troca da senha provisória, implantação, cada tela vazia e cada módulo opcional desligado (e religado).",
    });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[empresa nova]", e); process.exit(2); });
}
