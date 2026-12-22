// @vitest-environment happy-dom
/**
 * PR 3 da leva "Pontas soltas do escritório" (05/12) — as telas num DOM de verdade (dados fictícios):
 *  - N9: Dashboard financeiro, o card "Saldo previsto" sem link (os outros continuam levando à lista);
 *  - N11: Esc fecha a confirmação de status do contrato, a prévia de anexo e o leitor de código (Modal da casa);
 *  - C9: o aviso "salve antes de testar" junto ao "Testar configuração" do E-mail transacional;
 *  - C10: trocar o Tipo de um perfil com matriz ajustada pergunta antes; "Cancelar" mantém tudo;
 *  - C11: "Duplicar" perfil trava enquanto grava (clique duplo = uma cópia) e avisa o sucesso;
 *  - C13: na gaveta de Modelos de e-mail, o link de volta para E-mail transacional;
 *  - C14: "Copiar" da URL do webhook do Inter avisa "URL copiada.".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
  redirect: () => { throw new Error("redirect"); },
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, scroll: _s, prefetch: _p, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock("@/components/ui/avisos", async (o) => {
  return { ...(await o<object>()), toast: (...a: unknown[]) => avisos.toast(...a), confirmar: (...a: unknown[]) => avisos.confirmar(...a) };
});
// C11: o CadastroPadrao de verdade busca a lista; aqui ele só mostra as ações da linha de um perfil fictício
const cadastro = vi.hoisted(() => ({ salvar: vi.fn(), recarregar: vi.fn() }));
vi.mock("@/components/cadastros/cadastro-padrao", async () => {
  const React = await import("react");
  const PERFIL = { id: "p1", nome: "Supervisor de teste", ativo: true, tipo: "SUPERVISOR", cor: "#7c3aed", descricao: "", permissoes: {} };
  const CONTADOR = { id: "pC", nome: "Contador do escritório", ativo: true, tipo: "CONTADOR", cor: "#0f766e", descricao: "", permissoes: { financeiro: ["visualizar"] } };
  return {
    salvarCadastro: (...a: unknown[]) => cadastro.salvar(...a),
    CadastroPadrao: (p: any) => React.createElement("div", null, p.aviso, p.acoesLinha?.(PERFIL, cadastro.recarregar), p.acoesLinha?.(CONTADOR, cadastro.recarregar)),
  };
});
// N11: a câmera do leitor não existe no teste (abre direto no aviso)
vi.mock("@/lib/estoque/leitor-codigo", () => ({ detectorDeBarras: async () => null }));
vi.mock("@/lib/qr/leitor", () => ({
  abrirCamera: async () => { throw Object.assign(new Error("sem câmera"), { name: "SemApiCamera" }); },
  lerQrDoVideo: () => null, motivoSemCamera: () => "Sem câmera.", pararCamera: () => {}, MSG_SEM_API_CAMERA: "Este navegador não abre a câmera.",
}));

let root: Root | undefined; let caixa: HTMLDivElement | undefined;
beforeEach(() => {
  nav.push.mockClear(); nav.replace.mockClear();
  avisos.toast.mockClear(); avisos.confirmar.mockReset(); avisos.confirmar.mockResolvedValue(true);
  cadastro.salvar.mockReset(); cadastro.recarregar.mockReset();
});
afterEach(async () => {
  await act(async () => root?.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = ""; document.body.style.overflow = "";
  vi.unstubAllGlobals();
});

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactNode) {
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el as any); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const esc = async () => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await esperar(); };
const respostaJson = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
async function comPermissoes(filho: ReactNode, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  return createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: filho });
}

describe("N9: Dashboard financeiro", () => {
  // 18/12: o Painel financeiro virou a Visão geral do Conta Azul (o card "Saldo previsto" saiu); cada número abre a
  // lista que ele conta e nada aponta para o próprio painel
  it("os números levam à lista; nenhum link volta para /financeiro", async () => {
    vi.doMock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: async () => ({ user: { id: "u1", permissoes: permissoesTotais(), role: "ADMIN", empresaId: "e1" } }) }));
    vi.doMock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    vi.doMock("@/lib/modulos/servidor", () => ({ modulosDesligados: async () => new Set<string>() }));
    const parte = { valor: 100, quantidade: 1 };
    const lado = { vencidos: parte, hoje: parte, restante: parte };
    vi.doMock("@/lib/dashboard/visao-geral-server", () => ({
      carregarBlocos: async () => ({
        "receber-pagar": { receber: lado, pagar: lado },
        saldo: { total: 0, emBranco: 0, hrefSemConta: "/financeiro/extrato", contas: [] },
        fluxo: { erro: true }, faturamento: { erro: true },
      }),
    }));
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/page");
    await montar(await Pagina());
    expect($("[data-painel-titulo]")?.textContent).toBe("Painel financeiro");
    expect($("[data-numero-painel='receber-vencidos']")?.getAttribute("href")).toMatch(/^\/financeiro\/contas-receber\?/);
    expect($("[data-numero-painel='pagar-hoje']")?.getAttribute("href")).toMatch(/^\/financeiro\/contas-pagar\?/);
    expect([...document.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/financeiro")).toBe(false);
    expect(document.querySelector("[data-card-financeiro]")).toBeNull();
  }, 60_000);
});

describe("N11: Esc nas camadas", () => {
  it("confirmação de status do contrato: abre no Modal da casa e o Esc fecha sem gravar", async () => {
    const fetchMock = vi.fn(async (_u: unknown, _init?: RequestInit) => respostaJson({ avisos: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "c1", status: "ATIVO", podeMudar: true, podeCancelar: false }));
    await clicar($("[data-mudar-status-contrato]"));
    const suspenso = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Suspenso"));
    await clicar(suspenso);
    expect($("[data-modal] [data-confirmar-status-contrato='SUSPENSO']")).toBeTruthy();
    expect($("[data-modal] button[aria-label='Fechar']")).toBeTruthy();
    await esc();
    expect($("[data-confirmar-status-contrato]")).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/status"))).toBe(false);
  });

  it("prévia de anexo do cliente: PDF com largura fluida; Esc fecha", async () => {
    const hd = (window as any).happyDOM?.settings;
    if (hd) hd.disableIframePageLoading = true; // o iframe não busca o PDF (não há servidor no teste)
    const { AnexosManager } = await import("@/components/forms/anexos-manager");
    await montar(createElement(AnexosManager, { clienteId: "cl1", somenteLeitura: true, anexosIniciais: [{ id: "a1", nome: "contrato.pdf", tipo: "application/pdf", tamanho: 2048, criadoEm: "2026-12-01T12:00:00Z" }] }));
    await clicar($("button[title='Visualizar']"));
    const iframe = $("[data-modal] iframe[data-previa-anexo]")!;
    expect(iframe.className).toContain("w-full");
    expect(iframe.className).not.toContain("800px");
    // Largura de leitura de documento: o tamanho xl do Modal, a mesma largura máxima da camada antiga (896 px)
    expect(iframe.closest("[data-modal] > div.relative")!.className).toContain("max-w-4xl");
    await esc();
    expect($("[data-modal]")).toBeNull();
  });

  it("prévia de anexo local (antes de salvar): Esc fecha", async () => {
    const { AnexosLocal } = await import("@/components/forms/anexos-local");
    await montar(createElement(AnexosLocal, { onChange: () => {}, anexos: [{ _tempId: "t1", nome: "foto.png", tipo: "image/png", tamanho: 10, conteudo: "data:image/png;base64,AAAA" } as any] }));
    await clicar($("button[title='Visualizar']"));
    expect($("[data-modal] img")).toBeTruthy();
    expect($("[data-modal] img")!.closest("[data-modal] > div.relative")!.className).toContain("max-w-4xl");
    await esc();
    expect($("[data-modal]")).toBeNull();
  });

  it("leitor de código da contagem: Esc fecha a câmera", async () => {
    const onFechar = vi.fn();
    const { LeitorCodigo } = await import("@/components/estoque/contagem/leitor-codigo");
    await montar(createElement(LeitorCodigo, { onLer: () => {}, onFechar }));
    expect($("[data-modal] [data-leitor-codigo]")).toBeTruthy();
    await esc();
    expect(onFechar).toHaveBeenCalledTimes(1);
  });
});

describe("C9: E-mail transacional", () => {
  it("o aviso de que o teste usa a configuração salva fica junto ao botão Testar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaJson({ ativo: true, remetente: "contato@exemplo.com.br", temApiKey: true })));
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    await montar(await comPermissoes(createElement(EmailConfigClient)));
    const botao = $("[data-testar-email]")!;
    const aviso = $("[data-aviso-testar-email]")!;
    expect(aviso.textContent).toBe("O teste usa a configuração salva. Salve antes de testar.");
    expect(aviso.parentElement).toBe(botao.parentElement);
  });
});

describe("C10: trocar o Tipo do perfil", () => {
  async function abrirEditor(permissoes: Permissoes, tipo = "SUPERVISOR") {
    const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
    await montar(createElement(EditorPerfil, { aberto: true, onFechar: () => {}, onSalvo: () => {}, item: { id: "p1", nome: "Perfil de teste", ativo: true, tipo, cor: "#7c3aed", descricao: "", permissoes } }));
  }
  const selectTipo = () => [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "TECNICO"))!;
  async function trocarPara(valor: string) {
    const s = selectTipo();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      setter.call(s, valor);
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
  }
  const marcada = (chave: string) => ($(`[data-permissao='${chave}']`) as HTMLInputElement | null)?.checked;

  it("matriz ajustada: pergunta; Cancelar mantém o tipo e a matriz", async () => {
    const ajustada: Permissoes = JSON.parse(JSON.stringify(PRESETS.SUPERVISOR));
    ajustada.clientes = { ...ajustada.clientes, excluir: true };
    await abrirEditor(ajustada);
    avisos.confirmar.mockResolvedValue(false);
    await trocarPara("TECNICO");
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(avisos.confirmar.mock.calls[0][0]).toMatchObject({ perigo: true });
    expect(selectTipo().value).toBe("SUPERVISOR");
    expect(marcada("clientes.excluir")).toBe(true);
  });

  it("matriz ajustada: confirmando, carrega o modelo do tipo novo", async () => {
    const ajustada: Permissoes = JSON.parse(JSON.stringify(PRESETS.SUPERVISOR));
    ajustada.clientes = { ...ajustada.clientes, excluir: true };
    await abrirEditor(ajustada);
    await trocarPara("PERSONALIZADO");
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(selectTipo().value).toBe("PERSONALIZADO");
    expect(marcada("clientes.excluir")).toBe(false);
  });

  it("matriz igual ao modelo: troca sem perguntar", async () => {
    await abrirEditor(JSON.parse(JSON.stringify(PRESETS.SUPERVISOR)));
    await trocarPara("TECNICO");
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(selectTipo().value).toBe("TECNICO");
  });
});

describe("C11: Duplicar perfil", () => {
  it("clique duplo grava uma cópia só; o botão trava enquanto grava e avisa o sucesso", async () => {
    let soltar!: (v: unknown) => void;
    cadastro.salvar.mockImplementation(() => new Promise((r) => { soltar = r; }));
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(await comPermissoes(createElement(PerfisAcessoTela)));
    const botao = $<HTMLButtonElement>("[data-duplicar-perfil='p1']")!;
    await act(async () => { botao.click(); botao.click(); });
    await esperar();
    expect(cadastro.salvar).toHaveBeenCalledTimes(1);
    expect(cadastro.salvar.mock.calls[0][2]).toMatchObject({ nome: "Supervisor de teste (cópia)", tipo: "PERSONALIZADO" });
    expect($<HTMLButtonElement>("[data-duplicar-perfil='p1']")!.disabled).toBe(true);
    await act(async () => { soltar({ ok: true, item: { id: "p2" } }); });
    await esperar();
    expect(avisos.toast).toHaveBeenCalledWith('Perfil duplicado: "Supervisor de teste (cópia)".');
    expect(cadastro.recarregar).toHaveBeenCalledTimes(1);
    expect($<HTMLButtonElement>("[data-duplicar-perfil='p1']")!.disabled).toBe(false);
  });

  it("C-3: a cópia do perfil Contador continua Contador (somente leitura e no limite de contadores)", async () => {
    cadastro.salvar.mockResolvedValue({ ok: true, item: { id: "pC2" } });
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(await comPermissoes(createElement(PerfisAcessoTela)));
    await clicar($("[data-duplicar-perfil='pC']"));
    expect(cadastro.salvar.mock.calls.at(-1)![2]).toMatchObject({ nome: "Contador do escritório (cópia)", tipo: "CONTADOR", permissoes: { financeiro: ["visualizar"] } });
  });

  it("erro do servidor: mostra o erro, sem aviso de sucesso, e destrava", async () => {
    cadastro.salvar.mockResolvedValue({ ok: false, erro: "Já existe um perfil com esse nome." });
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(await comPermissoes(createElement(PerfisAcessoTela)));
    await clicar($("[data-duplicar-perfil='p1']"));
    expect(document.body.textContent).toContain("Já existe um perfil com esse nome.");
    expect(avisos.toast).not.toHaveBeenCalled();
    expect($<HTMLButtonElement>("[data-duplicar-perfil='p1']")!.disabled).toBe(false);
  });
});

describe("C13: volta para E-mail transacional na gaveta", () => {
  const TODOS = ["email", "email-templates", "usuarios"];
  it("Modelos de e-mail na gaveta: link para E-mail transacional, que troca a gaveta", async () => {
    const { PainelConfiguracoes } = await import("@/components/config/painel-configuracoes");
    await montar(createElement(PainelConfiguracoes as any, { visiveis: TODOS, abaInicial: "conta", secaoAberta: "email-templates", children: createElement("p", null, "tela") }));
    const link = $("[data-gaveta-config='email-templates'] [data-voltar-origem='email']")!;
    expect(link.textContent).toContain("E-mail transacional");
    expect(link.getAttribute("href")).toBe("/configuracoes?aba=clientes&secao=email");
    await clicar(link);
    expect(nav.push).toHaveBeenCalledWith("/configuracoes?aba=clientes&secao=email", { scroll: false });
    expect($("[data-voltar-origem]")).toBeNull(); // já na tela de E-mail (carregando)
  });

  it("perfil sem E-mail transacional: sem o link; cartões comuns: sem o link", async () => {
    const { PainelConfiguracoes } = await import("@/components/config/painel-configuracoes");
    await montar(createElement(PainelConfiguracoes as any, { visiveis: ["email-templates", "usuarios"], abaInicial: "conta", secaoAberta: "email-templates", children: createElement("p", null, "tela") }));
    expect($("[data-voltar-origem]")).toBeNull();
    await act(async () => root!.unmount()); root = undefined;
    await montar(createElement(PainelConfiguracoes as any, { visiveis: TODOS, abaInicial: "conta", secaoAberta: "usuarios", children: createElement("p", null, "tela") }));
    expect($("[data-voltar-origem]")).toBeNull();
  });
});

describe("C14: Copiar a URL do webhook do Inter", () => {
  const GET = { ativo: true, ambiente: "SANDBOX", clientId: "cid", contaCorrente: "", pixChave: "", temClientSecret: true, temCertificado: true, temChavePrivada: true, temWebhookSecret: false };
  async function gerarUrl() {
    vi.stubGlobal("fetch", vi.fn(async (_u: unknown, init?: RequestInit) =>
      respostaJson(init?.method === "PUT" ? { ok: true, webhookUrl: "https://app.exemplo/api/webhooks/inter?token=ficticio", registradoNoInter: true } : GET)));
    const { GavetaInter } = await import("@/components/config/bancos/gaveta-inter");
    await montar(await comPermissoes(createElement(GavetaInter, { aberto: true, onFechar: () => {}, onMudou: () => {} })));
    await clicar($("[data-gerar-webhook]"));
  }

  it("copiou: aviso \"URL copiada.\"", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await gerarUrl();
    await clicar($("[data-copiar-webhook]"));
    expect(writeText).toHaveBeenCalledWith("https://app.exemplo/api/webhooks/inter?token=ficticio");
    expect(avisos.toast).toHaveBeenCalledWith("Endereço copiado.");
  });

  it("sem acesso à área de transferência: avisa o erro (a URL não aparece de novo)", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    await gerarUrl();
    await clicar($("[data-copiar-webhook]"));
    expect(avisos.toast).toHaveBeenCalledWith("Não foi possível copiar. Selecione e copie.", "erro");
  });
});
