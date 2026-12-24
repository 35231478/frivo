#!/usr/bin/env node
// ROBÔ — PRIMEIRO ACESSO (relatório em docs/varredura/empresa-nova.md): do cadastro ao primeiro recebimento, sem
// tutorial, com três empresas fictícias (MEI sozinho, 5 técnicos no Simples, 15 técnicos no Lucro Presumido).
//
//   DATABASE_URL=postgresql://…/frivo_nova_qa ROBO_BASE_URL=http://localhost:3401 \
//     node tests/robo/primeiro-acesso.mjs --empresa mei --prints pasta [--largura 390]
//
// O servidor sobe com CADASTRO_PUBLICO=ligado (só no teste) e com --require tests/robo/receita-simulada.cjs: a consulta
// de CNPJ e de CEP responde do arquivo ROBO_RECEITA, e a rede externa fica bloqueada. A base começa ZERADA.
//
// O tempo de cada passo é o de uma PESSOA, não o do robô: conta o que ela faz na tela pelo modelo de tecla e clique
// (KLM, de Card, Moran e Newell) e soma a espera real do sistema: 0,3 s por tecla, 2,5 s por clique (achar e apertar)
// e 8 s para ler cada tela nova. O robô só clica no que está visível na tela.
import fs from "node:fs";
import path from "node:path";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";

export const TEMPO = { tecla: 0.3, clique: 2.5, tela: 8 };
const SENHA = "Senha-Boa-2027";
const FOTOS_CELULAR = 390;

/** As três empresas, com CNPJ fictício (a Receita simulada responde estes números). */
export const EMPRESAS = {
  mei: {
    nome: "MEI sozinho", cnpj: "41222333000142", responsavel: "Rafael Lima", email: "rafael@rafarefrigeracao.exemplo", regime: "Simples Nacional (MEI)",
    sozinho: true, tecnicos: [{ nome: "Rafael Lima", cpf: "52998224725", telefone: "62999990001", email: "rafael@rafarefrigeracao.exemplo" }],
    cliente: "50666777000168", servico: "Limpeza de split 12.000 BTU", valor: "250,00", cep: "74083010", numero: "45",
  },
  simples: {
    nome: "5 técnicos, Simples Nacional", cnpj: "35222111000127", responsavel: "Carla Mendes", email: "carla@brisasul.exemplo", regime: "Simples Nacional",
    usuario: { nome: "Paula Dias", email: "paula@brisasul.exemplo", perfil: /Administrativo|Financeiro/ },
    tecnicos: equipe(5, "brisasul.exemplo"),
    cliente: "51777888000104", servico: "Manutenção preventiva de 4 splits", valor: "880,00", cep: "80060070", numero: "1200",
  },
  presumido: {
    nome: "15 técnicos, Lucro Presumido", cnpj: "28555444000102", responsavel: "Otávio Reis", email: "otavio@nortefrio.exemplo", regime: "Lucro Presumido",
    usuario: { nome: "Lia Farias", email: "lia@nortefrio.exemplo", perfil: /Administrativo|Financeiro/ },
    tecnicos: equipe(15, "nortefrio.exemplo"),
    cliente: "52888999000150", servico: "Troca de compressor do chiller 2", valor: "7.400,00", cep: "69050010", numero: "2100",
  },
};

/** CPF fictício com os dois dígitos certos (o cadastro confere). */
export function cpfDeTeste(n) {
  const d = String(100000000 + n * 7919).slice(0, 9).split("").map(Number);
  for (const t of [10, 11]) { const s = d.reduce((a, x, i) => a + x * (t - i), 0); d.push(((s * 10) % 11) % 10); }
  return d.join("");
}
function equipe(n, dominio) {
  const nomes = ["Marcos Silva", "João Prado", "Diego Alves", "Tiago Rocha", "Renan Costa", "Bruno Melo", "Caio Nunes", "Davi Lopes", "Edu Ramos", "Fábio Pires", "Gil Moura", "Hugo Teles", "Igor Leal", "Jairo Pinto", "Kaio Serra"];
  return nomes.slice(0, n).map((nome, i) => ({ nome, cpf: cpfDeTeste(i + 1), telefone: `419988800${String(i + 1).padStart(2, "0")}`, email: `${nome.split(" ")[0].normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase()}@${dominio}` }));
}

const CEPS = process.env.ROBO_RECEITA ? JSON.parse(fs.readFileSync(process.env.ROBO_RECEITA, "utf8")).cep : {};

/** Segundos de uma pessoa para o passo (o que ela faz + a espera do sistema). */
export const segundosDaPessoa = (p) => p.teclas * TEMPO.tecla + p.cliques * TEMPO.clique + p.telas * TEMPO.tela + p.espera;
export const minutos = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")} s`;

const hojeBr = () => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());

class Pessoa {
  constructor(nav, base, o) { Object.assign(this, { nav, base, o }); this.passos = []; this.atual = null; this.travas = []; this.erros = new Set(); this.n = 0; }
  async sessao(largura, estado) {
    const cel = largura < 500;
    const ctx = await this.nav.newContext({ viewport: { width: largura, height: cel ? 844 : 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", ...(cel ? { isMobile: true, hasTouch: true } : {}), ...(estado ? { storageState: estado } : {}) });
    await ctx.grantPermissions(["camera", "geolocation", "notifications", "clipboard-read", "clipboard-write"]).catch(() => {});
    await ctx.setGeolocation({ latitude: -16.68, longitude: -49.25 });
    // O CEP é consultado pelo navegador: responde com as empresas fictícias (as mesmas do servidor), sem sair da máquina
    await ctx.route(/wa\.me|whatsapp\.com/, (r) => r.abort()); // o WhatsApp não é aberto de verdade
    await ctx.route(/viacep\.com\.br|brasilapi\.com\.br/, (r) => {
      const cep = r.request().url().match(/\d{8}/)?.[0];
      return r.fulfill({ json: CEPS[cep] ?? { erro: true }, headers: { "access-control-allow-origin": "*" } });
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(12_000);
    p.on("pageerror", (e) => this.erros.add(`${this.atual?.nome}: ${String(e.message).slice(0, 160)}`));
    p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("/api/")) this.erros.add(`${this.atual?.nome}: ${r.status()} ${r.url().replace(this.base, "")}`); });
    return p;
  }
  async passo(nome, fn) {
    this.atual = { nome, teclas: 0, cliques: 0, telas: 0, espera: 0, robo: 0, travas: [] };
    const t = Date.now();
    try { await fn(); } catch (e) { this.atual.falhou = String(e.message).split("\n")[0].slice(0, 200); await this.foto(this.p, "falhou").catch(() => {}); }
    this.atual.robo = (Date.now() - t) / 1000; this.atual.pessoa = segundosDaPessoa(this.atual);
    this.passos.push(this.atual);
    console.log(`${this.atual.falhou ? "✗" : "✓"} ${nome}: ${minutos(this.atual.pessoa)} · ${this.atual.telas} telas · ${this.atual.cliques} cliques · ${this.atual.teclas} teclas${this.atual.travas.length ? ` · travas: ${this.atual.travas.join(" | ")}` : ""}${this.atual.falhou ? ` · FALHOU: ${this.atual.falhou}` : ""}`);
    if (this.atual.falhou) throw new Error(`parou em "${nome}"`);
  }
  trava(texto) { this.atual.travas.push(texto); }
  async esperar(fn) { const t = Date.now(); const r = await fn(); this.atual.espera += (Date.now() - t) / 1000; return r; }
  async clicar(l) { this.atual.cliques++; await this.esperar(() => l.first().click()); }
  async digitar(l, texto) { this.atual.cliques++; this.atual.teclas += texto.length; await l.first().fill(texto); }
  async tela(p, nome, espera) { this.atual.telas++; if (espera) await this.esperar(() => espera.first().waitFor()); await p.waitForTimeout(700); await this.foto(p, nome); }
  /** Abrir uma tela pelo menu: um clique (dois no celular). O robô vai pelo endereço; a conta é a da pessoa. */
  async menu(p, rota, nome, espera) { this.atual.cliques += 1; await this.esperar(() => p.goto(this.base + rota, { waitUntil: "load" })); await this.tela(p, nome, espera); }
  async foto(p, nome) { if (!this.o.prints) return; await p.screenshot({ path: path.join(this.o.prints, `${this.o.empresa}-${String(++this.n).padStart(2, "0")}-${nome}-${p.viewportSize().width}.png`) }); }
  async tem(l, ms = 0) { if (ms) await l.first().waitFor({ timeout: ms }).catch(() => {}); return (await l.count()) > 0 && await l.first().isVisible(); }
}

async function guiaDoApp(e, p) {
  let n = 0;
  while (n++ < 14 && await p.locator("[data-guia-primeiro-acesso]").count()) {
    const g = p.locator("[data-guia-primeiro-acesso]");
    e.atual.telas++;
    if (n === 1) await e.foto(p, "app-guia");
    for (const c of await g.locator("input[type=checkbox]:not(:checked)").all()) { e.atual.cliques++; await c.check({ force: true }).catch(() => {}); }
    const c = p.locator("canvas").first();
    if (await c.count()) { const b = await c.boundingBox(); e.atual.cliques++; await p.mouse.move(b.x + 30, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 150, b.y + 70, { steps: 8 }); await p.mouse.up(); }
    const bs = await g.getByRole("button").allInnerTexts();
    const alvo = [/^Agora não/, /^Está tudo certo/, /^Permitir/, /^Confirmar/, /^Salvar/, /^Desenhar|^Assinar/, /^Continuar/].find((r) => bs.some((b) => r.test(b.trim())));
    if (!alvo) throw new Error(`guia do app sem saída: ${bs.join(" / ")}`);
    await e.clicar(g.getByRole("button", { name: alvo }));
    await p.waitForTimeout(1200);
  }
}

async function jornada(nav, base, o) {
  const d = EMPRESAS[o.empresa], e = new Pessoa(nav, base, o);
  const escritorio = o.largura, dlg = () => e.p.getByRole("dialog").last();
  e.p = await e.sessao(escritorio);
  let app, ordem, orcamento, conviteDoTecnico;

  await e.passo("Cadastro", async () => {
    const p = e.p;
    await e.esperar(() => p.goto(`${base}/teste-gratis`));
    await e.tela(p, "cadastro", p.locator("[data-cadastro-empresa]"));
    await e.digitar(p.locator("[data-campo-cnpj]"), d.cnpj);
    if (await e.tem(p.locator("[data-consultar-cnpj]"))) await e.clicar(p.locator("[data-consultar-cnpj]"));
    await p.waitForTimeout(1500);
    await e.digitar(p.locator("[data-campo-responsavel]"), d.responsavel);
    await e.digitar(p.locator("[data-campo-email-acesso]"), d.email);
    await e.clicar(p.locator("[data-aceite] input"));
    await p.waitForTimeout(2500); // o formulário recusa o que chega rápido demais (robô)
    await e.clicar(p.locator("[data-comecar-teste]"));
    await e.tela(p, "cadastro-enviado", p.locator("[data-cadastro-enviado]"));
    const link = await p.getAttribute("[data-link-de-teste]", "href");
    await e.esperar(() => p.goto(new URL(link, base).toString()));
    await e.tela(p, "criar-senha", p.locator("[data-confirmar-cadastro]"));
    for (const i of [0, 1]) await e.digitar(p.locator("input[type=password]").nth(i), SENHA);
    await e.clicar(p.locator("[data-criar-senha]"));
    await e.esperar(() => p.waitForURL(/configuracoes|dashboard|inicio/, { timeout: 60_000 }));
    await p.waitForTimeout(2500);
    await e.tela(p, "primeira-tela");
    if (/implantacao/.test(p.url())) e.trava(`a primeira tela é a Implantação, com ${await p.locator("[data-etapa]").count()} etapas`);
  });

  await e.passo("Dados da empresa", async () => {
    const p = e.p;
    await e.menu(p, "/configuracoes?aba=empresa&secao=empresa", "dados-da-empresa", p.locator('[name="cep"]'));
    if (await p.locator('[name="cep"]').first().inputValue()) return;
    if (await e.tem(p.locator("[data-buscar-cnpj]"))) {
      await e.clicar(p.locator("[data-buscar-cnpj]"));
      await e.esperar(() => p.waitForFunction(() => document.querySelector('[name="cep"]')?.value));
      await e.clicar(p.locator("[data-salvar-empresa]"));
      await p.waitForTimeout(1500);
      return;
    }
    e.trava("endereço vazio, embora a consulta do CNPJ já tenha trazido");
    await e.digitar(p.locator('[name="cep"]'), d.cep);
    await p.keyboard.press("Tab"); await p.waitForTimeout(1500);
    if (await e.tem(p.getByLabel(/^Número/))) await e.digitar(p.getByLabel(/^Número/), d.numero);
    await e.clicar(p.locator("[data-salvar-empresa]"));
    await p.waitForTimeout(1500);
  });

  if (d.usuario) await e.passo("Primeiro usuário e perfil", async () => {
    const p = e.p;
    await e.menu(p, "/configuracoes?secao=usuarios", "usuarios", p.locator("[data-busca]"));
    await e.clicar(p.getByRole("button", { name: "Novo usuário" }));
    await e.tela(p, "novo-usuario", p.getByRole("button", { name: /Criar e enviar convite/ }));
    await e.digitar(dlg().getByLabel(/^Nome/), d.usuario.nome);
    await e.digitar(dlg().getByLabel(/^E-mail/), d.usuario.email);
    await e.clicar(dlg().getByRole("button", { name: /Perfil de acesso/ }).or(dlg().getByRole("combobox", { name: /Perfil de acesso/ })));
    await e.clicar(p.getByRole("option", { name: d.usuario.perfil }));
    await e.clicar(p.getByRole("button", { name: /Criar e enviar convite/ }));
    await p.waitForTimeout(2500);
    await e.tela(p, "convite-do-usuario");
    if (await e.tem(p.locator("[data-acesso-email-falhou]"))) e.trava("o convite não sai por e-mail: o e-mail da empresa não está configurado");
  });

  await e.passo("Primeiro cliente e orçamento", async () => {
    const p = e.p;
    await e.menu(p, "/orcamentos/novo", "orcamento-novo", p.locator("[data-salvar-orcamento]"));
    if (await e.tem(p.getByText("Cadastrar agora"))) await e.clicar(p.getByText("Cadastrar agora"));
    else { await e.clicar(p.locator('[data-campo-cadastro="cliente"] input')); await e.clicar(p.locator("[data-novo-cliente]")); }
    const j = p.getByRole("dialog", { name: /Novo cliente/ }).last();
    await e.tela(p, "cliente-rapido", j);
    await e.digitar(j.getByPlaceholder(/Somente números|Opcional/), d.cliente);
    await e.clicar(j.getByRole("button", { name: "Consultar" }));
    await e.esperar(() => j.locator("[data-nota-consulta]").first().waitFor());
    await e.clicar(j.getByRole("button", { name: /^Salvar/ }));
    await e.esperar(() => j.waitFor({ state: "hidden" }));
    await p.waitForTimeout(1200);
    await e.clicar(p.getByRole("button", { name: "Linha em branco" }));
    await e.digitar(p.getByPlaceholder(/Descrição/).or(p.getByLabel("Descrição do item")), d.servico);
    await e.digitar(p.locator('input[data-campo="unitario"]'), d.valor);
    await p.keyboard.press("Tab");
    await e.foto(p, "orcamento-preenchido");
    await e.clicar(p.locator("[data-salvar-orcamento]"));
    await e.esperar(() => p.waitForURL(/orcamentos\/(?!novo)[a-z0-9]+/));
    orcamento = p.url().match(/orcamentos\/([a-z0-9]+)/)[1];
    await p.waitForTimeout(1500);
    await e.tela(p, "orcamento-salvo");
  });

  await e.passo("Aprovação do orçamento", async () => {
    const p = e.p;
    const direto = p.locator("[data-registrar-aprovacao]:visible");
    if (await e.tem(direto)) await e.clicar(direto);
    else {
      e.trava("a tela não diz o próximo passo: aprovar está em Mais opções");
      await e.clicar(p.locator("[data-mais-acoes]"));
      await e.clicar(p.getByRole("menuitem", { name: "Cliente aprovou" }));
    }
    await e.tela(p, "aprovar", p.locator("[data-confirmar-aprovacao]"));
    await e.digitar(p.getByLabel(/Quem aprovou/), "Marta");
    await e.clicar(p.locator('[data-canal]:has-text("WhatsApp")'));
    await e.clicar(p.locator("[data-confirmar-aprovacao]"));
    await e.esperar(() => p.locator("[data-confirmar-aprovacao]").waitFor({ state: "hidden" }));
    await p.waitForTimeout(2000);
    await e.tela(p, "aprovado");
  });

  const cadastrarTecnico = async (t, primeiro) => {
    const p = e.p;
    await e.menu(p, d.sozinho && primeiro && o.fase !== "antes" ? "/colaboradores/novo?eu=1" : "/colaboradores/novo", primeiro ? "tecnico-novo" : "tecnico-outro", p.locator('[name="nome"]'));
    const campo = async (n, v) => { const c = p.locator(`[name="${n}"]`).first(); if (!(await c.inputValue())) await e.digitar(c, v); };
    await campo("nome", t.nome); await campo("cpf", t.cpf); await campo("telefone", t.telefone);
    if (d.sozinho && !(await p.locator('[name="email"]').first().inputValue())) e.trava("quem trabalha sozinho não sabe que o e-mail do cadastro tem de ser o mesmo do login");
    await campo("email", t.email);
    await e.clicar(p.locator('button[data-aba]:has-text("Acesso ao app")'));
    await e.clicar(p.locator("[data-cadastrar-e-liberar]"));
    await e.esperar(() => p.waitForURL(/colaboradores\/(?!novo)/));
    await p.waitForTimeout(1500);
    if (primeiro) await e.tela(p, "tecnico-acesso"); else e.atual.telas++;
    if (d.sozinho) return null;
    if (await e.tem(p.locator("[data-acesso-convidar]"), 3000)) { await e.clicar(p.locator("[data-acesso-convidar]")); await p.waitForTimeout(1800); }
    if (!(await e.tem(p.locator("[data-acesso-link]")))) await e.clicar(p.locator("[data-acesso-copiar]"));
    await e.esperar(() => p.locator("[data-acesso-link]").first().waitFor());
    if (primeiro) await e.foto(p, "tecnico-convite");
    return p.locator("[data-acesso-link]").first().inputValue();
  };

  await e.passo(d.sozinho ? "Cadastro de quem atende (a própria pessoa)" : "Primeiro técnico", async () => { conviteDoTecnico = await cadastrarTecnico(d.tecnicos[0], true); });

  await e.passo("Primeira OS: agendar", async () => {
    const p = e.p;
    await e.menu(p, `/orcamentos/${orcamento}`, "orcamento-aprovado");
    // Os ids têm 20 letras ou mais: "/ordens/prazos" e os outros endereços do menu não entram
    const daOs = async () => (await p.locator('a[href*="/ordens/"]').evaluateAll((as) => as.map((x) => x.getAttribute("href").match(/ordens\/([a-z0-9]{20,})/)?.[1]).filter(Boolean)))[0];
    ordem = await daOs();
    if (!ordem) { await e.clicar(p.locator('[data-aba]:has-text("Ordem de serviço")')); await p.waitForTimeout(800); ordem = await daOs(); }
    await e.menu(p, `/ordens/${ordem}`, "os");
    await e.clicar(p.getByRole("button", { name: /Agendar visita/ }));
    await e.tela(p, "os-agendar", p.locator("[data-salvar-atividade]"));
    if (!(await p.locator("[data-input-data]").first().inputValue())) await e.digitar(p.locator("[data-input-data]"), hojeBr());
    if (!(await p.locator("[data-input-hora]").first().inputValue())) await e.digitar(p.locator("[data-input-hora]"), "08:00");
    await p.keyboard.press("Tab");
    const quem = p.getByRole("button", { name: /Quem executa/ }).or(p.getByRole("combobox", { name: /Quem executa/ })).first();
    if (!(await p.locator("[data-seletor-tecnicos]").first().innerText().catch(() => quem.innerText())).includes(d.tecnicos[0].nome.split(" ")[0])) {
      await e.clicar(quem);
      await e.clicar(p.getByRole("option", { name: new RegExp(d.tecnicos[0].nome) }));
    }
    await e.clicar(p.locator("[data-salvar-atividade]"));
    await e.esperar(() => p.locator("[data-salvar-atividade]").waitFor({ state: "hidden" }));
    await p.waitForTimeout(1200);
    await e.tela(p, "os-agendada");
  });

  await e.passo("Técnico entra no app", async () => {
    app = await e.sessao(FOTOS_CELULAR, d.sozinho ? await e.p.context().storageState({ indexedDB: true }) : undefined);
    if (conviteDoTecnico) {
      await e.esperar(() => app.goto(new URL(new URL(conviteDoTecnico).pathname + new URL(conviteDoTecnico).search, base).toString()));
      await e.tela(app, "app-convite", app.locator("input[type=password]"));
      for (const c of await app.locator("input[type=password]").all()) await e.digitar(c, SENHA);
      await e.clicar(app.getByRole("button", { name: /Criar|Salvar|Entrar|Definir/ }));
      await e.esperar(() => app.waitForURL(/tecnico|login/, { timeout: 40_000 }));
      await app.waitForTimeout(2000);
      if (/login/.test(app.url())) {
        await e.digitar(app.locator('input[type="email"]'), d.tecnicos[0].email); await e.digitar(app.locator("input[type=password]"), SENHA);
        await e.clicar(app.getByRole("button", { name: /Entrar/ })); await e.esperar(() => app.waitForURL(/tecnico/));
      }
    } else await e.esperar(() => app.goto(`${base}/tecnico`));
    await app.waitForTimeout(2000);
    await guiaDoApp(e, app);
    await e.tela(app, "app-meu-dia", app.locator("[data-corpo-cartao]"));
  });

  await e.passo("Técnico atende e conclui a OS", async () => {
    await e.clicar(app.locator("[data-cheguei]"));
    await app.waitForTimeout(2000);
    if (!(await e.tem(app.locator("[data-concluir-atividade]"), 2500))) await e.clicar(app.locator("[data-corpo-cartao]"));
    await e.tela(app, "app-atendimento", app.locator("[data-concluir-atividade]"));
    await e.clicar(app.locator("[data-concluir-atividade]"));
    await e.tela(app, "app-concluir", app.locator("[data-confirmar-conclusao]"));
    await e.clicar(app.locator("[data-confirmar-conclusao]"));
    if (await e.tem(app.locator("[data-concluir-menos]"), 2500)) { e.trava("o app pergunta de equipamentos previstos que ninguém cadastrou"); await e.clicar(app.locator("[data-concluir-menos]")); }
    await app.waitForTimeout(3000);
    await e.tela(app, "app-concluida");
  });

  await e.passo("Relatório do cliente", async () => {
    const p = e.p;
    await e.menu(p, `/ordens/${ordem}`, "os-concluida", p.locator("[data-aba-os]"));
    await e.clicar(p.getByRole("button", { name: "Compartilhar" }));
    await p.waitForTimeout(1500);
    await e.tela(p, "os-compartilhar");
    const link = await p.locator('input[readonly][value*="/r/"], input[readonly][value*="/relatorio"], a[href*="/r/"], a[href*="/relatorio"]').first();
    if (await link.count()) { const u = (await link.getAttribute("href")) ?? (await link.inputValue()); e.relatorio = u; }
  });

  await e.passo("Cobrança", async () => {
    const p = e.p;
    await e.menu(p, `/ordens/${ordem}`, "os-cobrar", p.locator("[data-aba-os]"));
    const conferir = p.getByRole("button", { name: /Conferir e faturar/ });
    if (await e.tem(conferir)) {
      await e.clicar(conferir); await p.waitForTimeout(1200);
      await e.clicar(p.getByRole("button", { name: /Aprovar e faturar/ })); await p.waitForTimeout(700);
      await e.clicar(p.getByRole("button", { name: "Aprovar e faturar", exact: true }));
      await e.esperar(() => p.waitForURL(/faturas\//)); await p.waitForTimeout(1500);
      await e.tela(p, "fatura-apos-conferir");
      if (await e.tem(p.getByText(/Antes de emitir, falta corrigir/))) { e.trava("cobrar abre a emissão da nota, com pendências que ninguém explicou"); await p.keyboard.press("Escape"); e.atual.cliques++; }
    }
    else {
      // Já faturado na aprovação do orçamento: a cobrança está na aba Cobrança da OS, e dali abre a fatura
      await e.clicar(p.locator('[data-aba-os="cobranca"]:visible, [data-aba-os]:has-text("Cobrança"):visible')); await p.waitForTimeout(1200);
      await e.tela(p, "os-aba-cobranca");
      await e.clicar(p.locator('a[href*="/financeiro/faturas/"]:visible'));
      await e.esperar(() => p.waitForURL(/faturas\//));
      await e.tela(p, "fatura");
    }
    await p.goto(p.url().replace(/\?.*/, "")); await p.waitForTimeout(1200);
    await e.clicar(p.getByRole("button", { name: /Mais opções/ }));
    await p.waitForTimeout(600);
    await e.foto(p, "fatura-acoes");
    e.acoesDaFatura = await p.getByRole("menuitem").allInnerTexts();
  });

  // Envio: a prévia da mensagem sai com a forma de pagar. Sem a chave PIX, a tela avisa e leva ao campo
  await e.passo("Envio da cobrança", async () => {
    const p = e.p;
    const previa = async (nome) => {
      await e.menu(p, "/financeiro/contas-receber", nome);
      const verTudo = p.locator("[data-ver-todo-periodo]:visible");
      if (await e.tem(verTudo, 1500)) await e.clicar(verTudo);
      const cartao = p.locator("[data-cartao-conta]:visible");
      const linha = (await e.tem(cartao, 1500)) ? cartao : p.locator("tr:visible").filter({ has: p.locator("[data-abrir-detalhes]") });
      await e.clicar(linha.first().getByRole("button", { name: /Ações|Mais/ }));
      await e.clicar(p.getByRole("menuitem", { name: /Enviar cobrança por WhatsApp/ }));
      await p.waitForTimeout(500);
    };
    await previa("cobranca-lista");
    await e.foto(p, "cobranca-previa");
    const semPagar = p.locator("[data-sem-forma-de-pagar] a:visible");
    if (await e.tem(semPagar, 1500)) {
      await e.clicar(semPagar);
      const pix = p.getByLabel("Chave PIX");
      await pix.waitFor(); await p.waitForTimeout(900);
      if (!(await pix.evaluate((x) => x === document.activeElement))) e.trava("o aviso não leva ao campo da chave PIX");
      await e.tela(p, "chave-pix", pix);
      await e.digitar(pix, d.cnpj);
      await e.clicar(p.locator("[data-salvar-empresa]")); await p.waitForTimeout(1500);
      await previa("cobranca-lista-2");
      await e.foto(p, "cobranca-previa-com-pix");
    }
    if (!/PIX: \S+/.test(await dlg().innerText())) e.trava("a cobrança sai sem dizer como pagar");
    const gravou = p.waitForResponse((r) => /\/notificar$/.test(r.url()) && r.ok(), { timeout: 12000 });
    await e.clicar(p.getByRole("button", { name: /Abrir WhatsApp/ }));
    await gravou;
  });
  await e.passo("Baixa do recebimento", async () => {
    const p = e.p;
    await e.menu(p, "/financeiro/contas-receber", "contas-a-receber");
    if (!(await e.tem(p.locator("[data-abrir-detalhes]:visible, [data-cartao-conta]:visible"), 1500))) {
      if (!(await e.tem(p.locator("[data-noutro-periodo]:visible")))) e.trava("Contas a receber mostra o mês vazio: a conta criada vence no mês seguinte");
      await e.clicar(p.locator("[data-ver-todo-periodo]:visible"));
    }
    // No celular a lista é de cartões, e a baixa está nas ações do cartão
    const cartao = p.locator("[data-cartao-conta]:visible");
    if (await e.tem(cartao, 1500)) {
      await e.clicar(cartao.getByRole("button", { name: /Ações|Mais/ }));
      await e.clicar(p.getByRole("menuitem", { name: /Informar recebimento/ }));
    } else {
      await e.clicar(p.locator("[data-abrir-detalhes]:visible"));
      await e.clicar(p.locator("[data-detalhes-receber]:visible"));
    }
    await e.tela(p, "baixa", p.locator("[data-confirmar-informar]"));
    if (!(await p.locator("[name=contaBancariaId]").first().innerText().catch(() => "")).match(/Caixa|Banco|Conta /)) {
      e.trava("a baixa pede uma conta financeira, e não há nenhuma");
      await e.clicar(p.locator("[name=contaBancariaId]")); await e.clicar(p.getByText("Nova conta financeira").last());
      await e.tela(p, "conta-financeira", p.locator("[data-continuar]"));
      e.atual.cliques++; await p.locator("input[value=CAIXINHA]").check({ force: true });
      await e.clicar(p.locator("[data-continuar]")); await p.waitForTimeout(500);
      await e.digitar(dlg().locator("input[data-campo]"), "Caixa"); await e.clicar(p.locator("[data-continuar]")); await p.waitForTimeout(500);
      e.atual.teclas += 4; e.atual.cliques++; await dlg().locator("[data-input-dinheiro]").first().pressSequentially("0,00");
      if (await e.tem(p.locator("[data-continuar]"))) await e.clicar(p.locator("[data-continuar]"));
      await e.clicar(p.locator("[data-salvar-conta]")); await p.waitForTimeout(1800);
    }
    await e.clicar(p.locator("[data-confirmar-informar]"));
    await e.esperar(() => p.locator("[data-confirmar-informar]").waitFor({ state: "hidden" }));
    await p.waitForTimeout(1500);
    await e.tela(p, "recebido");
    if (await e.tem(p.getByText("Escolha a categoria"))) e.trava("a receita fica sem categoria e não entra certa no DRE");
  });

  await e.passo("Primeiro relatório", async () => {
    await e.menu(e.p, "/financeiro/fluxo-caixa", "fluxo-de-caixa", e.p.getByRole("heading", { name: /Fluxo de caixa/ }));
    await e.menu(e.p, "/dashboard", "inicio-no-fim");
  });

  const principal = e.passos.length;
  if (!d.sozinho && !o.curto) await e.passo(`Resto da equipe (${d.tecnicos.length - 1} técnicos)`, async () => { for (const t of d.tecnicos.slice(1)) await cadastrarTecnico(t, false); });
  return { e, d, principal };
}

function opcoes(argv) {
  const o = { empresa: "mei", largura: 1440, fase: "antes" };
  for (let i = 0; i < argv.length; i++) {
    const v = () => argv[++i];
    if (argv[i] === "--empresa") o.empresa = v();
    else if (argv[i] === "--prints") { o.prints = path.resolve(v()); fs.mkdirSync(o.prints, { recursive: true }); }
    else if (argv[i] === "--largura") o.largura = Number(v());
    else if (argv[i] === "--fase") o.fase = v();
    else if (argv[i] === "--saida") o.saida = path.resolve(v());
    else if (argv[i] === "--curto") o.curto = true;
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
  exigirEnderecoDeTeste(base);
  const { chromium } = await carregarPlaywright();
  const nav = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  try {
    const { e, d, principal } = await jornada(nav, base, o);
    const soma = (ps, k) => ps.reduce((a, p) => a + p[k], 0), ate = e.passos.slice(0, principal);
    const r = { empresa: o.empresa, nome: d.nome, fase: o.fase, largura: o.largura, segundos: soma(ate, "pessoa"), telas: soma(ate, "telas"), cliques: soma(ate, "cliques"), teclas: soma(ate, "teclas"), acoesDaFatura: e.acoesDaFatura, relatorio: e.relatorio, erros: [...e.erros], passos: e.passos };
    console.log(`\n${d.nome}: ${minutos(r.segundos)} até o primeiro relatório · ${r.telas} telas · ${r.cliques} cliques · ${r.teclas} teclas`);
    console.log("ações da fatura:", r.acoesDaFatura, "relatório:", r.relatorio, "\nerros:", r.erros);
    if (o.saida) fs.writeFileSync(o.saida, JSON.stringify(r, null, 2));
  } finally { await nav.close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
