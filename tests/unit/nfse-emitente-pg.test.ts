/**
 * NFS-e PR1 — rotas reais com o Prisma num PostgreSQL real e o PlugNotas FALSO (fetch):
 *  - GET mostra "não configurado" em homologação; só com Financeiro › Fiscal (403 sem);
 *  - salvar sem tudo = PENDENTE com a lista do que falta, sem chamar o PlugNotas;
 *  - certificado com senha errada / vencido / de outro CNPJ / formato errado: recusado e nada gravado;
 *  - completo: POST /certificado (arquivo + senha) → GET /empresa (404) → POST /empresa; ATIVO; no
 *    banco só referência + validade (nem senha nem arquivo), e nada disso no log nem na resposta;
 *  - salvar de novo: PATCH (sem reenviar o certificado); erro do PlugNotas: dados ficam, status ERRO;
 *  - Testar conexão: OK / emitente sumiu / certificado vencido lá; produção bloqueada sem token próprio;
 *    trocar de ambiente exige reenviar o certificado; cada empresa é um emitente separado;
 *  - município pelo endereço (ViaCEP), item de Configurações e a página com a permissão;
 *  - autenticação da prefeitura: vai em nfse.config.prefeitura, fica só cifrada (AES-256-GCM), é
 *    reenviada nas edições, nunca volta na resposta/log/erro; só senha; chave trocada; remover.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/nfse-emitente-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { gerarPfx } from "./helpers/pfx";
import { criarPlugNotasFalso, PRODUCAO, SANDBOX } from "./helpers/plugnotas-falso";
import { criptografar, descriptografar } from "@/lib/crypto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_emitente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SENHA = "Senha-Do-Certificado-123";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/financeiro/fiscal", useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
}));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (permissoes: Permissoes = FISCAL, id = "uFin", empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, empresaNome: "Clima Total", role, permissoes } };
};

const plug = criarPlugNotasFalso();

async function chamar(rota: string, metodo: string, corpo?: FormData) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, body: corpo });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  const texto = await res.text();
  return { status: res.status, texto, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}
const CAMPOS = {
  inscricaoMunicipal: "1234567-8", regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: "", incentivoFiscal: "false", incentivadorCultural: "false",
  ambiente: "HOMOLOGACAO", codigoMunicipio: "3550308", municipioNome: "São Paulo", municipioUf: "SP",
};
function formulario(campos: Partial<Record<keyof typeof CAMPOS | "prefeituraLogin" | "prefeituraSenha" | "prefeituraRemover", string>> = {}, cert?: { arquivo?: Buffer; nome?: string; senha?: string }) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...CAMPOS, ...campos })) f.append(k, v);
  if (cert) {
    f.append("certificado", new Blob([new Uint8Array(cert.arquivo ?? gerarPfx({ senha: SENHA }))]), cert.nome ?? "clima.pfx");
    f.append("senha", cert.senha ?? SENHA);
  }
  return f;
}
const salvar = (campos?: Parameters<typeof formulario>[0], cert?: Parameters<typeof formulario>[1]) => chamar("fiscal/emitente", "POST", formulario(campos, cert));
const testar = () => chamar("fiscal/emitente/testar", "POST");

describe.skipIf(!URL_PG)("NFS-e: dados fiscais e emitente no PlugNotas (PostgreSQL real + PlugNotas falso)", () => {
  let prisma: any;
  const fiscal = (empresaId = "e1") => prisma.empresaFiscal.findUnique({ where: { empresaId } });
  const logs: unknown[][] = [];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["fiscal/emitente", "fiscal/emitente/testar", "fiscal/municipio"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Refrigeração Ltda", nomeFantasia: "Clima Total", cnpj: "12345678000190", email: "fiscal@ct.com.br", telefone: "(11) 3333-4444",
        endereco: "Rua das Flores", numero: "100", bairro: "Centro", cidade: "São Paulo", estado: "SP", cep: "01001-000" },
      { id: "e2", nome: "Outra Empresa Ltda", cnpj: "98765432000110", email: "o@x.com", endereco: "Av. B", numero: "5", bairro: "Bela Vista", cidade: "Campinas", estado: "SP", cep: "13010-000" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uFin", empresaId: "e1", nome: "Fátima", email: "f@x.com", senha: "x" },
      { id: "uOutra", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => {
    // o PlugNotas falso guarda emitentes/certificados entre os testes (como o de verdade); zera só as chamadas e as falhas
    plug.estado.chamadas = []; plug.estado.falhas = {}; plug.estado.viacep = {};
    plug.instalar(); logar();
    logs.length = 0;
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a); });
  });
  afterEach(() => {
    // nenhum log com a senha ou o token (em nenhum teste)
    const tudo = JSON.stringify(logs);
    expect(tudo).not.toContain(SENHA);
    expect(tudo).not.toContain("token-sandbox");
    vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  it("GET: não configurado, em homologação por padrão; sem Financeiro › Fiscal = 403 (GET, POST, testar, município)", async () => {
    const r = await chamar("fiscal/emitente", "GET");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      status: "NAO_CONFIGURADO", statusLabel: "Não configurado", emitente: null, certificado: null,
      dados: { ambiente: "HOMOLOGACAO", regimeTributario: null, inscricaoMunicipal: "" },
      ambientesDisponiveis: { HOMOLOGACAO: true, PRODUCAO: false },
    });
    expect(r.json.pendencias).toContain("Certificado digital A1 (.pfx) e a senha");
    logar(montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fluxoCaixa"], configuracoes: ["visualizar", "gerenciar"] }));
    for (const [rota, m] of [["fiscal/emitente", "GET"], ["fiscal/emitente", "POST"], ["fiscal/emitente/testar", "POST"], ["fiscal/municipio", "GET"]] as const) {
      expect((await chamar(rota, m, m === "POST" && rota === "fiscal/emitente" ? formulario() : undefined)).status).toBe(403);
    }
    expect(await fiscal()).toBeNull();
    expect(plug.estado.chamadas).toEqual([]);
  });

  it("salvar sem certificado: grava os dados (e a IM na empresa), fica PENDENTE e não chama o PlugNotas", async () => {
    const r = await salvar({ inscricaoMunicipal: " 1234567-8 " });
    expect([r.status, r.json.sincronizado, r.json.pendencias]).toEqual([200, false, ["Certificado digital A1 (.pfx) e a senha"]]);
    expect(r.json.emitente).toMatchObject({ status: "PENDENTE", dados: { regimeTributario: "SIMPLES_NACIONAL", codigoMunicipio: "3550308", inscricaoMunicipal: "1234567-8" } });
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).inscricaoMunicipal).toBe("1234567-8");
    expect(await fiscal()).toMatchObject({ status: "PENDENTE", ambiente: "HOMOLOGACAO", municipioUf: "SP", atualizadoPorId: "uFin", certificadoId: null });
    expect(plug.estado.chamadas).toEqual([]);
    // Testar conexão com os dados salvos mas sem emitente lá ainda: orienta, não chama o PlugNotas
    const t = await testar();
    expect([t.status, t.json.erro]).toEqual([400, "Salve os dados fiscais e o certificado primeiro: a empresa ainda não foi cadastrada no emissor de NFS-e."]);
    // MEI não tem regime especial (o MEI já é o especial 5): o que viesse no campo é descartado
    await salvar({ regimeTributario: "MEI", regimeEspecial: "ESTIMATIVA" });
    expect(await fiscal()).toMatchObject({ regimeTributario: "MEI", regimeEspecial: null });
    // o servidor também apara a IM (quem chama sem passar pela rota)
    const { salvarEmitente } = await import("@/lib/nfse/emitente-server");
    await salvarEmitente({ empresaId: "e1", usuarioId: "uFin", inscricaoMunicipal: "  777  ", dados: {
      regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: null, incentivoFiscal: false, incentivadorCultural: false,
      ambiente: "HOMOLOGACAO", codigoMunicipio: "3550308", municipioNome: "São Paulo", municipioUf: "SP",
    } });
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).inscricaoMunicipal).toBe("777");
    expect(plug.estado.chamadas).toEqual([]);
    await salvar({ inscricaoMunicipal: "1234567-8" });
  });

  it("validação dos campos: IBGE com 7 dígitos, UF, regime e ambiente válidos", async () => {
    expect(await salvar({ codigoMunicipio: "35503" })).toMatchObject({ status: 400, json: { erro: "O código IBGE do município tem 7 dígitos." } });
    expect(await salvar({ municipioUf: "S1" })).toMatchObject({ status: 400, json: { erro: "UF inválida. Escolha outra." } });
    expect((await salvar({ regimeTributario: "OUTRO" })).status).toBe(400);
    expect((await salvar({ ambiente: "TESTE" })).status).toBe(400);
    expect((await salvar({ inscricaoMunicipal: "9".repeat(31) })).json.erro).toBe("Inscrição municipal longa demais.");
    expect((await chamar("fiscal/emitente", "POST")).json.erro).toBe("Envie o formulário dos dados fiscais.");
  });

  it("certificado recusado aqui (senha, vencido, ainda não vale, outro CNPJ, formato, sem senha): nada muda no banco nem no PlugNotas", async () => {
    const antes = await fiscal();
    const casos: [Parameters<typeof formulario>[1], string][] = [
      [{ senha: "senha-errada" }, "Senha do certificado incorreta."],
      [{ arquivo: gerarPfx({ senha: SENHA, de: new Date("2024-01-01"), ate: new Date("2025-01-01T12:00:00Z") }) }, "Certificado vencido em 01/01/2025: renove o A1 e envie o novo."],
      [{ arquivo: gerarPfx({ senha: SENHA, de: new Date(Date.now() + 5 * 86_400_000) }) }, "Este certificado só passa a valer em"],
      [{ arquivo: gerarPfx({ senha: SENHA, cn: "OUTRA EMPRESA:98765432000110" }) }, "O certificado é do CNPJ 98.765.432/0001-10, mas a empresa é 12.345.678/0001-90. Envie o certificado desta empresa."],
      [{ nome: "certificado.cer" }, "Envie o certificado A1 no formato .pfx ou .p12."],
      [{ senha: "" }, "Informe a senha do certificado."],
      [{ arquivo: Buffer.from("lixo") }, "Arquivo inválido: envie o certificado A1 no formato .pfx ou .p12."],
    ];
    for (const [cert, msg] of casos) {
      const r = await salvar({ regimeTributario: "LUCRO_REAL" }, cert);
      expect(r.status).toBe(400);
      expect(r.json.erro).toContain(msg);
      expect(r.texto).not.toContain(SENHA);
    }
    expect(await fiscal()).toEqual(antes);
    expect(plug.estado.chamadas).toEqual([]);
    expect((await salvar({}, { arquivo: Buffer.alloc(100 * 1024 + 1, 1) })).json.erro).toBe("Arquivo grande demais para um certificado A1 (.pfx).");
    // o limite vale já na entrada, antes de qualquer outra conferência (mesmo sem a senha)
    expect((await salvar({}, { arquivo: Buffer.alloc(100 * 1024 + 1, 1), senha: "" })).json.erro).toBe("Arquivo grande demais para um certificado A1 (.pfx).");
  });

  it("completo: envia certificado, cadastra o emitente (POST) e fica ATIVO; banco/resposta/log sem senha nem arquivo", async () => {
    const r = await salvar({}, {});
    expect([r.status, r.json.sincronizado, r.json.mensagem]).toEqual([200, true, "Empresa cadastrada no emissor de NFS-e (homologação (testes))."]);
    expect(plug.rotas()).toEqual(["POST /certificado", "GET /empresa/12345678000190", "POST /empresa"]);
    const [cert, , emp] = plug.estado.chamadas;
    expect(cert).toMatchObject({ base: SANDBOX, token: "token-sandbox", form: { campos: { senha: SENHA }, arquivo: { nome: "clima.pfx" } } });
    expect(emp.json).toMatchObject({
      cpfCnpj: "12345678000190", inscricaoMunicipal: "12345678", razaoSocial: "Clima Total Refrigeração Ltda", certificado: "cert-1",
      simplesNacional: true, regimeTributario: 1, endereco: { codigoCidade: "3550308", estado: "SP", cep: "01001000" }, nfse: { config: { producao: false } },
    });
    const f = await fiscal();
    expect(f).toMatchObject({
      status: "ATIVO", ultimoErro: null, certificadoId: "cert-1", certificadoTitular: "CLIMA TOTAL REFRIGERACAO LTDA", certificadoCnpj: "12345678000190",
      emitenteCnpj: "12345678000190", emitenteAmbiente: "HOMOLOGACAO",
    });
    expect(f.certificadoValidoAte).toBeInstanceOf(Date);
    expect(f.certificadoEnviadoEm).toBeInstanceOf(Date);
    const linhaInteira = JSON.stringify(await prisma.$queryRawUnsafe(`SELECT * FROM empresa_fiscal`)) + JSON.stringify(await prisma.$queryRawUnsafe(`SELECT * FROM empresas`));
    expect(linhaInteira).not.toContain(SENHA);
    expect(linhaInteira).not.toMatch(/MII|pkcs/i);
    expect(r.texto).not.toContain(SENHA);
    expect(r.json.emitente).toMatchObject({ status: "ATIVO", emitente: { cnpj: "12345678000190", ambiente: "HOMOLOGACAO" }, certificado: { titular: "CLIMA TOTAL REFRIGERACAO LTDA", vencido: false }, pendencias: [] });
  });

  it("salvar de novo sem certificado: atualiza (PATCH) usando o certificado que já está lá", async () => {
    const r = await salvar({ regimeTributario: "LUCRO_PRESUMIDO", incentivoFiscal: "true" });
    expect([r.status, r.json.mensagem]).toEqual([200, "Empresa atualizada no emissor de NFS-e (homologação (testes))."]);
    expect(plug.rotas()).toEqual(["GET /empresa/12345678000190", "PATCH /empresa/12345678000190"]);
    expect(plug.estado.chamadas[1].json).toMatchObject({ certificado: "cert-1", simplesNacional: false, regimeTributario: 3, incentivoFiscal: true });
  });

  it("303: o regime mudado em Dados da empresa é o mesmo dos Dados fiscais, vai ao emissor e não mexe no resto", async () => {
    const EMPRESA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
    const TUDO = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar", "fiscal"] });
    const [{ PUT }, { esquecerModulos }] = await Promise.all([import("@/app/api/empresa/route"), import("@/lib/modulos/servidor")]);
    const gravar = async (corpo: object) => { const r = await PUT(new NextRequest("http://localhost/api/empresa", { method: "PUT", body: JSON.stringify(corpo) })); return { status: r.status, json: await r.json() }; };
    const { atualizadoEm: _a, emitenteSincronizadoEm: _s, ...antes } = await fiscal();
    // Sem Financeiro › Fiscal: recusa inteira, nada gravado; sem mandar o regime, o cadastro salva
    logar(EMPRESA);
    expect((await gravar({ nomeFantasia: "Outro nome", regimeTributario: "MEI" })).status).toBe(403);
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).nomeFantasia).toBe("Clima Total");
    expect((await gravar({ nomeFantasia: "Clima Total" })).status).toBe(200);
    // Módulo NFS-e desligado: recusa como nos Dados fiscais
    logar(TUDO);
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "fiscal", ativo: false } });
    esquecerModulos();
    expect((await gravar({ regimeTributario: "MEI" })).status).toBe(403);
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } });
    esquecerModulos();
    expect((await gravar({ regimeTributario: "OUTRO" })).status).toBe(400);
    expect(await fiscal()).toMatchObject({ regimeTributario: "LUCRO_PRESUMIDO" });
    expect(plug.estado.chamadas).toEqual([]);
    // Com permissão: um dado só, o emissor recebe, e o que mais há nos Dados fiscais fica igual
    const ok = await gravar({ regimeTributario: "MEI" });
    expect([ok.status, ok.json.avisoRegime]).toEqual([200, undefined]);
    expect(await fiscal()).toMatchObject({ ...antes, regimeTributario: "MEI", regimeEspecial: null, atualizadoPorId: "uFin" });
    expect((await chamar("fiscal/emitente", "GET")).json.dados).toMatchObject({ regimeTributario: "MEI", inscricaoMunicipal: "1234567-8", incentivoFiscal: true });
    expect(plug.rotas()).toEqual(["GET /empresa/12345678000190", "PATCH /empresa/12345678000190"]);
    expect(await prisma.empresaFiscal.count({ where: { empresaId: "e2" } })).toBe(0);
    // Igual ao gravado: não chama o emissor de novo
    await gravar({ regimeTributario: "MEI" });
    expect(plug.rotas()).toHaveLength(2);
    // Emissor fora do ar: o cadastro e o regime ficam gravados e o aviso volta
    plug.estado.falhas["GET /empresa*"] = { status: 503, corpo: null };
    const falha = await gravar({ regimeTributario: "LUCRO_PRESUMIDO" });
    expect([falha.status, falha.json.avisoRegime]).toEqual([200, expect.stringContaining("Dados salvos. O emissor de NFS-e não recebeu o regime:")]);
    expect(await fiscal()).toMatchObject({ regimeTributario: "LUCRO_PRESUMIDO", status: "ERRO" });
    // Volta ao estado do teste anterior
    plug.estado.falhas = {}; logar();
    await salvar({ regimeTributario: "LUCRO_PRESUMIDO", incentivoFiscal: "true" });
  });

  it("autenticação da prefeitura: nfse.config.prefeitura, só cifrada no banco, reenviada nas edições, nunca volta; só senha; chave trocada; remover", async () => {
    const chaveOriginal = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = "chave-de-teste-da-prefeitura-0123456789";
    const PREF = "Pref#Chave-2026";
    plug.estado.exigirPrefeitura = true;
    // sem credencial, o município exige: o detalhe do campo aparece (#91)
    let r = await salvar({});
    expect([r.status, r.json.erro]).toEqual([502, "Falha na validação do JSON de Empresa. Campos: nfse.config.prefeitura (Preenchimento obrigatório)."]);
    expect(r.json.emitente.prefeitura).toBeNull();
    // login + senha: vão ao PlugNotas (login aparado), ficam SÓ cifrados, não voltam
    r = await salvar({ prefeituraLogin: "  clima.total  ", prefeituraSenha: PREF });
    expect([r.status, r.json.sincronizado]).toEqual([200, true]);
    expect(plug.estado.chamadas.at(-1)!).toMatchObject({ metodo: "PATCH", json: { nfse: { config: { producao: false, email: { envio: false }, prefeitura: { login: "clima.total", senha: PREF } } } } });
    let f = await fiscal();
    expect(f.prefeituraCripto).toMatch(/^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    expect(descriptografar(f.prefeituraCripto)).toBe(JSON.stringify({ login: "clima.total", senha: PREF }));
    const linha = JSON.stringify(await prisma.$queryRawUnsafe(`SELECT * FROM empresa_fiscal`));
    expect(linha).not.toContain(PREF);
    expect(linha).not.toContain("clima.total");
    expect(r.texto).not.toContain(PREF);
    expect(r.texto).not.toContain("clima.total");
    expect(r.json.emitente.prefeitura).toEqual({ temLogin: true, temSenha: true, ilegivel: false, atualizadaEm: f.prefeituraAtualizadaEm.toISOString() });
    expect((await chamar("fiscal/emitente", "GET")).texto).not.toContain(PREF);
    // edição sem digitar de novo: a guardada é reenviada (o PATCH manda o nfse.config inteiro)
    r = await salvar({ regimeTributario: "LUCRO_PRESUMIDO" });
    expect(r.json.sincronizado).toBe(true);
    expect(plug.estado.chamadas.at(-1)!.json.nfse.config.prefeitura).toEqual({ login: "clima.total", senha: PREF });
    expect((await fiscal()).prefeituraCripto).toBe(f.prefeituraCripto); // não regravou
    // só a senha (municípios sem login): substitui a guardada inteira
    r = await salvar({ prefeituraSenha: "So-Chave-99" });
    expect(plug.estado.chamadas.at(-1)!.json.nfse.config.prefeitura).toEqual({ senha: "So-Chave-99" });
    expect(r.json.emitente.prefeitura).toMatchObject({ temLogin: false, temSenha: true, ilegivel: false });
    // o PlugNotas ecoa a senha da prefeitura no erro: sai da mensagem, do banco e da resposta
    plug.estado.falhas["PATCH /empresa*"] = { status: 400, corpo: { error: { message: "Login na prefeitura recusado (So-Chave-99)" } } };
    r = await salvar({});
    expect([r.status, r.json.erro]).toEqual([502, "Login na prefeitura recusado (•••)"]);
    expect(JSON.stringify(await fiscal()) + r.texto).not.toContain("So-Chave-99");
    delete plug.estado.falhas["PATCH /empresa*"];
    // chave do servidor trocada: a guardada fica ilegível — não manda lixo, avisa na tela
    process.env.ENCRYPTION_KEY = "outra-chave-de-teste-9876543210";
    r = await salvar({});
    expect(r.json.erro).toBe("Falha na validação do JSON de Empresa. Campos: nfse.config.prefeitura (Preenchimento obrigatório).");
    expect(plug.estado.chamadas.at(-1)!.json.nfse.config).not.toHaveProperty("prefeitura");
    expect(r.json.emitente.prefeitura).toMatchObject({ temLogin: false, temSenha: false, ilegivel: true });
    // decifra mas não é o JSON esperado (dado corrompido): também ilegível, sem quebrar a tela
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { prefeituraCripto: criptografar("não é json") } });
    const g = await chamar("fiscal/emitente", "GET");
    expect([g.status, g.json.prefeitura]).toEqual([200, expect.objectContaining({ ilegivel: true, temSenha: false })]);
    // remover (sem digitar nada): apaga a guardada e não envia
    plug.estado.exigirPrefeitura = false;
    r = await salvar({ prefeituraRemover: "true" });
    expect(r.json.sincronizado).toBe(true);
    f = await fiscal();
    expect([f.prefeituraCripto, f.prefeituraAtualizadaEm, r.json.emitente.prefeitura]).toEqual([null, null, null]);
    expect(plug.estado.chamadas.at(-1)!.json.nfse.config).not.toHaveProperty("prefeitura");
    // digitou E pediu remover: vale o que foi digitado; campos longos demais são recusados sem eco
    r = await salvar({ prefeituraSenha: "Nova-Chave-7", prefeituraRemover: "true" });
    expect(plug.estado.chamadas.at(-1)!.json.nfse.config.prefeitura).toEqual({ senha: "Nova-Chave-7" });
    const longa = "x".repeat(201);
    expect((await salvar({ prefeituraSenha: longa })).json).toEqual({ erro: "Senha da prefeitura longa demais." });
    expect((await salvar({ prefeituraLogin: "l".repeat(121) })).json).toEqual({ erro: "Login da prefeitura longo demais." });
    await salvar({ prefeituraRemover: "true" });
    expect((await fiscal()).prefeituraCripto).toBeNull();
    // nada disso no log
    expect(JSON.stringify(logs)).not.toMatch(/Pref#Chave-2026|So-Chave-99|Nova-Chave-7|clima\.total/);
    if (chaveOriginal === undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY = chaveOriginal;
  });

  it("Testar conexão: OK com a validade; emitente sumido lá; certificado vencido lá; PlugNotas fora do ar", async () => {
    let r = await testar();
    expect(r.status).toBe(200);
    expect(r.json.mensagem).toBe("Conexão OK: empresa 12.345.678/0001-90 ativa no emissor de NFS-e (homologação (testes)); certificado válido até 01/10/2027.");
    expect(await fiscal()).toMatchObject({ ultimoTesteOk: true, status: "ATIVO", certificadoValidoAte: new Date("2027-10-01T00:00:00.000Z") });
    expect(r.json.emitente.ultimoTeste).toMatchObject({ ok: true });

    plug.estado.vencimentoCertificado = new Date(Date.now() + 10 * 86_400_000).toISOString();
    plug.estado.certificados["cert-1"].vencimento = plug.estado.vencimentoCertificado;
    r = await testar();
    expect(r.json.mensagem).toMatch(/certificado válido até .* \(vence em 9 dias: renove o certificado\)\.$/);

    plug.estado.certificados["cert-1"].vencimento = "2026-01-15T12:00:00.000Z";
    r = await testar();
    expect([r.status, r.json.ok, r.json.mensagem]).toEqual([502, false, "O certificado venceu em 15/01/2026: renove o A1 e envie o novo."]);
    expect(await fiscal()).toMatchObject({ status: "ERRO", ultimoTesteOk: false, ultimoErro: "O certificado venceu em 15/01/2026: renove o A1 e envie o novo." });

    delete plug.estado.empresas[`${SANDBOX}|12345678000190`];
    r = await testar();
    expect(r.json.mensagem).toBe("A empresa 12.345.678/0001-90 não está cadastrada no emissor de NFS-e (homologação (testes)). Salve os dados fiscais de novo.");

    plug.estado.falhas["GET /empresa*"] = { status: 503, corpo: null };
    r = await testar();
    expect(r.json.mensagem).toBe("O PlugNotas está fora do ar ou com erro (503). Tente de novo mais tarde.");
    expect(r.json.emitente).toMatchObject({ status: "ERRO", ultimoTeste: { ok: false } });
  });

  it("erro do PlugNotas ao cadastrar: os dados ficam, status ERRO com a mensagem; certificado já enviado fica guardado", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { certificadoId: null } });
    delete plug.estado.empresas[`${SANDBOX}|12345678000190`];
    plug.estado.falhas["POST /empresa"] = { status: 400, corpo: { error: { message: "Inscrição municipal inválida para o município", data: { inscricaoMunicipal: "x" } } } };
    const r = await salvar({ regimeTributario: "LUCRO_REAL" }, {});
    expect([r.status, r.json.sincronizado, r.json.erro]).toEqual([502, false, "Inscrição municipal inválida para o município. Campos: inscricaoMunicipal."]);
    expect(await fiscal()).toMatchObject({ status: "ERRO", ultimoErro: "Inscrição municipal inválida para o município. Campos: inscricaoMunicipal.", regimeTributario: "LUCRO_REAL", certificadoId: Object.keys(plug.estado.certificados).at(-1) }); // o que acabou de subir
    expect(r.json.emitente.statusLabel).toBe("Erro no emissor de NFS-e");
    // se o PlugNotas ecoar a senha ou o token na mensagem, nem o banco nem a resposta ficam com eles
    const chave = "Chave#2026xyz";
    plug.estado.falhas["POST /certificado"] = { status: 400, corpo: { error: { message: `Arquivo recusado: chave ${chave} / token-sandbox` } } };
    const eco = await salvar({ regimeTributario: "LUCRO_REAL" }, { arquivo: gerarPfx({ senha: chave }), senha: chave });
    expect([eco.status, eco.json.erro]).toEqual([502, "Arquivo recusado: chave ••• / •••"]);
    expect(JSON.stringify(await fiscal())).not.toMatch(/Chave#2026xyz|token-sandbox/);
    expect(JSON.stringify(eco.json)).not.toMatch(/Chave#2026xyz|token-sandbox/);
    expect(JSON.stringify(logs)).not.toContain(chave);
    delete plug.estado.falhas["POST /certificado"];
    // validação do JSON de Empresa: QUAIS campos falharam e por quê vão para a tela e para o ultimo_erro
    // (antes só "Campos: fields"); o detalhe também passa pela redação do token
    plug.estado.falhas["POST /empresa"] = { status: 400, corpo: { error: { message: "Falha na validação do JSON de Empresa", data: { fields: {
      "nfse.config.rps": "Obrigatório para o município 3550308", "endereco.tipoBairro": "Valor inválido", certificado: "não pertence à conta token-sandbox",
    } } } } };
    const val = await salvar({ regimeTributario: "LUCRO_REAL" });
    const detalhe = "Falha na validação do JSON de Empresa. Campos: nfse.config.rps (Obrigatório para o município 3550308); endereco.tipoBairro (Valor inválido); certificado (não pertence à conta •••).";
    expect([val.status, val.json.erro]).toEqual([502, detalhe]);
    expect(await fiscal()).toMatchObject({ status: "ERRO", ultimoErro: detalhe });
    expect(val.json.emitente.ultimoErro).toBe(detalhe);
    plug.estado.falhas["POST /empresa"] = { status: 400, corpo: { error: { message: "Inscrição municipal inválida para o município", data: { inscricaoMunicipal: "x" } } } };
    // corrige do lado de lá e salva de novo sem reenviar o arquivo
    delete plug.estado.falhas["POST /empresa"];
    expect((await salvar({ regimeTributario: "LUCRO_REAL" })).json.sincronizado).toBe(true);
    expect(plug.rotas().slice(-2)).toEqual(["GET /empresa/12345678000190", "POST /empresa"]);
  });

  it("servidor sem PLUGNOTAS_API_TOKEN: não chama nada, ERRO com a explicação", async () => {
    delete process.env.PLUGNOTAS_API_TOKEN;
    const r = await salvar({});
    expect(r.json.erro).toBe("A emissão de NFS-e ainda não está ligada. Fale com o suporte do Frivo.");
    expect(plug.estado.chamadas).toEqual([]);
    expect((await fiscal()).status).toBe("ERRO");
    expect((await chamar("fiscal/emitente", "GET")).json.ambientesDisponiveis).toEqual({ HOMOLOGACAO: false, PRODUCAO: false });
  });

  it("produção: bloqueada sem o token de produção; trocar de ambiente exige reenviar o certificado; com tudo, vai à base de produção com producao=true", async () => {
    expect(await salvar({ ambiente: "PRODUCAO" })).toMatchObject({ status: 400, json: { erro: "Produção ainda não está liberada. Mantenha em homologação ou fale com o suporte do Frivo." } });
    process.env.PLUGNOTAS_API_TOKEN_PRODUCAO = "token-producao";
    expect(await salvar({ ambiente: "PRODUCAO" })).toMatchObject({ status: 400, json: { erro: "Para mudar para produção, envie o certificado de novo (cada ambiente do emissor de NFS-e tem o seu cadastro)." } });
    expect((await fiscal()).ambiente).toBe("HOMOLOGACAO");
    const r = await salvar({ ambiente: "PRODUCAO" }, {});
    expect(r.json.sincronizado).toBe(true);
    expect(plug.estado.chamadas.every((c) => c.base === PRODUCAO && c.token === "token-producao")).toBe(true);
    expect(plug.estado.chamadas.at(-1)!.json.nfse).toEqual({ ativo: true, tipoContrato: 0, config: { producao: true, email: { envio: false } } });
    expect(await fiscal()).toMatchObject({ ambiente: "PRODUCAO", emitenteAmbiente: "PRODUCAO", status: "ATIVO" });
    // volta para homologação (reenviando) para os próximos testes
    expect((await salvar({ ambiente: "HOMOLOGACAO" }, {})).json.sincronizado).toBe(true);
  });

  it("multiempresa: cada empresa é um emitente; a outra empresa não vê nem testa o desta", async () => {
    logar(permissoesTotais(), "uOutra", "e2");
    expect((await chamar("fiscal/emitente", "GET")).json).toMatchObject({ status: "NAO_CONFIGURADO", emitente: null, empresa: { cnpj: "98765432000110" } });
    expect(await testar()).toMatchObject({ status: 400, json: { erro: "Salve os dados fiscais e o certificado primeiro: a empresa ainda não foi cadastrada no emissor de NFS-e." } });
    const r = await salvar({ municipioNome: "Campinas", codigoMunicipio: "3509502" }, { arquivo: gerarPfx({ senha: SENHA, cn: "OUTRA EMPRESA LTDA:98765432000110" }) });
    expect(r.json.sincronizado).toBe(true);
    expect(plug.rotas()).toEqual(["POST /certificado", "GET /empresa/98765432000110", "POST /empresa"]);
    expect(await fiscal("e2")).toMatchObject({ emitenteCnpj: "98765432000110", certificadoCnpj: "98765432000110" });
    expect(await fiscal("e1")).toMatchObject({ emitenteCnpj: "12345678000190" });
  });

  it("município pelo endereço da empresa (ViaCEP); sem achar = 200 sem código e com a orientação", async () => {
    plug.estado.viacep["01001000"] = { ibge: "3550308", localidade: "São Paulo", uf: "SP" };
    expect((await chamar("fiscal/municipio", "GET")).json).toEqual({ codigo: "3550308", nome: "São Paulo", uf: "SP", fonte: "cep" });
    plug.estado.viacep = {};
    const r = await chamar("fiscal/municipio", "GET");
    expect([r.status, r.json.codigo, r.json.erro]).toEqual([200, null, "Código IBGE não encontrado pelo endereço da empresa. Confira CEP, cidade e UF em Dados da empresa, ou digite o código."]);
    // o endereço é o da empresa da sessão
    plug.estado.viacep["13010000"] = { ibge: "3509502", localidade: "Campinas", uf: "SP" };
    logar(FISCAL, "uOutra", "e2");
    expect((await chamar("fiscal/municipio", "GET")).json).toMatchObject({ codigo: "3509502", nome: "Campinas" });
  });

  it("Configurações e a página: o cartão e a tela só com Financeiro › Fiscal", async () => {
    const item = itemConfig("dados-fiscais")!;
    expect(item).toMatchObject({ aba: "comercial", href: "/configuracoes/dados-fiscais", modulo: "financeiro", acao: "fiscal" }); // D12: Comercial e financeiro
    expect(podeVerItemConfig(item, FISCAL)).toBe(true);
    expect(podeVerItemConfig(item, montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }))).toBe(false);
    expect(podeVerItemConfig(item, montarPermissoes({}), "ADMIN")).toBe(true);
    expect(podeVerItemConfig(itemConfig("banco-inter")!, montarPermissoes({ configuracoes: ["visualizar"] }))).toBe(true);
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/fiscal/page");
    const { TelaDadosFiscais } = await import("@/components/config/telas/dados-fiscais");
    // a página de Financeiro é a mesma tela, voltando para /financeiro
    expect(await (Pagina as any)()).toMatchObject({ type: TelaDadosFiscais, props: { voltar: "/financeiro" } });
    const h = renderToStaticMarkup(await TelaDadosFiscais({ voltar: "/financeiro" }));
    expect(h).toContain("Dados fiscais (NFS-e)");
    expect(h).toContain("data-situacao-emitente");
    expect(h).toContain('href="/financeiro"');
    expect(renderToStaticMarkup(await TelaDadosFiscais({}))).toContain('href="/configuracoes"');
    expect(h).not.toContain(SENHA);
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    await expect(TelaDadosFiscais({})).rejects.toThrow("NEXT_REDIRECT /sem-permissao");
  });
});
