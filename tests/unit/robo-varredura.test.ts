/**
 * Robô de varredura (tests/robo): as partes puras — travas de segurança, ambiente do servidor, descoberta das rotas,
 * exceções e relatório. O robô em si (navegador) roda à parte: `npm run robo` / workflow robo-varredura.
 */
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { motivoBanco, motivoEndereco, exigirBancoDeTeste, hostLocal } from "../robo/seguranca.mjs";
import { ambienteDoServidor } from "../robo/servidor.mjs";
import { padraoDaPasta, regexDoPadrao, resolverDinamicas, descobrirRotas, areaDaRota, moduloDaRota, caminhoComTokenInexistente } from "../robo/rotas.mjs";
import { excecaoDe } from "../robo/excecoes.mjs";
import { montarRelatorio, normalizarDetalhe } from "../robo/relatorio.mjs";
import { cpfValido, cnpjValido, CADASTROS_FORA } from "../robo/formularios.mjs";
import { NUNCA_CLICAR } from "../robo/explorar.mjs";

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
