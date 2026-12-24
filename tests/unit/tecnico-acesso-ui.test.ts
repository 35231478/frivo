// @vitest-environment happy-dom
/**
 * Ficha do colaborador › Acesso ao app = o componente ÚNICO de convite (components/acesso/acesso-por-convite):
 *  - o caminho padrão é "Enviar convite" (POST convidar/e-mail); a situação aparece (sem acesso, convite enviado — quando,
 *    por quem, expira em —, expirado, ativo, bloqueado) com as ações de cada uma;
 *  - "Copiar link do convite" e "Enviar pelo WhatsApp" usam o link na memória (sem gerar outro) ou geram um novo,
 *    avisando que o anterior deixa de valer; a mensagem do WhatsApp não leva senha;
 *  - cancelar, bloquear, desbloquear; "Definir senha manualmente" recolhido em Avançado;
 *  - sem e-mail, nada de convite; erro do servidor sobre o e-mail cai no campo "E-mail de login".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const confirmacoes = vi.hoisted(() => ({ lista: [] as any[], resposta: true }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: () => {},
  confirmar: async (o: any) => { confirmacoes.lista.push(o); return confirmacoes.resposta; },
}));

let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const corpo = () => caixa.textContent ?? "";
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
}

const LINK = "http://localhost:3000/definir-senha?token=AYUsQbmCkmK3xzGwWFlfMrmpyLwKY3LETWe419vRiv0";
const ENVIADO = { enviadoEm: "2026-12-03T15:00:00.000Z", enviadoPor: "Ana Fictícia", expiraEm: "2026-12-06T15:00:00.000Z", emailEnviado: true };
const base = { email: "joao@ficticio.test", temLogin: true, acessoAtivo: true, role: "TECNICO", podeConvidar: true, convite: null };
const estado = (situacao: string, extra: Record<string, unknown> = {}) => ({ ...base, situacao, ...extra });

async function montar(inicial: any, outros: Record<string, unknown> = {}) {
  const { AcessoAppColaborador } = await import("@/components/forms/acesso-app-colaborador");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(AcessoAppColaborador, { tecnicoId: "t1", nome: "João Fictício", emailSalvo: "joao@ficticio.test", telefone: "(11) 99999-0001", empresaNome: "Clima Fictícia", inicial, ...outros }));
  });
  await flush();
}

let chamadas: { url: string; metodo: string; body: any }[] = [];
let resposta: (metodo: string, body: any) => { status?: number; json: any };
let abertas: { url: string; janela: any }[] = [];
let copiado: string[] = [];
beforeEach(() => {
  chamadas = []; abertas = []; copiado = []; confirmacoes.lista = []; confirmacoes.resposta = true;
  resposta = (metodo, body) => {
    if (body.acao === "convidar") return { json: { ...estado("CONVITE_ENVIADO", { convite: { ...ENVIADO, emailEnviado: body.canal !== "link" } }), link: LINK, expiraEm: ENVIADO.expiraEm, emailEnviado: body.canal !== "link" } };
    if (body.acao === "cancelar") return { json: estado("SEM_ACESSO", { acessoAtivo: false }) };
    if (metodo === "PUT") return { json: estado(body.acessoAtivo ? "ATIVO" : "BLOQUEADO", { acessoAtivo: body.acessoAtivo }) };
    return { json: {} };
  };
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    chamadas.push({ url: String(url), metodo: init?.method ?? "GET", body });
    const r = resposta(init?.method, body);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  window.open = vi.fn((url?: any) => { const janela = { location: { href: String(url ?? "") }, close: vi.fn() }; abertas.push({ url: String(url ?? ""), janela }); return janela as any; }) as any;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (t: string) => { copiado.push(t); }) } });
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

describe("Acesso ao app: convite por e-mail (o caminho padrão)", () => {
  it("sem acesso: “Enviar convite” manda o e-mail; a ficha mostra convite enviado — quando, por quem, expira em — e o link", async () => {
    await montar(estado("SEM_ACESSO", { temLogin: false, acessoAtivo: false, role: null }));
    expect($("[data-acesso-situacao]")?.textContent).toBe("Sem acesso");
    expect(($("[data-acesso-email]") as HTMLInputElement).value).toBe("joao@ficticio.test");
    expect($("[data-acesso-bloquear]")).toBeNull();
    expect($("[data-acesso-senha]")).toBeNull(); // a senha manual fica recolhida em Avançado
    await clicar($("[data-acesso-convidar]"));
    expect(chamadas).toEqual([{ url: "/api/tecnicos/t1/acesso", metodo: "POST", body: { acao: "convidar", canal: "email" } }]);
    expect(confirmacoes.lista).toEqual([]); // 1º convite não pergunta nada
    expect($("[data-acesso-situacao]")?.textContent).toBe("Convite enviado");
    const det = $("[data-acesso-detalhe]")!.textContent!;
    expect(det).toContain("03/12/2026 às 12:00");
    expect(det).toContain("por Ana Fictícia");
    expect(det).toContain("Expira em 06/12/2026 às 12:00");
    expect(($("[data-acesso-link]") as HTMLInputElement).value).toBe(LINK);
    for (const a of ["convidar", "copiar", "whatsapp", "cancelar"]) expect($(`[data-acesso-${a}]`), a).toBeTruthy();
    expect($("[data-acesso-convidar]")!.textContent).toMatch(/Reenviar convite/);
  });

  it("copiar com o link na memória: copia o mesmo link, sem gerar outro", async () => {
    await montar(estado("SEM_ACESSO", { temLogin: false }));
    await clicar($("[data-acesso-convidar]"));
    await clicar($("[data-acesso-copiar]"));
    expect(copiado).toEqual([LINK]);
    expect(chamadas).toHaveLength(1);
    expect($("[data-acesso-copiar]")!.textContent).toMatch(/Link copiado/);
  });

  it("copiar sem o link na memória (convite de antes): avisa que o anterior deixa de valer e gera um link novo, sem e-mail", async () => {
    await montar(estado("CONVITE_ENVIADO", { convite: ENVIADO }));
    expect($("[data-acesso-link]")).toBeNull(); // o Frivo não guarda o link
    await clicar($("[data-acesso-copiar]"));
    expect(confirmacoes.lista[0].mensagem).toMatch(/não guarda o link.*invalida o anterior/);
    expect(chamadas).toEqual([{ url: "/api/tecnicos/t1/acesso", metodo: "POST", body: { acao: "convidar", canal: "link" } }]);
    expect(copiado).toEqual([LINK]);
  });

  it("recusar o aviso não gera nada", async () => {
    confirmacoes.resposta = false;
    await montar(estado("CONVITE_ENVIADO", { convite: ENVIADO }));
    await clicar($("[data-acesso-convidar]"));
    expect(confirmacoes.lista[0].titulo).toBe("Reenviar convite");
    expect(chamadas).toEqual([]);
  });

  it("WhatsApp: abre o wa.me do celular do colaborador com o link e a validade — nada de senha", async () => {
    await montar(estado("SEM_ACESSO", { temLogin: false }));
    await clicar($("[data-acesso-whatsapp]"));
    expect(chamadas[0].body).toEqual({ acao: "convidar", canal: "link" });
    expect(abertas).toHaveLength(1);
    const url = abertas[0].janela.location.href as string;
    expect(url).toMatch(/^https:\/\/wa\.me\/5511999990001\?text=/);
    const texto = decodeURIComponent(url.split("text=")[1]);
    expect(texto).toContain("João, o acesso ao sistema");
    expect(texto).toContain("Clima Fictícia");
    expect(texto).toContain(LINK);
    expect(texto.toLowerCase()).not.toMatch(/senha:/);
  });

  it("cancelar convite: confirma e volta para sem acesso", async () => {
    await montar(estado("CONVITE_ENVIADO", { convite: ENVIADO }));
    await clicar($("[data-acesso-cancelar]"));
    expect(confirmacoes.lista[0]).toMatchObject({ titulo: "Cancelar convite", perigo: true });
    expect(chamadas[0].body).toEqual({ acao: "cancelar" });
    expect($("[data-acesso-situacao]")?.textContent).toBe("Sem acesso");
  });

  it("convite expirado: diz quando venceu e oferece reenviar", async () => {
    await montar(estado("CONVITE_EXPIRADO", { convite: ENVIADO }));
    expect($("[data-acesso-situacao]")?.textContent).toBe("Convite expirado");
    expect($("[data-acesso-detalhe]")!.textContent).toMatch(/venceu em 06\/12\/2026/);
    await clicar($("[data-acesso-convidar]"));
    expect(confirmacoes.lista).toEqual([]); // expirado não tem link valendo: reenvia direto
    expect(chamadas[0].body).toEqual({ acao: "convidar", canal: "email" });
  });

  it("e-mail não saiu: avisa e deixa o link à vista para copiar / WhatsApp", async () => {
    resposta = () => ({ json: { ...estado("CONVITE_ENVIADO", { convite: { ...ENVIADO, emailEnviado: false } }), link: LINK, expiraEm: ENVIADO.expiraEm, emailEnviado: false, erroEmail: "E-mail não configurado ou inativo." } });
    await montar(estado("SEM_ACESSO", { temLogin: false }));
    await clicar($("[data-acesso-convidar]"));
    expect(corpo()).toMatch(/O e-mail não saiu \(E-mail não configurado ou inativo\)/);
    expect($("[data-acesso-detalhe]")!.textContent).not.toMatch(/só o link/); // o aviso já diz; não repete
    expect(($("[data-acesso-link]") as HTMLInputElement).value).toBe(LINK);
  });
});

describe("Acesso ao app: ativo, bloqueado, Avançado, sem e-mail", () => {
  it("ativo: só “Bloquear” (com confirmação) — nada de convite; bloqueado: “Desbloquear”", async () => {
    await montar(estado("ATIVO", { podeConvidar: false }));
    expect($("[data-acesso-convidar]")).toBeNull();
    expect($("[data-acesso-copiar]")).toBeNull();
    await clicar($("[data-acesso-bloquear]"));
    expect(confirmacoes.lista[0].titulo).toBe("Bloquear acesso");
    expect(chamadas[0]).toEqual({ url: "/api/tecnicos/t1/acesso", metodo: "PUT", body: { acessoAtivo: false } });
    expect($("[data-acesso-situacao]")?.textContent).toBe("Bloqueado");
    await clicar($("[data-acesso-desbloquear]"));
    expect(chamadas[1].body).toEqual({ acessoAtivo: true });
    expect($("[data-acesso-situacao]")?.textContent).toBe("Ativo");
  });

  it("ativo que nunca entrou (login antigo, senha do gestor): oferece o convite", async () => {
    await montar(estado("ATIVO", { podeConvidar: true }));
    expect($("[data-acesso-detalhe]")!.textContent).toMatch(/ainda não entrou/);
    expect($("[data-acesso-convidar]")!.textContent).toMatch(/Enviar convite/);
    expect($("[data-acesso-bloquear]")).toBeTruthy();
  });

  it("Avançado › Definir senha manualmente: recolhido; senha fraca fica no campo; a forte vai no PUT", async () => {
    await montar(estado("SEM_ACESSO", { temLogin: false }));
    expect($("[data-acesso-senha]")).toBeNull();
    await clicar($("[data-acesso-avancado]"));
    expect(corpo()).toMatch(/Só sem convite: a senha é repassada/);
    await digitar($("[data-acesso-senha]"), "abc");
    await clicar($("[data-acesso-definir-senha]"));
    expect(chamadas).toEqual([]);
    expect($("[data-acesso-senha]")!.getAttribute("aria-invalid")).toBe("true");
    await digitar($("[data-acesso-senha]"), "Tecnico-2026");
    await clicar($("[data-acesso-definir-senha]"));
    expect(chamadas).toEqual([{ url: "/api/tecnicos/t1/acesso", metodo: "PUT", body: { acessoAtivo: true, senha: "Tecnico-2026" } }]);
    expect($("[data-acesso-senha]")).toBeNull(); // fecha e limpa
  });

  it("sem e-mail: digita na mesma tela, e ele vai junto com o convite; em branco, o erro é do campo", async () => {
    const salvos: string[] = [];
    resposta = (_m, body) => ({ json: { ...estado("CONVITE_ENVIADO", { email: body.email, convite: ENVIADO }), link: LINK, expiraEm: ENVIADO.expiraEm, emailEnviado: true } });
    await montar(estado("SEM_ACESSO", { email: null, temLogin: false }), { emailSalvo: null, onEmail: (e: string) => salvos.push(e) });
    expect($("[data-acesso-avancado]")).toBeNull();
    await clicar($("[data-acesso-convidar]"));
    expect(chamadas).toEqual([]);
    expect($("[data-acesso-email]")!.getAttribute("aria-invalid")).toBe("true");
    await digitar($("[data-acesso-email]"), " Marcos@Ficticio.test ");
    await clicar($("[data-acesso-convidar]"));
    expect(chamadas[0].body).toEqual({ acao: "convidar", canal: "email", email: "marcos@ficticio.test" });
    expect(($("[data-acesso-email]") as HTMLInputElement).readOnly).toBe(true);
    expect(salvos).toEqual(["marcos@ficticio.test"]);
  });

  it("empresa sem e-mail configurado: o WhatsApp vem primeiro e o convite por e-mail não aparece", async () => {
    await montar(estado("SEM_ACESSO", { temLogin: false }), { emailSai: false });
    expect($("[data-acesso-convidar]")).toBeNull();
    expect(caixa.querySelectorAll("[data-acesso-whatsapp]")).toHaveLength(1);
    expect($("[data-acesso-whatsapp]")!.textContent).toMatch(/Enviar convite pelo WhatsApp/);
    expect($("[data-acesso-copiar]")).toBeTruthy();
  });

  it("erro do servidor sobre o e-mail (em uso) cai no campo “E-mail de login”", async () => {
    resposta = () => ({ status: 409, json: { erro: "E-mail já usado.", campos: { email: "E-mail já usado." } } });
    await montar(estado("SEM_ACESSO", { temLogin: false }));
    await clicar($("[data-acesso-convidar]"));
    expect($("[data-acesso-email]")!.getAttribute("aria-invalid")).toBe("true");
    expect($("[data-acesso-situacao]")?.textContent).toBe("Sem acesso");
  });
});
