// @vitest-environment happy-dom
/**
 * NOVA RECEITA › PREENCHER COM A AJUDA DA IA (prova de 22/12, linha 60), num DOM de verdade.
 *  - O "Preencher com a ajuda da IA" do botão Nova receita abre a tela com o painel do Ler documento aberto: XML da nota
 *    (NF-e ou NFS-e) e Foto ou PDF; sem Colar linha do boleto (é da despesa).
 *  - O XML da NFS-e abre a receita preenchida: cliente do cadastro, competência, valor, número e o serviço na descrição;
 *    o vencimento, que a nota não traz, fica vazio e marcado. Uma linha no topo e os avisos. O Salvar grava a receita.
 *  - Conta já lançada: o aviso no topo, com a conta, e o Salvar pergunta antes de gravar.
 *  - Sem o módulo Frivo IA ou no Clonar: sem o botão.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { camposDaLeituraReceita, lerXmlReceita, type LeituraReceita } from "@/lib/financeiro/documento-receita";
import { xmlNfseNacional } from "./helpers/nfse-nacional";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => false) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const XML = xmlNfseNacional({ emitenteCnpj: "90341722000101", tomadorCnpj: "11222333000181", numero: "28732", valor: "4300.00", tpAmb: "1",
  competencia: "2026-12-15", servico: "Manutenção preventiva de 12 splits - dezembro" });
const completa = (l: LeituraReceita, cliente: { id: string; nome: string; ativo: boolean } | null, extras: { avisos?: string[]; duplicadas?: unknown[] } = {}) => {
  const { lidos, naoLidos } = camposDaLeituraReceita(l);
  return { leitura: l, lidos, naoLidos, conferir: ["valor", "vencimento"].filter((c) => lidos.includes(c as never)), cliente, duplicadas: extras.duplicadas ?? [], avisos: extras.avisos ?? [] };
};

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let leituraResposta: { status: number; corpo: unknown } = { status: 200, corpo: {} };
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/clientes": { status: 200, corpo: [{ id: "c-vitta", nome: "Clínica Vitta Diagnósticos Ltda", nomeFantasia: "Clínica Vitta", cpfCnpj: "11.222.333/0001-81" }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Serviços", cor: "#0E7490", ativo: true, tipo: "RECEITA" }] },
  "POST /api/contas-receber": { status: 201, corpo: { ok: true } },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/providers/modulos-provider");
  await import("@/components/financeiro/lancamento/nova-receita");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear(); avisos.confirmar.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const r = url === "/api/contas-receber/ler-documento" ? leituraResposta
      : respostas[Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0]] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(props: Record<string, unknown> = {}, desligados: string[] = []) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  const { NovaReceita } = await import("@/components/financeiro/lancamento/nova-receita");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados, children:
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
        createElement(NovaReceita, { contaPadraoId: "cb1", categoriaInicial: "", retencao: { aliquotaIss: null },
          cabecalho: { titulo: "Nova receita", voltar: "/financeiro/contas-receber" }, ...props }) }) }));
  });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function enviarXml() {
  if (!$("[data-painel-ler-documento]")) await clicar($("[data-botao-ler-documento]"));
  const input = $<HTMLInputElement>("[data-arquivo-documento]")!;
  Object.defineProperty(input, "files", { value: [new File([XML], "nfse-28732.xml", { type: "text/xml" })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const campo = (nome: string) => $(`[data-campo-nome="${nome}"]`);
const valorDe = (nome: string) => ($(`[data-campo-nome="${nome}"] input`) as HTMLInputElement).value;
const posts = (url: string) => chamadas.filter((c) => c.metodo === "POST" && c.url === url);

describe("Nova receita: Ler documento", () => {
  it("vindo do Preencher com a ajuda da IA, o painel já abre: XML da nota e Foto ou PDF, sem a linha do boleto", async () => {
    await montar({ abrirLeitura: true });
    expect($("[data-painel-ler-documento]")).not.toBeNull();
    expect(txt($("[data-enviar-xml]"))).toBe("Enviar XML da nota (NF-e ou NFS-e)");
    expect(txt($("[data-enviar-foto]"))).toBe("Foto ou PDF do documento");
    expect($("[data-colar-linha]")).toBeNull();
  });

  it("XML da NFS-e: preenche e marca; o vencimento fica vazio e marcado; o Salvar grava a receita do cliente", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlReceita(XML), { id: "c-vitta", nome: "Clínica Vitta", ativo: true }) };
    await montar({ abrirLeitura: true });
    await enviarXml();
    expect((posts("/api/contas-receber/ler-documento")[0].corpo as FormData).get("arquivo")).toBeInstanceOf(File);
    expect(posts("/api/contas-receber")).toHaveLength(0);
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pela NFS-e 28732. Confira os campos marcados.");
    expect(valorDe("descricao")).toBe("Manutenção preventiva de 12 splits - dezembro");
    expect(valorDe("codigoReferencia")).toBe("28732");
    expect(txt(campo("clienteId"))).toContain("Clínica Vitta");
    expect(txt(campo("clienteId"))).toContain("Lido do documento");
    expect(txt(campo("valor"))).toContain("Lido do documento: confira");
    expect(txt(campo("dataVencimento"))).toContain("Não encontrado no documento");
    // O anexo da receita aceita PDF e imagem: o XML não vai para a aba Anexo (seria recusado no Salvar)
    expect(document.body.textContent).not.toContain("nfse-28732.xml");

    await digitar($('[data-campo-nome="dataVencimento"] input'), "10/01/2027");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    await clicar($("[data-salvar]"));
    const gravadas = posts("/api/contas-receber");
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0].corpo).toMatchObject({ clienteId: "c-vitta", valor: 4300, codigoReferencia: "28732", dataCompetencia: "2026-12-15",
      descricao: "Manutenção preventiva de 12 splits - dezembro" });
  });

  it("vindo da fila do Importar com ajuda da IA: abre preenchida e o Salvar marca Lançado e volta para a fila (só o push)", async () => {
    const fila = await import("@/components/financeiro/lancamento/fila-importacao");
    fila.limparFila();
    const leitura = completa(lerXmlReceita(XML), { id: "c-vitta", nome: "Clínica Vitta", ativo: true });
    const id = fila.adicionarNaFila("receita", "nfse-28732.xml", null);
    fila.atualizarNaFila(id, { estado: "lido", leitura } as never);
    await montar({ importacaoId: id });
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pela NFS-e 28732. Confira os campos marcados.");
    expect(valorDe("codigoReferencia")).toBe("28732");
    await digitar($('[data-campo-nome="dataVencimento"] input'), "10/01/2027");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    nav.refresh.mockClear();
    await clicar($("[data-salvar]"));
    expect(posts("/api/contas-receber")).toHaveLength(1);
    expect(fila.itemDaFila(id)?.estado).toBe("lancado");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber/importar?modo=ia");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("cliente achado fora da primeira página da lista: o campo mostra o nome dele na hora (prova de 22/12)", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlReceita(XML), { id: "c-hotel", nome: "Hotel Ipê Real", ativo: true }) };
    await montar({ abrirLeitura: true });
    await enviarXml();
    expect(txt(campo("clienteId"))).toContain("Hotel Ipê Real");
    expect(txt(campo("clienteId"))).toContain("Lido do documento");
  });

  it("conta já lançada: aviso com a conta no topo e o Salvar pergunta antes de gravar", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlReceita(XML), { id: "c-vitta", nome: "Clínica Vitta", ativo: true }, {
      avisos: ["A NFS-e 28732 é de homologação (teste), sem valor fiscal."],
      duplicadas: [{ id: "cr1", numero: "CR-10", descricao: "Fatura OS-12", valor: 4300, vencimento: "2027-01-10", motivo: "nota" }],
    }) };
    await montar();
    await enviarXml();
    expect(txt($("[data-aviso-leitura-extra]"))).toBe("A NFS-e 28732 é de homologação (teste), sem valor fiscal.");
    expect(txt($("[data-aviso-duplicidade]"))).toContain("Esta nota já está em uma conta a receber.");
    expect($("[data-aviso-duplicidade] a")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1");
    await digitar($('[data-campo-nome="dataVencimento"] input'), "10/01/2027");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    await clicar($("[data-salvar]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Possível duplicidade", confirmarTexto: "Salvar mesmo assim" }));
    expect(posts("/api/contas-receber")).toHaveLength(0);
  });

  it("sem o módulo Frivo IA ou no Clonar: sem o botão", async () => {
    await montar({}, ["frivoIa"]);
    expect($("[data-botao-ler-documento]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar({ copia: { descricao: "Copiada" } });
    expect($("[data-botao-ler-documento]")).toBeNull();
  });
});
