// @vitest-environment happy-dom
/**
 * App do técnico — foto de perfil no cabeçalho e Perfil enxuto:
 *  - o topo do app e o cabeçalho do Perfil mostram a FOTO de perfil; sem foto, as INICIAIS (antes era
 *    um ícone vazio); trocar a foto em "Meus dados" atualiza os dois na hora, sem recarregar;
 *  - a foto vem de "Meus dados › Foto de perfil" e, na falta dela, do cadastro do colaborador;
 *  - o card "App de rota" saiu da frente do Perfil: a escolha fica dentro de "Meus dados"
 *    (Preferências), e o botão de rota das OS continua igual.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { PRESETS } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams(),
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
}));
// "Meus dados" (tela do painel reaproveitada): aqui basta saber a foto que ela recebeu e simular a troca
vi.mock("@/components/perfil/perfil-client", () => ({
  PerfilClient: ({ initial, onAvatar, emailSomenteLeitura }: { initial: { avatar: string | null }; onAvatar?: (a: string) => void; emailSomenteLeitura?: boolean }) =>
    createElement("div", { "data-meus-dados": "", "data-foto-inicial": initial.avatar ?? "", "data-email-somente-leitura": String(!!emailSomenteLeitura) },
      createElement("button", { type: "button", "data-trocar-foto": "", onClick: () => onAvatar?.("data:image/jpeg;base64,NOVA") }, "Salvar foto")),
}));

const FOTO = "data:image/jpeg;base64,FOTO-DO-JOAO";
const perfilInicial = { nome: "João Silva", email: "joao@clima.com", avatar: null, empresaNome: "Clima Total", perfilNome: null, cargo: "Técnico" };
const usuario = (extra: Record<string, unknown> = {}) => ({ id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true, ...extra });

let root: Root; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/tecnico/perfil"), import("@/components/tecnico/rota")]); }, 120_000);
beforeEach(async () => {
  (await import("@/lib/push")).esquecerChaveDoServidor(); // a chave fica guardada na página; cada teste troca a do servidor
  (globalThis as any).indexedDB = new IDBFactory();
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ tecnico: null, dia: "2026-12-05", atividades: [], anteriores: [] }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); });

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg: string) { for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function abrirApp(u: Record<string, unknown>, vista = "") {
  window.history.replaceState(null, "", `/tecnico${vista}`);
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(AppTecnico, { usuario: u as any, config: CONFIG_APP_PADRAO, perfilInicial })); });
  await esperarAte(() => !!$("[data-vista]"), "app carregado");
}

describe("topo do app: quem está logado", () => {
  // Nova tela inicial (direção A, 20/12): no Meu dia o topo fica sem a marca, os ícones e a foto (que já está em
  // Perfil); nas outras abas (aqui, a Agenda) o topo continua como era
  it("no Meu dia o topo não tem a foto, a marca nem os ícones sem nome", async () => {
    await abrirApp(usuario({ avatar: FOTO }));
    expect($("[data-topo-app]")!.hasAttribute("data-topo-inicio")).toBe(true);
    expect($("[data-avatar-topo], [data-marca-topo], [data-topo-app] [data-sync]")).toBeNull();
    expect(texto($("[data-cabecalho-inicio] h1"))).toBe("Hoje");
  });

  it("com foto de perfil: mostra a FOTO; toca e abre o Perfil; alvo de toque de 44 px", async () => {
    await abrirApp(usuario({ avatar: FOTO }), "?ver=agenda");
    const topo = $("[data-avatar-topo]")!;
    expect(topo.querySelector("img")!.getAttribute("src")).toBe(FOTO);
    expect(topo.querySelector("img")!.getAttribute("alt")).toBe("João Silva");
    expect(topo.getAttribute("aria-label")).toBe("Perfil de João Silva");
    expect(topo.className).toContain("touch-target");
    expect(topo.hasAttribute("data-com-foto")).toBe(true);
    await clicar(topo);
    expect(window.location.search).toBe("?ver=perfil");
    expect($("[data-vista]")!.getAttribute("data-vista")).toBe("perfil");
  });

  it("sem foto: as INICIAIS (primeiro e último nome) — nunca um avatar vazio", async () => {
    await abrirApp(usuario({ avatar: null }), "?ver=agenda");
    const topo = $("[data-avatar-topo]")!;
    expect(topo.querySelector("img")).toBeNull();
    expect(texto(topo)).toBe("JS");
    expect(topo.hasAttribute("data-com-foto")).toBe(false);
  });

  it("iniciais: nome composto usa primeiro + último; um nome só usa as duas primeiras letras; sem a foto no cadastro antigo também", async () => {
    await abrirApp(usuario({ nome: "Carlos Eduardo de Oliveira" }), "?ver=agenda"); // `avatar` ausente (página antiga guardada no aparelho)
    expect(texto($("[data-avatar-topo]"))).toBe("CO");
    await esperar(20); // a 1ª rodada do motor termina antes de desmontar (o banco fecha no unmount)
    act(() => root.unmount()); document.body.innerHTML = "";
    await abrirApp(usuario({ nome: "Marina" }), "?ver=agenda");
    expect(texto($("[data-avatar-topo]"))).toBe("MA");
  });

  it("o indicador de sincronização continua no topo, ao lado da foto (fora do Meu dia)", async () => {
    await abrirApp(usuario({ avatar: FOTO }), "?ver=agenda");
    const cabecalho = $("header")!;
    expect(cabecalho.querySelector("[data-sync]")).toBeTruthy();
    expect(texto(cabecalho)).toContain("Frivo");
  });
});

describe("Perfil novo (PR B): faixa, grupos e linhas que abrem a sua tela", () => {
  /** [título do grupo, rótulos das linhas] — na ordem da tela */
  const grupos = () => $$("[data-vista='perfil'] [data-grupo-perfil]").map((g) => [texto(g.querySelector("h2")), [...g.querySelectorAll("[data-rotulo-linha]")].map((l) => texto(l))]);
  const linha = (id: string) => $(`[data-linha-perfil='${id}']`);
  const valor = (id: string) => texto(linha(id)?.querySelector("[data-valor-linha]") ?? null);

  it("faixa do alto: a mesma foto (ou as iniciais), com nome, função e empresa (por peso, sem '·'); o estado do aparelho fica só no topo (P-24)", async () => {
    await abrirApp(usuario({ avatar: FOTO }), "?ver=perfil");
    expect($("[data-avatar-perfil] img")!.getAttribute("src")).toBe(FOTO);
    const faixa = $("[data-faixa-perfil]")!;
    expect(texto(faixa)).toBe("João SilvaTécnicoClima Total");
    expect(texto($("[data-cargo-perfil] [data-cargo]"))).toBe("Técnico");
    expect(texto($("[data-cargo-perfil] [data-empresa]"))).toBe("Clima Total");
    expect(texto(faixa)).not.toContain("·");
    // P-24 (g4-28): sem ponto, rótulo nem hora da sincronização na faixa; o ícone do topo mostra o mesmo estado
    expect($("[data-estado-aparelho]")).toBeNull();
    expect(faixa.querySelector("[data-ponto-estado]")).toBeNull();
    expect($("[data-hora-sync]")).toBeNull();
    expect($("[data-topo-app] [data-sync]")!.getAttribute("data-sync")).toBeTruthy();
    expect(texto(faixa)).not.toContain("joao@clima.com"); // o e-mail de login fica em Meus dados
    // A faixa não é mais botão (não abre nada): a Sincronização tem a linha dela
    expect(faixa.tagName).toBe("SECTION");
    expect(faixa.querySelector("button, a, svg")).toBeNull();
    act(() => root.unmount()); document.body.innerHTML = "";
    await abrirApp(usuario(), "?ver=perfil");
    expect($("[data-avatar-perfil] img")).toBeNull();
    expect(texto($("[data-avatar-perfil]"))).toBe("JS");
  });

  it("os grupos, na ordem: Meu dinheiro e Conta — e o Sair separado no fim; sem checklist, sem sanfona nem 'Trocar senha' solto", async () => {
    await abrirApp(usuario(), "?ver=perfil");
    // Empresa sem comissão (a API não diz ativo): sem Comissões. Quem não conta estoque: "Meu trabalho" some inteiro.
    // Avisos tem a linha dela sempre, mesmo sem push neste teste (aí a tela explica)
    expect(grupos()).toEqual([
      ["Meu dinheiro", ["Despesas", "Dados de pagamento"]],
      ["Conta", ["Meus dados", "Minha assinatura", "Avisos", "App de rota", "Sincronização"]],
    ]);
    expect(texto()).not.toMatch(/checklist/i);
    expect(texto()).not.toContain("Meu trabalho");
    const vista = $("[data-vista='perfil']")!;
    expect(vista.lastElementChild!.hasAttribute("data-sair")).toBe(true);
    expect(texto(vista.lastElementChild)).toBe("Sair");
    // Direção A: um abrir/fechar só, o "Mais opções" (as linhas não abrem nada dentro da lista: abrem a tela delas)
    expect(vista.querySelectorAll("[aria-expanded]")).toHaveLength(1);
    expect(vista.querySelector("[aria-expanded]")!.hasAttribute("data-abrir-mais-opcoes")).toBe(true);
    expect($("[data-preferencia-rota]")).toBeNull();
    expect($("[data-painel-sync]")).toBeNull(); // o painel da sincronização vive na tela dele
    expect(texto()).not.toContain("Trocar senha"); // a troca de senha vive só em Meus dados › Segurança
    // Um só padrão de linha: ícone, rótulo, (valor) e seta, com 44 px
    for (const l of $$("[data-linha-perfil]")) {
      expect(l.querySelector("svg"), l.getAttribute("data-linha-perfil")!).toBeTruthy();
      expect(l.querySelector("[data-rotulo-linha]")).toBeTruthy();
      expect(l.className).toContain("touch-target");
    }
  });

  it("App de rota: a linha mostra o app escolhido; a tela dele tem as três opções, 44 px, e grava neste aparelho", async () => {
    await abrirApp(usuario(), "?ver=perfil");
    expect(valor("rota")).toBe("Perguntar");
    await clicar(linha("rota"));
    expect(window.location.search).toBe("?ver=perfil&sec=rota");
    expect(texto($("[data-topo-subtela] h1"))).toBe("App de rota");
    expect(texto($("[data-voltar-subtela]"))).toBe("Perfil");
    const pref = $("[data-preferencia-rota]")!;
    expect(texto(pref)).toContain("App que abre em “Como chegar”, neste aparelho.");
    const opcoes = [...pref.querySelectorAll("[data-opcao-rota]")] as HTMLElement[];
    expect(opcoes.map((o) => [o.getAttribute("data-opcao-rota"), texto(o), o.className.includes("touch-target")])).toEqual([
      ["perguntar", "Perguntar", true], ["google", "Google Maps", true], ["waze", "Waze", true],
    ]);
    expect(opcoes[0].getAttribute("aria-pressed")).toBe("true"); // padrão: perguntar
    await clicar(opcoes[2]);
    expect(window.localStorage.getItem("frivo:app-rota")).toBe("waze");
    expect(opcoes[2].getAttribute("aria-pressed")).toBe("true");
    await clicar($("[data-voltar-subtela]"));
    expect(window.location.search).toBe("?ver=perfil");
    expect(valor("rota")).toBe("Waze");
    await clicar(linha("rota"));
    await clicar($("[data-opcao-rota='perguntar']"));
    expect(window.localStorage.getItem("frivo:app-rota")).toBeNull();
  });

  it("Avisos: com push na empresa, a linha aparece em Conta com o estado neste aparelho", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url) === "/api/push/chave") return new Response(JSON.stringify({ ligado: true, chave: "BChaveFicticia" }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ tecnico: null, dia: "2026-12-05", atividades: [], anteriores: [] }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    await abrirApp(usuario(), "?ver=perfil");
    await esperarAte(() => !!valor("avisos"), "estado dos avisos neste aparelho");
    expect(grupos().find(([g]) => g === "Conta")![1]).toEqual(["Meus dados", "Minha assinatura", "Avisos", "App de rota", "Sincronização"]);
    expect(["Ligados", "Desligados", "Bloqueados", "Instalar o app", "Sem suporte"]).toContain(valor("avisos"));
    await clicar(linha("avisos"));
    expect(window.location.search).toBe("?ver=perfil&sec=avisos");
    expect(texto($("[data-topo-subtela] h1"))).toBe("Avisos");
  });

  it("P-24: a linha Sincronização (em Conta, sem valor) abre a Sincronização (com voltar para o Perfil)", async () => {
    await abrirApp(usuario(), "?ver=perfil");
    expect(texto(linha("sincronizacao"))).toBe("Sincronização");
    expect(linha("sincronizacao")!.querySelector("[data-valor-linha]")).toBeNull();
    await clicar(linha("sincronizacao"));
    expect(window.location.search).toBe("?ver=perfil&sec=sincronizacao");
    expect(texto($("[data-topo-subtela] h1"))).toBe("Sincronização");
    expect($("[data-painel-sync]")).toBeTruthy();
    await clicar($("[data-voltar-subtela]"));
    expect($("[data-faixa-perfil]")).toBeTruthy();
  });

  it("A18 (auditoria 05/12): SESSÃO EXPIRADA — o 'Entre de novo' do topo abre a Sincronização com 'Entrar de novo' (nada se perde)", async () => {
    const { signOut } = await import("next-auth/react");
    vi.mocked(signOut).mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: "Sessão expirada" }), { status: 401, headers: { "content-type": "application/json" } })));
    await abrirApp(usuario());
    // No Meu dia, o aviso da tela (o topo não tem mais o ícone): "Entre de novo" e "Ver"
    await esperarAte(() => !!$("[data-aviso-conexao='sessao']"), "aviso da sessão expirada");
    expect(texto($("[data-aviso-conexao='sessao'] p"))).toBe("Entre de novo. Sessão expirada. Nada foi perdido.");
    await clicar($("[data-aviso-conexao='sessao'] [data-ver-sincronizacao]"));
    expect(window.location.search).toBe("?ver=perfil&sec=sincronizacao");
    // "Sincronizar agora" só daria 401 de novo: no lugar, a saída de verdade
    expect($("[data-sincronizar]")).toBeNull();
    expect(texto($("[data-explica-entrar]"))).toBe("Nada se perde: o que está no aparelho continua guardado e sobe depois que você entrar.");
    await clicar($("[data-entrar-de-novo]"));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/login?callbackUrl=%2Ftecnico&motivo=expirou" });
  });

  it("trocar a foto em 'Meus dados' atualiza o topo e a faixa do Perfil NA HORA (sem recarregar)", async () => {
    await abrirApp(usuario({ avatar: FOTO }), "?ver=perfil");
    await clicar(linha("dados"));
    expect(window.location.search).toBe("?ver=perfil&sec=dados");
    expect($("[data-meus-dados]")!.getAttribute("data-foto-inicial")).toBe(FOTO); // "Foto de perfil" abre com a foto atual
    // Leva G: o perfil não tem mais faixa grudada no topo (o "topoFixo" saiu); no app, o e-mail de login segue só leitura
    expect($("[data-meus-dados]")!.getAttribute("data-email-somente-leitura")).toBe("true");
    await clicar($("[data-trocar-foto]"));
    expect($("[data-avatar-topo] img")!.getAttribute("src")).toBe("data:image/jpeg;base64,NOVA");
    await clicar($("[data-voltar-subtela]"));
    expect($("[data-avatar-perfil] img")!.getAttribute("src")).toBe("data:image/jpeg;base64,NOVA");
  });

  it("quem não tinha foto e coloca uma: as iniciais dão lugar à foto", async () => {
    await abrirApp(usuario(), "?ver=perfil");
    expect(texto($("[data-avatar-topo]"))).toBe("JS");
    await clicar([...document.querySelectorAll("button")].find((b) => texto(b) === "Meus dados"));
    await clicar($("[data-trocar-foto]"));
    expect($("[data-avatar-topo] img")).toBeTruthy();
    expect(texto($("[data-avatar-topo]"))).toBe("");
  });
});

describe("botão de rota das OS: igual a antes", () => {
  // O link abre o app de mapas: no teste, a navegação em si é barrada (depois de o app tratar o toque)
  const semNavegar = (e: Event) => e.preventDefault();
  beforeEach(() => window.addEventListener("click", semNavegar));
  afterEach(() => window.removeEventListener("click", semNavegar));

  async function montarRota() {
    const { BotaoRota } = await import("@/components/tecnico/rota");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(BotaoRota, { rota: "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=-23.5%2C-46.6" })); });
    await esperar();
  }

  it("sem preferência pergunta o app e lembra; o aviso diz onde trocar agora (Perfil › App de rota)", async () => {
    await montarRota();
    expect(texto($("[data-rota]"))).toBe("Como chegar");
    await clicar($("[data-rota]"));
    // A18: o aviso no (i), embaixo dos apps (fora do meio da tela)
    const dica = $("[data-escolher-rota] [data-dica]")!;
    expect(texto(document.getElementById(dica.getAttribute("aria-describedby")!))).toBe("O app escolhido fica lembrado neste aparelho. Troque em Perfil › App de rota.");
    expect(texto($("[data-escolher-rota]"))).toBe("Google Maps Waze");
    await clicar($('[data-abrir-rota="waze"]'));
    expect(window.localStorage.getItem("frivo:app-rota")).toBe("waze");
  });

  it("com a preferência gravada, abre direto no app escolhido", async () => {
    window.localStorage.setItem("frivo:app-rota", "waze");
    await montarRota();
    expect($("[data-rota]")!.getAttribute("data-app-rota")).toBe("waze");
    expect($("[data-rota]")!.getAttribute("href")).toContain("waze.com");
  });
});

describe("de onde vem a foto (página do app)", () => {
  const sessao = vi.hoisted(() => ({ atual: null as any }));
  const banco = vi.hoisted(() => ({ usuario: null as any, tecnico: null as any, consultasTecnico: [] as any[], participa: 0, consultasParticipa: [] as any[] }));
  const visto = vi.hoisted(() => ({ props: null as any }));
  vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
  vi.mock("@/lib/prisma", () => ({
    prisma: {
      usuario: { findUnique: async () => banco.usuario },
      tecnico: { findFirst: async (q: any) => { banco.consultasTecnico.push(q); return banco.tecnico; } },
      configuracao: { findUnique: async () => null },
      // CHAT-1.3: o nome e a imagem da conversa (sem linha: o padrão "Escritório")
      $queryRaw: async () => [],
      // A página também pergunta se o colaborador deste login participa do Desempenho (aba do app)
      desempenhoParticipante: { count: async (q: any) => { banco.consultasParticipa.push(q); return banco.participa; } },
    },
  }));
  /** Só as consultas da FOTO do cadastro (a página também procura o colaborador do login, pelo id ou pelo e-mail). */
  const consultasDaFoto = () => banco.consultasTecnico.filter((q) => q.select?.avatar);

  async function propsDoApp() {
    const { default: Pagina } = await import("@/app/tecnico/page");
    const arvore: any = await Pagina({ searchParams: Promise.resolve({}) });
    const achar = (n: any): any => (!n || typeof n !== "object" ? null : Array.isArray(n) ? n.map(achar).find(Boolean) ?? null : n.props?.usuario && n.props?.perfilInicial ? n.props : achar(n.props?.children));
    return achar(arvore);
  }
  beforeEach(() => {
    banco.consultasTecnico = []; banco.consultasParticipa = []; banco.participa = 0;
    sessao.atual = { user: { id: "uT", name: "João Silva", email: "joao@clima.com", empresaId: "e1", empresaNome: "Clima Total", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1", perfilNome: null } };
  });

  it("a de 'Meus dados › Foto de perfil' vale primeiro", async () => {
    banco.usuario = { avatar: "data:image/jpeg;base64,DO-USUARIO" }; banco.tecnico = { avatar: "data:image/jpeg;base64,DO-CADASTRO" };
    expect((await propsDoApp()).usuario.avatar).toBe("data:image/jpeg;base64,DO-USUARIO");
  });

  it("sem ela, a foto do cadastro do colaborador (da MESMA empresa); sem nenhuma, null → iniciais", async () => {
    banco.usuario = { avatar: null }; banco.tecnico = { avatar: "data:image/jpeg;base64,DO-CADASTRO" };
    const props = await propsDoApp();
    expect(props.usuario.avatar).toBe("data:image/jpeg;base64,DO-CADASTRO");
    expect(consultasDaFoto().at(-1).where).toEqual({ id: "t1", empresaId: "e1" });
    expect(props.perfilInicial.avatar).toBeNull(); // uma cópia só da foto na página: "Meus dados" pega do app
    banco.tecnico = { avatar: null };
    expect((await propsDoApp()).usuario.avatar).toBeNull();
  });

  it("usuário sem colaborador ligado: nem consulta o cadastro", async () => {
    sessao.atual.user.tecnicoId = null;
    banco.usuario = { avatar: null }; banco.tecnico = { avatar: "data:image/jpeg;base64,NAO-DEVE-USAR" };
    expect((await propsDoApp()).usuario.avatar).toBeNull();
    expect(consultasDaFoto()).toEqual([]);
  });

  it("'Desempenho' no app: só para o colaborador que participa (na empresa da sessão)", async () => {
    banco.usuario = { avatar: null }; banco.tecnico = { id: "t1", nome: "João Silva", avatar: null };
    banco.participa = 1;
    expect((await propsDoApp()).usuario.desempenho).toBe(true);
    expect(banco.consultasParticipa.at(-1).where).toEqual({ tecnicoId: "t1", empresaId: "e1" });
    banco.participa = 0;
    expect((await propsDoApp()).usuario.desempenho).toBe(false);
  });

  it("login sem colaborador ligado: sem 'Desempenho' e nem consulta a participação", async () => {
    banco.usuario = { avatar: null }; banco.tecnico = null; banco.participa = 1;
    expect((await propsDoApp()).usuario.desempenho).toBe(false);
    expect(banco.consultasParticipa).toEqual([]);
  });
});

/* ═════════════════════════ direção A (21/12): só o essencial à vista ═════════════════════════ */
describe("Perfil na direção A: o cartão escuro com nome, equipe e veículo; o resto recolhido em 'Mais opções'; o Sair à vista", () => {
  const RESPOSTA_PADRAO = { tecnico: null, dia: "2026-12-05", atividades: [], anteriores: [] };
  const comVinculos = (vinculos: unknown) => vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(
    JSON.stringify(String(url).startsWith("/api/tecnico/perfil") ? vinculos : RESPOSTA_PADRAO), { status: 200, headers: { "content-type": "application/json" } })));
  beforeEach(() => { window.sessionStorage.clear(); });

  it("o cartão escuro traz a equipe e o veículo (placa e modelo); o resto fica recolhido e o Sair, à vista", async () => {
    comVinculos({ equipes: ["Equipe Norte"], veiculo: { placa: "RVE4B21", modelo: "Fiat Strada" } });
    await abrirApp(usuario(), "?ver=perfil");
    await esperarAte(() => !!$("[data-vinculos-perfil]"), "equipe e veículo");
    const faixa = $("[data-faixa-perfil]")!;
    expect(faixa.className).toContain("bg-primary-800");
    expect(texto(faixa.querySelector("[data-equipe-perfil]"))).toBe("EquipeEquipe Norte");
    expect(texto(faixa.querySelector("[data-veiculo-perfil]"))).toBe("VeículoRVE4B21Fiat Strada");
    expect(texto(faixa.querySelector("[data-placa]"))).toBe("RVE4B21");
    // recolhido: as mesmas linhas, escondidas até o toque
    const abrir = $("[data-abrir-mais-opcoes]")!;
    expect(texto(abrir)).toBe("Mais opções");
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    expect(abrir.className).toContain("touch-target");
    expect($("[data-lista-mais-opcoes]")!.hidden).toBe(true);
    const vista = $("[data-vista='perfil']")!;
    expect(vista.lastElementChild!.hasAttribute("data-sair")).toBe(true);
    expect(texto(vista)).not.toMatch(/Toque|Aqui você/);
    await clicar(abrir);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-lista-mais-opcoes]")!.hidden).toBe(false);
    expect($$("[data-lista-mais-opcoes] [data-grupo-perfil]").map((g) => g.getAttribute("data-grupo-perfil"))).toEqual(["dinheiro", "conta"]);
  });

  it("aberto, fica aberto ao voltar de uma linha (na mesma sessão do app)", async () => {
    comVinculos({ equipes: [], veiculo: null });
    await abrirApp(usuario(), "?ver=perfil");
    await clicar($("[data-abrir-mais-opcoes]"));
    await clicar($("[data-linha-perfil='rota']"));
    expect(window.location.search).toBe("?ver=perfil&sec=rota");
    await clicar($("[data-voltar]") ?? $("[data-topo-subtela] button"));
    await esperarAte(() => !!$("[data-abrir-mais-opcoes]"), "de volta à lista");
    expect($("[data-abrir-mais-opcoes]")!.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-lista-mais-opcoes]")!.hidden).toBe(false);
  });

  it("sem equipe e sem veículo: 'Sem equipe' e 'Sem veículo'; empresa sem o módulo Veículos: a linha do veículo não aparece", async () => {
    comVinculos({ equipes: [], veiculo: null });
    await abrirApp(usuario(), "?ver=perfil");
    await esperarAte(() => !!$("[data-vinculos-perfil]"), "equipe e veículo");
    expect(texto($("[data-equipe-perfil]"))).toBe("EquipeSem equipe");
    expect(texto($("[data-veiculo-perfil]"))).toBe("VeículoSem veículo");
    await esperar(20);
    act(() => root.unmount()); document.body.innerHTML = "";
    comVinculos({ equipes: ["Equipe Norte", "Equipe Sul"] });
    await abrirApp(usuario(), "?ver=perfil");
    await esperarAte(() => texto($("[data-equipe-perfil]")) === "EquipeEquipe Norte, Equipe Sul", "duas equipes");
    expect($("[data-veiculo-perfil]")).toBeNull();
  });
});
