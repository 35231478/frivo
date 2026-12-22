// @vitest-environment happy-dom
/**
 * NOTAS RECEBIDAS, PR3 — as regras puras da NF-e recebida (a chave, a nota destinada do PlugNotas, a manifestação, o
 * prazo, a justificativa, o cadastro com a DF-e) e a tela num DOM de verdade: o menu da NF-e (Confirmar, Desconhecer,
 * Operação não realizada, sem Gerar e Vincular), a janela da justificativa e a manifestação na coluna Situação.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  erroJustificativa, lerEventoManifestacao, lerNfeDestinada, manifestacaoAtual, motivoNaoManifestar, partesDaChave,
  prazoDaManifestacao, situacaoDoEvento,
} from "@/lib/notas-recebidas/nfe";
import { corpoEmpresaPlugNotas, nfeBuscaRecebidas } from "@/lib/nfse/regras";
import type { NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/notas-recebidas", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const K4610 = "35261111222333000181550010000046101000046103";

describe("a NF-e recebida: regras puras", () => {
  it("a chave dá o emitente, o modelo, a série e o número (o resumo não traz)", () => {
    expect(partesDaChave(K4610)).toEqual({ cnpjEmitente: "11222333000181", modelo: "55", serie: "1", numero: "4610" });
  });

  it("lê o resumo e a nota completa; chave inválida, denegada, rejeitada, NFC-e, sem data ou sem valor não entram", () => {
    const resumo = lerNfeDestinada({
      chave: K4610, status: "CONCLUIDO", dataEmissao: "2026-11-03T14:05:00-03:00", total: { valorNfe: 829.1 },
      manifestacao: [{ operacao: "CIENCIADAOPERACAO", status: "CONCLUIDO", data: "2026-11-03T18:00:00.000Z" }],
    });
    expect(resumo).toMatchObject({
      chave: K4610, numero: "4610", serie: "1", emitenteCnpj: "11222333000181", emitenteNome: "11222333000181", valor: 829.1,
      cancelada: false, destinatarioDocumento: null, xmlCompleto: false, manifestacao: { manifestacao: "CIENCIA", situacao: "REGISTRADA" },
    });
    // Completa: os itens e o destinatário; sem o campo xmlCompleto, os itens dizem que é completa
    const completa = lerNfeDestinada({
      chave: K4610, numero: "004610", serie: 1, status: "CANCELADO", dataEmissao: "2026-11-03T14:05:00-03:00",
      total: { valorNfe: "829.10" }, emitente: { cpfCnpj: "11.222.333/0001-81", razaoSocial: "FRIGELAR S.A." },
      destinatario: { cpfCnpj: "12345678000190" }, itens: [{ codigo: "1" }], natureza: "VENDA",
    });
    expect(completa).toMatchObject({ numero: "4610", serie: "1", emitenteNome: "FRIGELAR S.A.", cancelada: true, destinatarioDocumento: "12345678000190", xmlCompleto: true, descricao: "VENDA", manifestacao: null });

    const ok = { chave: K4610, status: "CONCLUIDO", dataEmissao: "2026-11-03T14:05:00-03:00", total: { valorNfe: 1 } };
    expect(lerNfeDestinada({ ...ok, chave: K4610.slice(0, 43) + "0" })).toBeNull(); // DV errado
    expect(lerNfeDestinada({ ...ok, status: "DENEGADO" })).toBeNull();
    expect(lerNfeDestinada({ ...ok, status: "REJEITADO" })).toBeNull();
    expect(lerNfeDestinada({ ...ok, dataEmissao: "" })).toBeNull();
    expect(lerNfeDestinada({ ...ok, total: {} })).toBeNull();
    expect(lerNfeDestinada(null)).toBeNull();
  });

  it("a manifestação que vale: a conclusiva mais recente; sem ela, a ciência; a situação do PlugNotas em português", () => {
    expect(situacaoDoEvento("CONCLUIDO")).toBe("REGISTRADA");
    expect(situacaoDoEvento("REJEITADO")).toBe("REJEITADA");
    expect(situacaoDoEvento("PROCESSANDO")).toBe("PROCESSANDO");
    expect(lerEventoManifestacao({ operacao: "OUTRA" })).toBeNull();
    const ev = (operacao: string, data: string, status = "CONCLUIDO") => lerEventoManifestacao({ operacao, data, status })!;
    expect(manifestacaoAtual([ev("CIENCIADAOPERACAO", "2026-12-01T10:00:00Z")])?.manifestacao).toBe("CIENCIA");
    const atual = manifestacaoAtual([
      ev("CIENCIADAOPERACAO", "2026-12-01T10:00:00Z"),
      ev("DESCONHECIMENTODAOPERACAO", "2026-12-02T10:00:00Z", "REJEITADO"),
      ev("CONFIRMACAODAOPERACAO", "2026-12-03T10:00:00Z"),
    ]);
    expect(atual).toMatchObject({ manifestacao: "CONFIRMACAO", situacao: "REGISTRADA" });
    expect(manifestacaoAtual([])).toBeNull();
  });

  it("pode manifestar? Só NF-e autorizada, sem conclusiva registrada ou enviada, em até 180 dias", () => {
    const agora = new Date("2026-12-21T12:00:00Z");
    const n = { tipo: "NFE", cancelada: false, dataEmissao: new Date("2026-12-10T12:00:00Z"), manifestacao: "CIENCIA", manifestacaoSituacao: "REGISTRADA" };
    expect(motivoNaoManifestar(n, agora)).toBeNull();
    expect(motivoNaoManifestar({ ...n, tipo: "NFSE" }, agora)).toBe("Só a NF-e tem manifestação.");
    expect(motivoNaoManifestar({ ...n, cancelada: true }, agora)).toBe("A nota foi cancelada pelo emitente.");
    expect(motivoNaoManifestar({ ...n, manifestacao: "CONFIRMACAO", manifestacaoSituacao: "PROCESSANDO" }, agora)).toBe("A manifestação enviada ainda está com a SEFAZ.");
    expect(motivoNaoManifestar({ ...n, manifestacao: "DESCONHECIMENTO", manifestacaoSituacao: "REGISTRADA" }, agora)).toBe("A nota já tem manifestação registrada: operação desconhecida.");
    // A conclusiva recusada pela SEFAZ deixa mandar outra; a ciência ainda processando também
    expect(motivoNaoManifestar({ ...n, manifestacao: "CONFIRMACAO", manifestacaoSituacao: "REJEITADA" }, agora)).toBeNull();
    expect(motivoNaoManifestar({ ...n, manifestacaoSituacao: "PROCESSANDO" }, agora)).toBeNull();
    expect(motivoNaoManifestar({ ...n, manifestacao: null, manifestacaoSituacao: null }, agora)).toBeNull();
    expect(prazoDaManifestacao(n.dataEmissao).toISOString().slice(0, 10)).toBe("2027-06-08");
    expect(motivoNaoManifestar(n, new Date("2027-06-09T12:00:00Z"))).toBe("O prazo de 180 dias para a manifestação acabou.");
  });

  it("a justificativa da Operação não realizada: de 15 a 255 caracteres, sem contar os espaços das pontas", () => {
    expect(erroJustificativa("   curta   ")).toBe("Escreva a justificativa com pelo menos 15 caracteres.");
    expect(erroJustificativa(null)).toBe("Escreva a justificativa com pelo menos 15 caracteres.");
    expect(erroJustificativa("Mercadoria devolvida")).toBeNull();
    expect(erroJustificativa("x".repeat(256))).toBe("A justificativa pode ter até 255 caracteres.");
  });

  it("o cadastro no PlugNotas leva a NF-e com a DF-e só quando pedida (sem emissão de NF-e)", () => {
    expect(nfeBuscaRecebidas(false)).toEqual({ ativo: true, tipoContrato: 0, config: { producao: false, dfe: { ativo: true } } });
    const empresa = { cnpj: "12.345.678/0001-90", nome: "Clima Total", inscricaoMunicipal: "123", email: "a@x.com", telefone: null, endereco: "Rua A", numero: "1", complemento: null, bairro: "Centro", cep: "01001-000", cidade: "São Paulo" } as any;
    const dados = { regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: null, incentivoFiscal: false, incentivadorCultural: false, ambiente: "HOMOLOGACAO", codigoMunicipio: "3550308", municipioNome: "São Paulo", municipioUf: "SP" } as any;
    expect("nfe" in corpoEmpresaPlugNotas(empresa, dados, "c1", null, { buscaRecebidas: true })).toBe(false);
    expect((corpoEmpresaPlugNotas(empresa, dados, "c1", null, { buscaRecebidas: true, nfeRecebidas: true }) as any).nfe).toEqual(nfeBuscaRecebidas(false));
  });
});

/* ───────── A tela ───────── */

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const chamadas: string[] = [];

const nfe = (o: Partial<NotaRecebidaLinha> = {}): NotaRecebidaLinha => ({
  id: "n1", dataEmissao: "2026-12-10T15:00:00.000Z", emitenteNome: "Refrigas Distribuidora", emitenteCnpj: "33444555000162",
  serie: "1", numero: "4800", valor: 1453, valorLiquido: null, situacao: "A_INFORMAR", situacaoLabel: "A informar",
  cancelada: false, descricao: "VENDA", tipo: "NFE", temXml: true, temPdf: true,
  manifestacao: { atual: "CIENCIA", situacao: "REGISTRADA", resposta: null, bloqueio: null }, conta: null, compra: null, bloqueioCompra: null, parecidas: [], ...o,
});

beforeAll(async () => { await import("@/components/fiscal/recebidas-acoes"); }, 60_000);
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  respostas = {};
  avisos.toast.mockClear(); avisos.confirmar.mockClear(); nav.refresh.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    chamadas.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body}` : ""}`);
    const r = respostas[chave] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

async function montar(n: NotaRecebidaLinha, podeManifestar = true, podeLancar = true) {
  const { AcoesRecebida } = await import("@/components/fiscal/recebidas-acoes");
  await act(async () => { root.render(createElement(AcoesRecebida, { n, podeLancar, podeManifestar })); });
}
async function abrirMenu() {
  await act(async () => { (caixa.querySelector("button[aria-haspopup=menu]") as HTMLButtonElement).click(); });
  return document.querySelector("[data-menu-acoes]") as HTMLElement;
}
const itens = (menu: HTMLElement) => [...menu.querySelectorAll("[role=menuitem]")].map((e) => e.textContent?.trim());
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("o menu da NF-e recebida", () => {
  it("quem cuida só do fiscal: as três manifestações, XML e PDF; sem a permissão, só os arquivos (Gerar compra e Vincular: notas-recebidas-compra)", async () => {
    await montar(nfe(), true, false);
    expect(itens(await abrirMenu())).toEqual(["Confirmar operação", "Desconhecer operação", "Operação não realizada", "Baixar XML", "Baixar PDF"]);
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(nfe(), false, false);
    expect(itens(await abrirMenu())).toEqual(["Baixar XML", "Baixar PDF"]);
  });

  it("com bloqueio: as manifestações ficam desabilitadas com o motivo; o resumo não baixa XML nem PDF", async () => {
    await montar(nfe({ temXml: false, temPdf: false, manifestacao: { atual: "CONFIRMACAO", situacao: "PROCESSANDO", resposta: null, bloqueio: "A manifestação enviada ainda está com a SEFAZ." } }));
    const menu = await abrirMenu();
    const confirmarItem = menu.querySelector("[data-manifestar=CONFIRMACAO]") as HTMLElement;
    expect(confirmarItem.getAttribute("aria-disabled")).toBe("true");
    expect(confirmarItem.getAttribute("title")).toBe("A manifestação enviada ainda está com a SEFAZ.");
    expect(menu.querySelectorAll("[data-manifestar][aria-disabled=true]")).toHaveLength(3);
    expect(menu.querySelector("[data-item=xml]")?.getAttribute("title")).toBe("O XML completo ainda não chegou da SEFAZ.");
    expect(menu.querySelector("[data-item=pdf]")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("Confirmar operação: pergunta, envia e avisa; recusa do servidor vira aviso de erro", async () => {
    respostas["POST /api/fiscal/recebidas/n1/manifestar"] = { status: 200, corpo: { ok: true } };
    await montar(nfe());
    let menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-manifestar=CONFIRMACAO]") as HTMLElement).click(); });
    await esperar();
    expect((avisos.confirmar.mock.calls[0][0] as { mensagem: string }).mensagem)
      .toBe("Confirma o recebimento da NF-e 1-4800? Depois disso o fornecedor não pode mais cancelar a nota.");
    expect(chamadas).toEqual(['POST /api/fiscal/recebidas/n1/manifestar {"operacao":"CONFIRMACAO"}']);
    expect(avisos.toast).toHaveBeenCalledWith("Manifestação enviada à SEFAZ.");

    respostas["POST /api/fiscal/recebidas/n1/manifestar"] = { status: 409, corpo: { erro: "O prazo de 180 dias para a manifestação acabou." } };
    menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-manifestar=DESCONHECIMENTO]") as HTMLElement).click(); });
    await esperar();
    expect(avisos.toast).toHaveBeenLastCalledWith("O prazo de 180 dias para a manifestação acabou.", "erro");

    // Cancelar a pergunta não envia nada
    avisos.confirmar.mockResolvedValueOnce(false);
    chamadas.length = 0;
    menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-manifestar=CONFIRMACAO]") as HTMLElement).click(); });
    await esperar();
    expect(chamadas).toEqual([]);
  });

  it("Operação não realizada: a justificativa curta não sai; a válida vai sem os espaços das pontas", async () => {
    respostas["POST /api/fiscal/recebidas/n1/manifestar"] = { status: 200, corpo: { ok: true } };
    await montar(nfe());
    const menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-manifestar=NAO_REALIZADA]") as HTMLElement).click(); });
    const janela = document.querySelector("[data-nao-realizada]") as HTMLElement;
    expect(janela.textContent).toContain("NF-e 1-4800 · Refrigas Distribuidora");
    const campo = janela.querySelector("[data-justificativa]") as HTMLTextAreaElement;
    const digitar = async (v: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, v);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await digitar("curta");
    await act(async () => { (janela.querySelector("[data-enviar-manifestacao]") as HTMLButtonElement).click(); });
    expect(janela.querySelector("[role=alert]")?.textContent).toBe("Escreva a justificativa com pelo menos 15 caracteres.");
    expect(chamadas).toEqual([]);

    await digitar("  Mercadoria devolvida na entrega  ");
    await act(async () => { (janela.querySelector("[data-enviar-manifestacao]") as HTMLButtonElement).click(); });
    await esperar();
    expect(chamadas).toEqual(['POST /api/fiscal/recebidas/n1/manifestar {"operacao":"NAO_REALIZADA","justificativa":"Mercadoria devolvida na entrega"}']);
    expect(avisos.toast).toHaveBeenCalledWith("Manifestação enviada à SEFAZ.");
    expect(document.querySelector("[data-nao-realizada]")).toBeNull();
  });
});
