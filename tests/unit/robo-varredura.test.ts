/**
 * Robô de varredura (tests/robo): as partes puras — travas de segurança, ambiente do servidor, descoberta das rotas,
 * exceções e relatório. O robô em si (navegador) roda à parte: `npm run robo` / workflow robo-varredura.
 */
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { motivoBanco, motivoEndereco, exigirBancoDeTeste, hostLocal, CENARIOS_EMPRESA } from "../robo/seguranca.mjs";
import { ambienteDoServidor } from "../robo/servidor.mjs";
import { padraoDaPasta, regexDoPadrao, resolverDinamicas, descobrirRotas, areaDaRota, moduloDaRota, caminhoComTokenInexistente } from "../robo/rotas.mjs";
import { excecaoDe, EXCECOES } from "../robo/excecoes.mjs";
import { ocorrenciasDoJson, resultadoDoJson } from "../robo/reaplicar-excecoes.mjs";
import { montarRelatorio, normalizarDetalhe } from "../robo/relatorio.mjs";
import { cpfValido, cnpjValido, CADASTROS_FORA } from "../robo/formularios.mjs";
import { NUNCA_CLICAR, FORA_DA_VARREDURA } from "../robo/explorar.mjs";
import { PERFIS } from "../robo/perfis.mjs";
import { TIPOS, contarGiros } from "../robo/checagens.mjs";
import { REDE_LENTA } from "../robo/navegador.mjs";
import { permissoesCitadas, rotaDoArquivo, montarUrl, handlersDaApi, API_FORA, ID_FALSO } from "../robo/permissoes-api.mjs";
import { emailPermissao } from "../robo/permissoes-catalogo.mjs";
import { montarRelatorioPermissoes } from "../robo/permissoes-relatorio.mjs";
import { brl, lerCsv, numeroBr, hojeBrasilia } from "../robo/fluxos.mjs";
import { chaveDoAchado, codigosDosAchados } from "../robo/suites.mjs";
import { ESTADO_VAZIO, BOTAO_CRIAR } from "../robo/empresa-nova.mjs";
import { ACENTO_QUEBRADO, VALOR_VAZADO, palavrasForaDaPagina, lerXlsx, lerCsvBruto, conferirArquivo, totalDaFaixa } from "../robo/pdfs.mjs";
import { gerarXlsx } from "@/lib/folha/planilha";
import { problemasDoEmail, textoDoHtml, linksDoHtml } from "../robo/emails.mjs";
import { csvDeClientes, NOME_EXTREMO } from "../robo/extremos.mjs";
import { telasDoPerfil, getsDaApi, limiteDaApi, seg } from "../robo/desempenho.mjs";
import { descreverElemento, agruparOcorrencias, hrefGenerico, ABRE_DIALOGO, agruparContraste, corDoTexto } from "../robo/acessibilidade.mjs";
import { problemasDaTela, soNoWebkit, PERFIS_CELULAR } from "../robo/webkit.mjs";
import { cookiesSegurosDaResposta } from "../robo/navegador.mjs";
import { ehRuidoExcecao } from "../robo/checagens.mjs";
import { CENARIOS, contadores, criadosDeNovo, falhasDe, diasDesde, vencidosErrados } from "../robo/rotinas.mjs";
import fs from "node:fs";
import os from "node:os";

describe("robô: travas de segurança", () => {
  it("só aceita banco local com nome de teste", () => {
    expect(motivoBanco("postgresql://postgres:postgres@localhost:5432/frivo_qa")).toBeNull();
    expect(motivoBanco("postgresql://ci:ci@localhost:5432/ci")).toBeNull();
    expect(motivoBanco("postgresql://u:p@127.0.0.1/frivo_teste")).toBeNull();
    expect(motivoBanco("postgresql://u:p@localhost:5432/frivo")).toMatch(/nome de banco de teste/);
    expect(motivoBanco("postgresql://u:p@ep-x.neon.tech/frivo_qa")).toMatch(/não é local/);
    expect(motivoBanco("postgresql://u:p@localhost/producao_quick")).toMatch(/nome de banco de teste/);
    expect(motivoBanco(undefined)).toMatch(/não definida/);
    expect(() => exigirBancoDeTeste("postgresql://u:p@db.frivo.com.br/frivo")).toThrow(/Robô recusado/);
  });

  it("só aceita endereço http://localhost", () => {
    expect(motivoEndereco("http://localhost:3399")).toBeNull();
    expect(motivoEndereco("http://127.0.0.1:3000/")).toBeNull();
    expect(motivoEndereco("https://app.frivo.com.br")).not.toBeNull();
    expect(motivoEndereco("http://localhost.frivo.com.br")).not.toBeNull();
    expect(motivoEndereco("http://localhost@frivo.com.br")).not.toBeNull();
    expect(hostLocal("api.resend.com")).toBe(false);
    expect(hostLocal("LOCALHOST")).toBe(true);
  });

  it("o servidor do robô sobe sem proxy, sem chaves de fora e com o bloqueio de rede", () => {
    const env = ambienteDoServidor(
      { HTTPS_PROXY: "http://proxy:3128", http_proxy: "x", ANTHROPIC_API_KEY: "sk-real", META_APP_SECRET: "s", NODE_OPTIONS: "--max-old-space-size=4096", PATH: "/bin" },
      { base: "http://localhost:3399", databaseUrl: "postgresql://ci:ci@localhost:5432/ci", logRede: "/tmp/rede.jsonl" },
    );
    expect(env.HTTPS_PROXY).toBeUndefined();
    expect(env.http_proxy).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBe("");
    expect(env.META_APP_SECRET).toBe("");
    expect(env.NODE_OPTIONS).toMatch(/--max-old-space-size=4096 --require \S+bloquear-rede\.cjs$/);
    expect(env.NEXTAUTH_URL).toBe("http://localhost:3399");
    expect(env.DATABASE_URL).toBe("postgresql://ci:ci@localhost:5432/ci");
    expect(env.PATH).toBe("/bin");
    // rodar de novo não duplica o --require
    const de_novo = ambienteDoServidor(env, { base: "http://localhost:3399", databaseUrl: env.DATABASE_URL, logRede: "/tmp/r" });
    expect(de_novo.NODE_OPTIONS.match(/bloquear-rede/g)).toHaveLength(1);
    // as telas da IA, quando pedidas, aparecem com uma chave falsa: a de verdade nunca passa
    expect(ambienteDoServidor({ ANTHROPIC_API_KEY: "sk-real" }, { base: "http://localhost:3399", databaseUrl: env.DATABASE_URL, logRede: "/tmp/r", iaDeMentira: true }).ANTHROPIC_API_KEY).toBe("chave-de-mentira");
  });

  it("o bloqueio de rede recusa conexão para fora e deixa localhost", () => {
    // num processo à parte (o --require troca net.Socket.prototype.connect do processo inteiro)
    const script = `
      const net = require("node:net");
      const fora = new Promise((r) => net.connect(443, "api.plugnotas.com.br").on("error", (e) => r(e.message)).on("connect", () => r("conectou")));
      const local = new Promise((r) => { const srv = net.createServer((c) => c.end()).listen(0, "127.0.0.1", () => {
        const s = net.connect(srv.address().port, "127.0.0.1");
        s.on("connect", () => { s.destroy(); srv.close(); r("conectou"); }).on("error", (e) => { srv.close(); r(e.message); }); }); });
      Promise.all([fora, local]).then((x) => console.log(JSON.stringify(x)));`;
    const saida = execFileSync(process.execPath, ["--require", path.join(process.cwd(), "tests/robo/bloquear-rede.cjs"), "-e", script], { env: { ...process.env, NODE_OPTIONS: "" }, encoding: "utf8" });
    const [fora, local] = JSON.parse(saida.trim().split("\n").pop()!);
    expect(fora).toMatch(/rede externa bloqueada \(api\.plugnotas\.com\.br:443\)/);
    expect(local).toBe("conectou");
  });

  it("nunca clica em sair; não cria cadastro que gera boleto", () => {
    expect(NUNCA_CLICAR.test("Sair")).toBe(true);
    expect(NUNCA_CLICAR.test("Sair do sistema")).toBe(true);
    expect(NUNCA_CLICAR.test("Saída de material")).toBe(false);
    expect(CADASTROS_FORA.some((c: { rota: RegExp }) => c.rota.test("/financeiro/contas-receber/nova"))).toBe(true);
    expect(CADASTROS_FORA.some((c: { rota: RegExp }) => c.rota.test("/clientes/novo"))).toBe(false);
  });
});

describe("robô: todo clique (perfis, larguras e o que fica de fora)", () => {
  it("os quatro perfis do escritório clicam no computador e no celular de madrugada; no PR, cada largura tem um", () => {
    const escritorio = ["admin", "financeiro", "supervisor", "tecnico"].map((id) => PERFIS.find((p) => p.id === id));
    for (const p of escritorio) expect(p?.telasDeClique, p?.id).toEqual(expect.arrayContaining(["390", "1440"]));
    const rapido = new Set(escritorio.flatMap((p) => p!.telasDeCliqueRapido ?? p!.telasDeClique));
    expect([...rapido].sort()).toEqual(["1440", "390"]);
    // o financeiro e o supervisor clicam em tudo o que alcançam (o resto cai em /sem-permissao)
    expect((PERFIS.find((p) => p.id === "financeiro")!.explorar as (r: string) => boolean)("/clientes")).toBe(true);
    expect((PERFIS.find((p) => p.id === "supervisor")!.explorar as (r: string) => boolean)("/ordens")).toBe(true);
  });

  it("envio para fora, boleto e nota não são clicados; o resto é", () => {
    for (const t of ["Enviar", "Enviar por e-mail", "Enviar pelo WhatsApp", "Reenviar link", "Emitir NFS-e", "Emitir nota", "Boleto", "Gerar boleto", "Boletos em lote", "Segunda via", "Cancelar nota", "Cancelar boleto", "Imprimir DANFE"]) {
      expect(FORA_DA_VARREDURA.test(t), t).toBe(true);
    }
    for (const t of ["Salvar", "Cancelar", "Filtrar", "Nova receita", "Notas fiscais", "NFS-e", "Ordenar por valor", "Exportar", "Fechar"]) {
      expect(FORA_DA_VARREDURA.test(t), t).toBe(false);
    }
  });

  it("os achados novos têm título e gravidade", () => {
    expect(TIPOS["janela-nao-fecha"]).toMatchObject({ gravidade: "media" });
    expect(TIPOS["texto-cortado"].titulo).toMatch(/cortado/);
    expect(TIPOS["rolagem-horizontal"].titulo).toBe("Rolagem para o lado");
  });
});

describe("robô: cenários difíceis (empresa vazia, módulos desligados, internet lenta)", () => {
  it("as duas empresas dos cenários têm os quatro perfis, com e-mails de teste (nenhum sai para fora)", () => {
    for (const c of Object.values(CENARIOS_EMPRESA)) {
      expect(Object.keys(c.usuarios).sort()).toEqual(["admin", "financeiro", "supervisor", "tecnico"]);
      for (const e of Object.values(c.usuarios)) expect(e).toMatch(/@robo-[a-z]+\.exemplo$/);
    }
    expect(CENARIOS_EMPRESA.vazia.usuarios.admin).not.toBe(CENARIOS_EMPRESA.modulos.usuarios.admin);
  });

  it("internet lenta: cada pedido espera e a banda é de um 3G fraco", () => {
    expect(REDE_LENTA.atrasoMs).toBeGreaterThanOrEqual(300);
    expect(REDE_LENTA.baixarKbps).toBeLessThanOrEqual(2000);
  });

  it("o que gira por mais tempo que o prazo é achado; o esqueleto da tela vazia não conta", () => {
    expect(TIPOS["botao-girando"]).toMatchObject({ gravidade: "media" });
    expect(TIPOS["tela-girando"]).toMatchObject({ gravidade: "media" });
    expect(String(contarGiros)).toContain(".animate-spin");
    expect(String(contarGiros)).not.toContain("animate-pulse");
  });
});

describe("robô: rotas", () => {
  it("tira grupos e ignora camadas e interceptações", () => {
    expect(padraoDaPasta("(dashboard)/clientes/[id]")).toBe("/clientes/[id]");
    expect(padraoDaPasta("(portal)/portal/(protegido)/chamados")).toBe("/portal/chamados");
    expect(padraoDaPasta("(dashboard)/clientes/@camada/(.)[id]")).toBeNull();
    expect(padraoDaPasta("(dashboard)/atividades/@camada/(..)ordens/[id]")).toBeNull();
    expect(padraoDaPasta("(publico)/(marketing)")).toBe("/");
  });

  it("reconhece caminhos concretos e resolve as rotas com registro pelos links", () => {
    expect(regexDoPadrao("/clientes/[id]").test("/clientes/ck123")).toBe(true);
    expect(regexDoPadrao("/clientes/[id]").test("/clientes/ck123/editar")).toBe(false);
    const rotas = [
      { padrao: "/clientes/novo", dinamica: false },
      { padrao: "/clientes/[id]", dinamica: true },
      { padrao: "/clientes/[id]/editar", dinamica: true },
      { padrao: "/ordens/[id]/atividades/[atividadeId]/executar", dinamica: true },
      { padrao: "/ordens/[id]", dinamica: true },
    ];
    const r = resolverDinamicas(rotas, ["/clientes/novo", "/clientes/abc?aba=os", "/clientes/abc/editar", "/ordens/o1/atividades/a1/executar", "/ordens/o2"]);
    expect(r.get("/clientes/[id]")).toBe("/clientes/abc");
    expect(r.get("/clientes/[id]/editar")).toBe("/clientes/abc/editar");
    expect(r.get("/ordens/[id]/atividades/[atividadeId]/executar")).toBe("/ordens/o1/atividades/a1/executar");
    expect(r.get("/ordens/[id]")).toBe("/ordens/o2");
  });

  it("descobre as rotas do app/ com área e módulo", () => {
    const rotas = descobrirRotas(path.join(process.cwd(), "app"));
    const padroes = rotas.map((r: { padrao: string }) => r.padrao);
    expect(rotas.length).toBeGreaterThan(150);
    expect(new Set(padroes).size).toBe(padroes.length);
    expect(padroes.some((p: string) => p.includes("@") || p.includes("(."))).toBe(false);
    for (const p of ["/dashboard", "/clientes/[id]", "/tecnico", "/portal/chamados", "/login", "/financeiro/contas-receber"]) expect(padroes).toContain(p);
    const area = (p: string) => rotas.find((r: { padrao: string }) => r.padrao === p).area;
    expect(area("/portal/chamados")).toBe("portal");
    expect(area("/portal/login")).toBe("portal-entrada");
    expect(area("/tecnico")).toBe("tecnico");
    expect(area("/orcamento/[token]")).toBe("publico");
    expect(area("/ordens/[id]/relatorio")).toBe("interno");
    expect(areaDaRota("/clientes", "dashboard")).toBe("interno");
    expect(moduloDaRota("/configuracoes/usuarios")).toBe("configuracoes/usuarios");
    expect(moduloDaRota("/financeiro/contas-pagar/[id]")).toBe("financeiro/contas-pagar");
    expect(moduloDaRota("/portal/chamados/[id]")).toBe("portal");
    expect(caminhoComTokenInexistente("/relatorio/os/[token]/imprimir")).toBe("/relatorio/os/robo-token-inexistente/imprimir");
  });
});

describe("robô: exceções e relatório", () => {
  const achado = (o: { tipo: string; [k: string]: string }) => ({ perfil: "admin", tela: "1440", padrao: "/clientes", caminho: "/clientes", modulo: "clientes", detalhe: "x", ...o });

  it("a exceção casa por tipo, rota, perfil, tela e detalhe", () => {
    const ex = [{ tipo: "rolagem-horizontal", rota: /^\/financeiro\//, tela: "390", motivo: "tabela larga" }];
    expect(excecaoDe(achado({ tipo: "rolagem-horizontal", padrao: "/financeiro/dre", tela: "390" }), ex)?.motivo).toBe("tabela larga");
    expect(excecaoDe(achado({ tipo: "rolagem-horizontal", padrao: "/financeiro/dre", tela: "1440" }), ex)).toBeUndefined();
    expect(excecaoDe(achado({ tipo: "erro-console", padrao: "/financeiro/dre", tela: "390" }), ex)).toBeUndefined();
  });

  it("normaliza ids para juntar o mesmo achado", () => {
    expect(normalizarDetalhe("GET /api/clientes/cm4x9z8y7w6v5u4t3s2r1q0p → 500")).toBe("GET /api/clientes/:id → 500");
    expect(normalizarDetalhe("Robô varredura k3j9x2")).toBe("Robô varredura :id");
  });

  it("monta o relatório por módulo, junta repetidos e separa os aceitos", () => {
    const r = {
      modo: "completo", geradoEm: "2026-12-18 05:00 UTC", commit: "abc1234", duracaoMin: 90,
      rotas: { total: 3, estaticas: 2, dinamicas: 1, visitadas: 2, naoCobertas: [{ padrao: "/x/[id]", motivo: "nenhuma tela levou a um registro deste tipo" }] },
      telasAbertas: 4, cliques: 10, escritasBloqueadas: 2,
      perfis: [{ id: "admin", nome: "Administrador", telas: { "1440": 2, "390": 2 }, cliques: 10 }],
      achados: [
        achado({ tipo: "erro-console", detalhe: "TypeError: x", print: "prints/0001.png" }),
        achado({ tipo: "erro-console", detalhe: "TypeError: x", tela: "390" }),
        achado({ tipo: "botao-sem-acao", detalhe: "Filtrar [button]", padrao: "/ordens", modulo: "ordens" }),
        achado({ tipo: "rolagem-horizontal", detalhe: "largura 500px", tela: "390", padrao: "/mapa", modulo: "mapa" }),
      ],
      cadastros: [{ rota: "/clientes/novo", etapas: { abriu: true, validouVazio: true, salvou: true, naLista: true, editou: true, excluiu: true }, parou: null }],
      rede: { servidor: [{ host: "api.resend.com", vezes: 2 }], navegador: ["tile.openstreetmap.org"] },
    };
    const { md, json } = montarRelatorio(r, { excecoes: [{ tipo: "rolagem-horizontal", rota: "/mapa", motivo: "mapa ocupa a tela" }] });
    expect(json.resumo.achados).toBe(2); // o erro de console nas duas telas vira um achado só
    expect(json.resumo.aceitos).toBe(1);
    expect(json.achados[0].onde).toEqual(["admin 1440", "admin 390"]);
    expect(md).toContain("### clientes");
    expect(md).toContain("### ordens");
    expect(md).not.toContain("### mapa");
    expect(md).toContain("mapa ocupa a tela");
    expect(md).toContain("api.resend.com (2)");
    expect(md).toContain("prints/0001.png");
  });

  it("gera CPF e CNPJ com dígitos válidos", () => {
    expect(cpfValido(123456789)).toBe("12345678909");
    expect(cnpjValido(11222333)).toBe("11222333000181");
  });
});

describe("robô de permissões: partes puras", () => {
  it("lê as permissões citadas em cada método da API", () => {
    const p = permissoesCitadas(`
      const g = await exigirPermissao("clientes", "criar");
      const v = await exigirPermissao("ordens");
      await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
      if (!pode(session.user.permissoes, "orcamentos", "verCusto", role)) {}`);
    expect(p.obrigatorias).toEqual([["clientes", "criar"], ["ordens", "visualizar"]]);
    expect(p.alternativas).toEqual([["ordens", "editar"], ["ordens", "concluir"], ["orcamentos", "verCusto"]]);
  });

  it("acha as rotas reais e separa as que não são do sistema logado", () => {
    const raiz = path.resolve(__dirname, "../../app");
    expect(rotaDoArquivo(path.join(raiz, "api/clientes/[id]/route.ts"), raiz)).toBe("/api/clientes/[id]");
    const h = handlersDaApi(path.join(raiz, "api"));
    const post = h.find((x) => x.rota === "/api/clientes" && x.metodo === "POST");
    expect(post?.alternativas).toContainEqual(["clientes", "criar"]);
    expect(h.length).toBeGreaterThan(500);
    expect(API_FORA.test("/api/cron/faturar-contratos")).toBe(true);
    expect(API_FORA.test("/api/auth/csrf")).toBe(true);
    expect(API_FORA.test("/api/clientes")).toBe(false);
  });

  it("monta a URL com o registro do tipo certo, e id falso no resto", () => {
    const ids = { cliente: "c1", os: "o1" };
    expect(montarUrl("/api/clientes/[id]/contatos/[contatoId]", ids)).toEqual({ url: `/api/clientes/c1/contatos/${ID_FALSO}`, tipos: ["cliente"] });
    expect(montarUrl("/api/ordens/[id]", ids).url).toBe("/api/ordens/o1");
    expect(montarUrl("/api/ordens/[id]", {}).url).toBe(`/api/ordens/${ID_FALSO}`);
    expect(montarUrl("/api/arquivos/[...caminho]", ids).url).toBe("/api/arquivos/robo");
  });

  it("e-mail do usuário de cada permissão é estável e sem caractere estranho", () => {
    expect(emailPermissao("so", "documentosEmpresa", "verCusto")).toBe("perm.so.documentosempresa.vercusto@robo.exemplo");
    expect(emailPermissao("menos", "ordens", "visualizar")).toBe("perm.menos.ordens.visualizar@robo.exemplo");
  });

  it("matriz: código PERM por achado, SEG conhecido apontado, ok e — nas células", () => {
    const r = {
      modo: "rapido", quando: "2026-12-18T10:00:00.000Z", duracaoMin: 1,
      permissoes: [{ modulo: "clientes", acao: "criar", rotulo: "Clientes › Criar" }, { modulo: "ordens", acao: "visualizar", rotulo: "Ordens de serviço › Visualizar" }],
      linha: { "clientes.criar": { apiSem: ["POST /api/clientes → 200"], botao: "ok", menu: "—" }, "ordens.visualizar": { apiSem: "ok (3)", menu: "ok", url: "ok" } },
      verificacoes: [
        { suite: "permissao", verificacao: "API sem a permissão", ok: false, permissao: "clientes.criar", detalhe: "clientes.criar: POST /api/clientes → 200", grave: true },
        { suite: "sem-nada", verificacao: "API recusa sem permissão", ok: false, detalhe: "GET /api/pedidos-cliente → 200 para quem não tem permissão nenhuma" },
        { suite: "portal", verificacao: "bloqueio", ok: true, detalhe: "caiu na hora" },
      ],
      soLogin: ["GET /api/perfil (só login)"], robustez: [],
    };
    const { md, json } = montarRelatorioPermissoes(r);
    expect(json.achados.map((a) => a.codigo)).toEqual(["PERM-01", "SEG-18"]);
    expect(json.resumo.graves).toBe(1);
    expect(md).toMatch(/Clientes › Criar \(`clientes.criar`\) \| — \| — \| ok \| PERM-01/);
    expect(md).toContain("ok · portal › bloqueio");
    expect(md).toContain("GET /api/perfil (só login)");
  });
});

describe("robô: suítes (fluxos e códigos ROBO-xx)", () => {
  it("formata e lê valores como as telas e as exportações", () => {
    expect(brl(1234.5)).toBe("1.234,50");
    expect(numeroBr("1.234,56")).toBe(1234.56);
    expect(numeroBr("-321,09")).toBe(-321.09);
    const linhas = lerCsv('\uFEFF"Número";"Valor";"Descrição"\n"CR-1";"370,42";"Orçamento ""A"""\n"CR-2";"0,07";\n');
    expect(linhas).toEqual([{ "Número": "CR-1", Valor: "370,42", "Descrição": 'Orçamento "A"' }, { "Número": "CR-2", Valor: "0,07", "Descrição": "" }]);
    expect(hojeBrasilia(new Date("2026-12-19T02:30:00Z"))).toBe("2026-12-18"); // 23h30 em Brasília ainda é dia 18
  });

  it("o código ROBO-xx do achado não muda entre rodadas (ids, números e datas fora da chave)", () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "robo-cod-"));
    const a1 = { etapa: "pagar", detalhe: "conta CP-123 (cmxtj2e74000e7d1knb25jlo6) ficou ABERTA em 2026-12-18" };
    const a2 = { etapa: "pagar", detalhe: "conta CP-999 (cmxzzzzzz000e7d1knb25jlo7) ficou ABERTA em 2027-01-02" };
    expect(chaveDoAchado("fluxos", a1)).toBe(chaveDoAchado("fluxos", a2));
    const [r1] = codigosDosAchados(pasta, "fluxos", [a1]);
    const [r2, r3] = codigosDosAchados(pasta, "fluxos", [a2, { etapa: "outra", detalhe: "x" }]);
    expect(r1.codigo).toBe("ROBO-01");
    expect(r2.codigo).toBe("ROBO-01");
    expect(r3.codigo).toBe("ROBO-02");
  });
});

describe("robô: empresa nova", () => {
  it("reconhece o aviso de lista vazia", () => {
    for (const t of ["Nenhum cliente cadastrado", "Você ainda não tem orçamentos", "Sem registros no período", "Cadastre o primeiro equipamento"]) expect(ESTADO_VAZIO.test(t)).toBe(true);
    expect(ESTADO_VAZIO.test("Clientes ativos: 12")).toBe(false);
  });
  it("reconhece o botão de criar pelo começo do texto", () => {
    for (const t of ["Novo cliente", "+ Nova OS", "Criar contrato", "Adicionar", "Lançar despesa"]) expect(BOTAO_CRIAR.test(t)).toBe(true);
    for (const t of ["Exportar", "Ver novos", "Filtros"]) expect(BOTAO_CRIAR.test(t)).toBe(false);
  });
});

describe("robô: PDFs e exportações", () => {
  it("acha acento quebrado e valor vazado, sem pegar texto certo", () => {
    expect(ACENTO_QUEBRADO.test("ManutenÃ§Ã£o")).toBe(true);
    expect(ACENTO_QUEBRADO.test("Relat\uFFFDrio")).toBe(true);
    expect(ACENTO_QUEBRADO.test("Manutenção preventiva — São Paulo")).toBe(false);
    expect(VALOR_VAZADO.test("Cliente: undefined")).toBe(true);
    expect(VALOR_VAZADO.test('"1";"NaN";"x"')).toBe(true);
    expect(VALOR_VAZADO.test("Undefinido não; NaNi")).toBe(false);
  });
  it("palavra para fora da página (pdftotext -bbox)", () => {
    const html = `<page width="595" height="842"><word xMin="10" yMin="10" xMax="50" yMax="20">dentro</word><word xMin="580" yMin="10" xMax="640" yMax="20">fora</word></page>`;
    expect(palavrasForaDaPagina(html)).toEqual([{ pagina: 1, palavra: "fora" }]);
  });
  it("lê o Excel que o sistema gera e conta as linhas sem o cabeçalho", () => {
    const buf = gerarXlsx([{ nome: "Clientes", linhas: [["Nome", "Cidade"], ["Clínica Vitta", "Goiânia"], ["Hotel & Cia", "Brasília"]] }]);
    expect(lerXlsx(buf)[0]).toEqual([["Nome", "Cidade"], ["Clínica Vitta", "Goiânia"], ["Hotel & Cia", "Brasília"]]);
    expect(conferirArquivo(buf, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toEqual({ problemas: [], linhas: 2 });
  });
  it("CSV: aspas, quebra de linha dentro das aspas, BOM e colunas tortas", () => {
    expect(lerCsvBruto('\uFEFF"a";"b"\n"1";"linha\ncom quebra"\n')).toEqual([["a", "b"], ["1", "linha\ncom quebra"]]);
    expect(conferirArquivo(Buffer.from('\uFEFF"a";"b"\n"1";"2"\n'), "text/csv")).toEqual({ problemas: [], linhas: 1 });
    const r = conferirArquivo(Buffer.from('"a";"b"\n"1";"2";"3"\n'), "text/csv");
    expect(r.problemas.join(" ")).toMatch(/sem BOM/);
    expect(r.problemas.join(" ")).toMatch(/1 linha\(s\) com número de colunas/);
  });
  it("o total da tela (Mostrando 1–50 de 1.234)", () => {
    expect(totalDaFaixa("Mostrando 1–50 de 1.234 ordens de serviço")).toBe(1234);
    expect(totalDaFaixa(null)).toBeNull();
  });
});

describe("robô: rotinas com o relógio simulado", () => {
  it("os instantes andam só para a frente e cobrem a virada em Brasília", () => {
    const t = CENARIOS.map((c) => Date.parse(c.agora));
    expect(t).toEqual([...t].sort((a, b) => a - b));
    const virada = CENARIOS.find((c) => c.id === "virada-ano-br")!;
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(virada.agora))).toBe("2026-12-31");
    expect(virada.agora.startsWith("2027-01-01")).toBe(true);
  });
  it("a conta vencida é lida da coluna Situação e conta os dias por Brasília", () => {
    const l = (situacao: string, vencimento: string) => ({ "Número": "CR-1", "Situação": situacao, Vencimento: vencimento });
    expect(vencidosErrados([l("Vencido 7 dias", "24/12/2026"), l("Recebido", "01/12/2026"), l("A receber", "31/12/2026")], "2026-12-31")).toMatchObject({ linhas: [{}], erradas: [] });
    expect(vencidosErrados([l("Vencido 8 dias", "24/12/2026")], "2026-12-31").erradas).toHaveLength(1);
    expect(vencidosErrados([l("A receber", "31/12/2026")], "2027-01-01").erradas).toHaveLength(1);
  });
  it("a segunda rodada não pode criar nada; falha é falha", () => {
    const r = { ok: true, horizonte: { contratos: 5, previsoes: 2, falhas: 0 }, enviados: 0, empresas: 3, faturarMes: 1 };
    expect(contadores(r)).toMatchObject({ "horizonte.previsoes": 2, empresas: 3 });
    expect(criadosDeNovo(r)).toEqual([["horizonte.previsoes", 2], ["faturarMes", 1]]);
    expect(falhasDe({ falhas: 1, erros: 0 })).toEqual([["falhas", 1]]);
  });
  it("dias de atraso pelo dia civil", () => {
    expect(diasDesde("14/12/2026", "2026-12-31")).toBe(17);
    expect(diasDesde("28/02/2028", "2028-02-29")).toBe(1);
  });
});

describe("robô: relógio simulado do servidor", () => {
  it("Date começa no instante pedido; UTC, parse e instanceof continuam", () => {
    const saida = execFileSync(process.execPath, ["-r", path.resolve("tests/robo/relogio.cjs"), "-e",
      "const fs=require('fs');console.log(JSON.stringify([new Date().toISOString().slice(0,16), typeof Date.UTC, Date.parse('2020-01-01T00:00:00Z'), fs.statSync('.').mtime instanceof Date, new Date(0).getTime()]))"],
      { env: { ...process.env, ROBO_RELOGIO: "2027-01-01T02:30:00Z" }, encoding: "utf8" });
    expect(JSON.parse(saida)).toEqual(["2027-01-01T02:30", "function", 1577836800000, true, 0]);
  });
});

describe("robô: e-mails", () => {
  it("acha variável sobrando, valor vazado e palavra repetida no assunto", () => {
    expect(problemasDoEmail({ subject: "PMOC PMOC 2026 — Polar", html: "<p>Olá {{cliente_nome}}, valor undefined</p>", to: "a@b.exemplo" })).toEqual([
      'palavra repetida no assunto: "PMOC PMOC"', "variável sobrando no corpo: {{cliente_nome}}", 'valor vazado no corpo: "undefined"',
    ]);
    expect(problemasDoEmail({ subject: "Ordem de serviço OS-1 — Polar", html: "<p>Olá Ana, segue a OS.</p>", to: "a@b.exemplo" })).toEqual([]);
  });
  it("texto e links do HTML", () => {
    const html = '<style>p{}</style><p>Valor&nbsp;R$ 10 &amp; mais</p><a href="http://localhost:3396/x?a=1&amp;b=2">Ver</a>';
    expect(textoDoHtml(html)).toBe("Valor R$ 10 & mais Ver");
    expect(linksDoHtml(html)).toEqual(["http://localhost:3396/x?a=1&b=2"]);
  });
});

describe("robô: dados extremos", () => {
  it("o nome extremo tem 200 letras no máximo, com acento, cedilha e emoji", () => {
    expect(NOME_EXTREMO.length).toBeLessThanOrEqual(200);
    expect(NOME_EXTREMO.length).toBeGreaterThan(150);
    expect(NOME_EXTREMO).toMatch(/ção/);
    expect(NOME_EXTREMO).toMatch(/\p{Extended_Pictographic}/u);
  });

  it("o CSV de 1.000 clientes tem cabeçalho, BOM e documentos válidos e únicos", () => {
    const linhas = csvDeClientes(1000).replace(/^\uFEFF/, "").trim().split("\n");
    expect(csvDeClientes(1).startsWith("\uFEFF")).toBe(true);
    expect(linhas[0]).toBe("nome;cnpj_cpf;cidade;estado");
    expect(linhas).toHaveLength(1001);
    const docs = linhas.slice(1).map((l) => l.split(";")[1]);
    expect(new Set(docs).size).toBe(1000);
    expect(linhas[1]).toMatch(/^Robô Lote 0000;/);
  });
});

describe("robô: desempenho", () => {
  const rotas = [
    { padrao: "/clientes", area: "interno", dinamica: false },
    { padrao: "/clientes/[id]", area: "interno", dinamica: true },
    { padrao: "/medicoes/[id]", area: "interno", dinamica: true },
    { padrao: "/docs/[...slug]", area: "interno", dinamica: true },
    { padrao: "/portal/dashboard", area: "portal", dinamica: false },
  ];
  const perfil = { areas: ["interno"], principais: ["/dashboard"] };

  it("mede as estáticas e as de detalhe que o seed resolve, nunca com id falso", () => {
    const telas = telasDoPerfil(rotas, perfil, { cliente: "c1" });
    expect(telas.map((t) => t.url)).toEqual(["/clientes", "/clientes/c1"]);
    expect(telasDoPerfil(rotas, perfil, { cliente: "c1" }, true)).toEqual([{ padrao: "/dashboard", url: "/dashboard" }]);
  });

  it("os GETs da API: sem os de fora, sem streaming e sem id falso", () => {
    const gets = getsDaApi([
      { rota: "/api/clientes", metodo: "GET" }, { rota: "/api/clientes", metodo: "POST" },
      { rota: "/api/clientes/[id]", metodo: "GET" }, { rota: "/api/cron/x", metodo: "GET" },
      { rota: "/api/configuracoes/exportar-dados/baixar", metodo: "GET" }, { rota: "/api/coisa/[id]", metodo: "GET" },
    ], { cliente: "c1" });
    expect(gets.map((g) => g.url)).toEqual(["/api/clientes", "/api/clientes/c1"]);
  });

  it("o limite da consulta: 1 s, ou 3 s quando monta arquivo", () => {
    expect(limiteDaApi("/api/clientes")).toBe(1000);
    expect(limiteDaApi("/api/contas-receber/exportar")).toBe(3000);
    expect(limiteDaApi("/api/pmoc/[id]/pdf")).toBe(3000);
    expect(seg(1234)).toBe("1,2 s");
  });
});

describe("robô: acessibilidade", () => {
  it("descreve o elemento sem id nem número: o mesmo componente em telas diferentes vira um achado", () => {
    const a = descreverElemento({ tag: "a", href: "/clientes/cmxkuce0k009y7draz1ia6wqf/editar", icone: "lucide-pencil" });
    const b = descreverElemento({ tag: "a", href: "/clientes/cmxkucfyb03sp7dradhz21qat/editar", icone: "lucide-pencil" });
    expect(a).toBe("a para /clientes/:id/editar ícone pencil");
    expect(a).toBe(b);
    expect(descreverElemento({ tag: "span", dados: ["data-os-linha=true"], texto: "OS-1234" })).toBe('span [data-os-linha=true] "OS-n"');
    expect(hrefGenerico("/ordens/42?aba=x")).toBe("/ordens/:id");
  });

  it("agrupa as ocorrências por regra e elemento, com as telas", () => {
    const g = agruparOcorrencias([
      { regra: "button-name", elemento: "button ícone x", tela: "/a" },
      { regra: "button-name", elemento: "button ícone x", tela: "/b" },
      { regra: "button-name", elemento: "button ícone x", tela: "/b" },
      { regra: "label", elemento: "input", tela: "/a" },
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ regra: "button-name", telas: ["/a", "/b"] });
  });

  it("agrupa o contraste ruim pela cor do texto (a correção é no token da cor)", () => {
    const oc = (tela: string, elemento: string, extra: string) => ({ regra: "color-contrast", tela, elemento, extra });
    const g = agruparContraste([
      oc("/a", "span x", "texto #8a94a6 sobre #ffffff: 3.05:1 (mínimo 4.5:1)"),
      oc("/b", "span y", "texto #8a94a6 sobre #f7f8fa: 2.87:1 (mínimo 4.5:1)"),
      oc("/b", "td z", "texto #15803d sobre #e8f2ec: 4.38:1 (mínimo 4.5:1)"),
      { regra: "label", tela: "/a", elemento: "input", extra: "" },
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ cor: "#8a94a6", total: 2, pior: 2.87, melhor: 3.05, fundos: ["#ffffff", "#f7f8fa"], telas: ["/a", "/b"] });
    expect(corDoTexto({ extra: "texto #64748b sobre #fff: 4:1" })).toBe("#64748b");
  });

  it("reconhece os botões que abrem diálogo pelo texto", () => {
    for (const t of ["Novo cliente", "+ Nova OS", "Adicionar item", "Filtros"]) expect(ABRE_DIALOGO.test(t)).toBe(true);
    for (const t of ["Salvar", "Excluir", "Novidades"]) expect(ABRE_DIALOGO.test(t)).toBe(false);
  });
});

describe("robô: celular de verdade (WebKit)", () => {
  it("lê os Set-Cookie com Secure (o WebKit os descarta em http://localhost) e deixa de fora os outros e os que apagam", () => {
    const cookies = cookiesSegurosDaResposta([
      { name: "content-type", value: "text/html" },
      { name: "Set-Cookie", value: "frivo.portal-session-token=abc=1; Path=/; Expires=Wed, 01 Jan 2031 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax\nauthjs.csrf-token=x; Path=/; HttpOnly; SameSite=Lax" },
      { name: "set-cookie", value: "velho=; Path=/; Max-Age=0; Secure" },
    ]);
    expect(cookies).toEqual([{ name: "frivo.portal-session-token", value: "abc=1", path: "/", expires: Math.floor(Date.parse("2031-01-01T00:00:00Z") / 1000), httpOnly: true, sameSite: "Lax" }]);
  });

  it("o ruído do service worker bloqueado vale nas duas redações (Chromium e WebKit)", () => {
    expect(ehRuidoExcecao("TypeError: Cannot read properties of undefined (reading 'waiting')")).toBe(true);
    expect(ehRuidoExcecao("Unhandled Promise Rejection: TypeError: undefined is not an object (evaluating 'c.fn.waiting')")).toBe(true);
    expect(ehRuidoExcecao("TypeError: undefined is not an object (evaluating 'pedido.itens')")).toBe(false);
  });

  it("cobre o app do técnico e o portal", () => {
    expect(PERFIS_CELULAR).toEqual(["tecnico", "portal-admin", "portal-local"]);
  });

  it("lê os problemas da tela no formato de comparar", () => {
    const p = problemasDaTela({ branca: false, rolagem: "largura 420px em 390px", cortado: null, imagens: ["/x.png"] }, [{ tipo: "erro-console", detalhe: "x" }], 200);
    expect(p.map((x) => x.tipo)).toEqual(["rolagem-horizontal", "imagem-quebrada", "erro-console"]);
    expect(problemasDaTela(null, [], 500)[0].tipo).toBe("erro-servidor");
    expect(problemasDaTela({ naoEncontrada: true }, [], 200)[0].tipo).toBe("nao-encontrada");
  });

  it("achado é só o que dá errado no Safari e não no Chrome (a mensagem de erro de cada motor é outra)", () => {
    const safari = [
      { tipo: "erro-nao-tratado", detalhe: "TypeError: undefined is not an object" },
      { tipo: "rolagem-horizontal", detalhe: "largura 412px em 390px" },
      { tipo: "imagem-quebrada", detalhe: "/a.heic" },
    ];
    const chrome = [
      { tipo: "erro-nao-tratado", detalhe: "TypeError: Cannot read properties of undefined" },
      { tipo: "rolagem-horizontal", detalhe: "largura 405px em 390px" },
    ];
    const { so, comuns } = soNoWebkit(safari, chrome);
    expect(so).toEqual([{ tipo: "imagem-quebrada", detalhe: "/a.heic" }]);
    expect(comuns).toHaveLength(2);
  });
});

describe("robô: reaplicar as exceções ao relatório gravado", () => {
  const relatorio = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../docs/varredura/robo/relatorio.json"), "utf8"));

  it("desfaz o agrupamento: uma ocorrência por perfil e tela, com o print na mesma ordem", () => {
    const occ = ocorrenciasDoJson({ achados: [{ perfil: "admin", tela: "1440", padrao: "/x", caminho: "/x", modulo: "x", tipo: "botao-sem-acao", detalhe: "Lista [button]", titulo: "t", gravidade: "leve", onde: ["admin 1440", "financeiro 390"], prints: ["a.png", "b.png"] }] });
    expect(occ).toEqual([
      { perfil: "admin", tela: "1440", padrao: "/x", caminho: "/x", modulo: "x", tipo: "botao-sem-acao", detalhe: "Lista [button]", print: "a.png" },
      { perfil: "financeiro", tela: "390", padrao: "/x", caminho: "/x", modulo: "x", tipo: "botao-sem-acao", detalhe: "Lista [button]", print: "b.png" },
    ]);
  });

  it("refazer o relatório gravado dá o mesmo relatório (ida e volta)", () => {
    const md = fs.readFileSync(path.resolve(__dirname, "../../docs/varredura/robo/relatorio.md"), "utf8");
    const { md: refeito } = montarRelatorio(resultadoDoJson(relatorio, md), { excecoes: EXCECOES });
    expect(refeito + "\n").toBe(md);
  });

  it("o 404 do código IBGE e o 409 da conta paga na competência estão aceitos, com motivo", () => {
    const aceitos = relatorio.aceitos.map((a: { padrao: string; detalhe: string; motivoAceito: string }) => `${a.padrao} ${a.detalhe}`);
    expect(aceitos.some((a: string) => a.startsWith("/configuracoes/dados-fiscais GET /api/fiscal/municipio → 404"))).toBe(true);
    expect(aceitos.some((a: string) => /^\/financeiro\/competencia GET \/api\/contas-pagar\/[^/]+\/editar → 409/.test(a))).toBe(true);
    expect(excecaoDe({ tipo: "requisicao-com-erro", padrao: "/financeiro/competencia", perfil: "admin", tela: "1440", detalhe: "GET /api/contas-pagar/abc/editar → 500" })).toBeUndefined();
  });
});
