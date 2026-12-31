// @vitest-environment happy-dom
/**
 * As telas dos documentos junto com o contrato: no link, um a um, com a foto e o desenho já colhidos, a recusa do voluntário e
 * o prazo vencido; na configuração, a escolha por cargo; no RH, o que falta. E as regras puras da lista.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PNG } from "./assinatura-reforcada-util";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
const geo = vi.hoisted(() => ({ pedidos: 0 }));
vi.mock("@/lib/tecnico/geo", () => ({ posicaoAtual: async () => { geo.pedidos++; return null; } }));
vi.mock("@/components/ui/captura-foto", () => ({ CapturaFoto: ({ onValor }: any) => createElement("button", { type: "button", "data-foto": true, onClick: () => onValor(PNG) }) }));
vi.mock("@/components/os/campo-assinatura", () => ({ CampoAssinatura: ({ onSalvar }: any) => createElement("button", { type: "button", "data-desenho": true, onClick: () => onSalvar({ resposta: "", arquivoUrl: PNG }) }) }));

import { AdmissaoPublicaCliente } from "@/components/admissao/admissao-publica";
import { AssinaturasDaAdmissao } from "@/components/admissao/assinaturas-da-admissao";
import { AdmissaoConfigClient } from "@/components/config/admissao-config-client";
import { SEQUENCIA_MINUTOS, filaDoCargo, lerFila, motivoForaDaFila, sequenciaVale, temLinkDaFila, textoDoQueFalta, type ItemDaFila } from "@/lib/admissao/fila";

let caixa: HTMLDivElement, root: Root;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let responder: (url: string, corpo: any, metodo: string) => { status: number; dados: any };
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };
const digitar = async (s: string, v: string, proto: any = HTMLInputElement) => {
  await act(async () => { Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call($(s), v); $(s)!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (s: string, v: string) => { await act(async () => { const e = $<HTMLSelectElement>(s)!; e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); };
beforeEach(() => {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa); chamadas.length = 0; geo.pedidos = 0;
  (globalThis as any).fetch = vi.fn(async (url: string, op: any = {}) => {
    const corpo = op.body ? JSON.parse(op.body) : undefined, metodo = op.method ?? "GET";
    chamadas.push({ url: String(url), metodo, corpo });
    const r = responder(String(url), corpo, metodo);
    return { ok: r.status < 400, status: r.status, json: async () => r.dados } as never;
  });
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

const HORA = "2026-12-30T12:00:00.000Z";
const item = (id: string | null, titulo: string, obrigatorio: boolean, situacao: ItemDaFila["situacao"] = "PENDENTE"): ItemDaFila => ({ id, titulo, obrigatorio, situacao, em: situacao === "PENDENTE" ? null : HORA, motivo: null });
const dados = (fila: ItemDaFila[], extra: object = {}): any => ({
  empresa: "Clima Modelo", documentos: [], enviados: [], faltando: [], etapaPendente: null, etapa: "CONTRATO", form: null, contrato: "x", assinaturaReforcada: true, leitura: null, viaAssinada: true,
  assinaturaEm: HORA, assinaturaNome: "Marina Exemplo", consentidoEm: HORA, orientacoes: "", emailVerificado: null, fila, filaAberta: true, ...extra });
const leitura = (id: string, extra: object = {}) => ({ titulo: id, obrigatorio: id !== "d2", sequencia: { nome: "Marina Exemplo" }, leitura: { hash: `H${id}`, partes: [{ ordem: 1, titulo: "CLÁUSULA 1", texto: "Texto.", hash: "h1", vistoEm: null }] }, ...extra });
const CONTRATO = item(null, "Contrato de trabalho", true, "ASSINADO");
const abrir = async (d: any) => { await act(async () => { root.render(createElement(AdmissaoPublicaCliente, { token: "tok", inicial: d })); }); await esperar(); };

describe("Documentos da admissão no link", () => {
  it("abre o próximo pendente, assina com um toque depois do visto e segue; o voluntário é recusado com o motivo", async () => {
    let fila = [CONTRATO, item("d1", "Uso do celular", true), item("d2", "Uso de imagem", false)];
    responder = (url, corpo, metodo) => {
      const id = url.split("/").pop()!;
      if (metodo === "GET") return { status: 200, dados: leitura(id) };
      if (corpo.acao === "visto") return { status: 200, dados: { ordem: 1, vistoEm: HORA } };
      fila = fila.map((i) => (i.id === id ? { ...i, em: HORA, situacao: corpo.acao === "assinar" ? "ASSINADO" : "RECUSADO" } : i));
      return { status: 200, dados: dados(fila) };
    };
    await abrir(dados(fila));
    expect($("[data-admissao-etapa]")!.dataset.admissaoEtapa).toBe("ASSINATURAS");
    expect($("[data-fila-assinaturas]")!.dataset.filaAssinaturas).toBe("1/3");
    expect($("[data-fila-aberto]")!.dataset.filaAberto).toBe("d1");
    expect($("[data-recusar]")).toBeNull(); // obrigatório
    expect($("[data-assinar]")).toBeNull(); // falta o visto deste documento
    await clicar("[data-dar-visto='1']");
    expect($("[data-na-sequencia]")!.textContent).toContain("Marina Exemplo");
    expect($("[data-foto]")).toBeNull();
    await clicar("[data-assinar]");
    expect(chamadas.at(-2)).toEqual({ url: "/api/publico/admissao/tok/assinaturas/d1", metodo: "POST", corpo: { acao: "assinar", sequencia: true, hash: "Hd1" } });
    expect(geo.pedidos).toBe(0);
    expect($("[data-fila-aberto]")!.dataset.filaAberto).toBe("d2");
    await clicar("[data-recusar]");
    await digitar("[data-recusa-motivo]", "Prefiro não", HTMLTextAreaElement);
    await clicar("[data-recusar-confirmar]");
    expect(chamadas.at(-1)!.corpo).toEqual({ acao: "recusar", motivo: "Prefiro não" });
    expect($("[data-admissao-etapa]")!.dataset.admissaoEtapa).toBe("PRONTO");
    expect(document.body.textContent).toContain("Admissão concluída");
    expect($("[data-fila-item='d2']")!.textContent).toContain("Recusado em 30/12/2026 09:00");
  });

  it("passado o prazo da sequência, o motivo aparece e a tela pede a foto e o desenho de novo", async () => {
    let lidas = 0;
    responder = (_u, corpo, metodo) => metodo === "GET" ? { status: 200, dados: leitura("d1", { ...(lidas++ && { sequencia: null }), leitura: { hash: "H", partes: [{ ordem: 1, titulo: "CLÁUSULA 1", texto: "T", hash: "h1", vistoEm: HORA }] } }) }
      : corpo.sequencia ? { status: 409, dados: { erro: "A foto e a assinatura anteriores passaram de 2 horas." } } : { status: 200, dados: dados([CONTRATO, item("d1", "Uso do celular", true, "ASSINADO")]) };
    await abrir(dados([CONTRATO, item("d1", "Uso do celular", true)]));
    await clicar("[data-assinar]");
    expect($("[data-erro-assinatura]")!.textContent).toContain("passaram de 2 horas");
    await digitar("[data-assinatura-nome]", "Marina Exemplo"); await clicar("[data-foto]"); await clicar("[data-desenho]"); await clicar("[data-assinar]");
    expect(chamadas.at(-1)!.corpo).toMatchObject({ acao: "assinar", nome: "Marina Exemplo", hash: "H", localizacao: null });
    expect(geo.pedidos).toBe(1);
  });

  it("prazo vencido: a lista e as vias ficam, e nada abre para assinar; sem lista, a tela final é a de sempre", async () => {
    responder = () => ({ status: 200, dados: {} });
    await abrir(dados([CONTRATO, item("d1", "Uso do celular", true)], { filaAberta: false }));
    expect($("[data-fila-vencida]")!.textContent).toContain("O prazo do link venceu");
    expect($("[data-fila-aberto]")).toBeNull();
    expect($("[data-fila-baixar='contrato']")).toBeTruthy();
    expect(chamadas).toHaveLength(0);
    act(() => root.unmount()); root = createRoot(caixa);
    await abrir(dados([]));
    expect($("[data-admissao-etapa]")!.dataset.admissaoEtapa).toBe("PRONTO");
    expect($("[data-fila-assinaturas]")).toBeNull();
    expect($("[data-baixar-via]")).toBeTruthy();
  });
});

describe("Documentos junto com o contrato na configuração e no RH", () => {
  it("escolhe o modelo, o cargo e se é obrigatório; sem cargo marcado não salva; o indisponível diz o motivo", async () => {
    const cfg = { contratoModelo: "", orientacoes: "", documentos: [], validadeDias: 7, experienciaDias: 45, experienciaProrrogacaoDias: 45, assinaturaReforcada: true, representanteNome: "Paulo Modelo", representanteCargo: "Diretor", documentosAssinar: [],
      modelos: [{ id: "m1", nome: "Uso do celular", motivo: null }, { id: "m2", nome: "Ficha de EPI", motivo: "Pede lista de itens" }], cargos: [{ id: "c1", nome: "Técnico" }], camposDesconhecidos: [] };
    responder = (_u, corpo) => ({ status: 200, dados: { ...cfg, ...corpo } });
    await act(async () => { root.render(createElement(AdmissaoConfigClient)); }); await esperar();
    const epi = $<HTMLOptionElement>("[data-fila-adicionar] option[value='m2']")!;
    expect(epi.disabled).toBe(true); expect(epi.textContent).toBe("Ficha de EPI (Pede lista de itens)");
    await escolher("[data-fila-adicionar]", "m1");
    await escolher("[data-fila-cargos='m1']", "alguns");
    await clicar("[data-salvar-config]");
    expect(document.body.textContent).toContain("Escolha ao menos um cargo");
    expect(chamadas.filter((c) => c.metodo !== "GET")).toHaveLength(0);
    await clicar("[data-fila-cargo='m1:c1']"); await clicar("[data-fila-obrigatorio='m1']"); await clicar("[data-salvar-config]");
    const envio = chamadas.find((c) => c.metodo === "PUT")!.corpo;
    expect((envio.dados ?? envio).documentosAssinar).toEqual([{ modeloId: "m1", cargoIds: ["c1"], obrigatorio: false }]);
  });

  it("o RH vê cada documento com a situação", async () => {
    await act(async () => { root.render(createElement(AssinaturasDaAdmissao, { itens: [CONTRATO, item("d1", "Uso do celular", true), { ...item("d2", "Uso de imagem", false, "RECUSADO"), motivo: "Prefiro não" }] })); });
    expect([...document.querySelectorAll<HTMLElement>("[data-assinatura-item]")].map((e) => e.dataset.assinaturaItem)).toEqual(["ASSINADO", "PENDENTE", "RECUSADO"]);
    expect(document.body.textContent).toContain("Prefiro não");
  });
});

describe("As regras da lista", () => {
  it("lê o gravado sem confiar, e lista de cargos vazia nunca vira todos", () => {
    expect(lerFila(null)).toEqual([]); expect(lerFila({})).toEqual([]);
    expect(lerFila([{ modeloId: "m1", obrigatorio: "sim" }, { modeloId: "m1" }, { cargoIds: null }, 3, { modeloId: "m2", cargoIds: [], obrigatorio: true }]))
      .toEqual([{ modeloId: "m1", cargoIds: null, obrigatorio: false }, { modeloId: "m2", cargoIds: [], obrigatorio: true }]);
    const fila = lerFila([{ modeloId: "m1", cargoIds: null }, { modeloId: "m2", cargoIds: ["c1"] }, { modeloId: "m3", cargoIds: [] }]);
    expect(filaDoCargo(fila, "c1").map((d) => d.modeloId)).toEqual(["m1", "m2"]);
    expect(filaDoCargo(fila, null).map((d) => d.modeloId)).toEqual(["m1"]);
  });
  it("o campo que só o RH preenche tira o modelo da lista; o dia da entrega, não", () => {
    const m = { nome: "x", tipo: "TERMO", texto: "Entregue em {{entregaEm}} a {{nome}}.", temItens: false, exigeAssinatura: true, ativo: true };
    expect(motivoForaDaFila(m)).toBeNull();
    expect(motivoForaDaFila({ ...m, texto: "{{qualquer}}" })).toBe("Pede “{{qualquer}}”");
    expect(motivoForaDaFila({ ...m, tipo: "OUTRO" })).toContain("Pede");
    expect(motivoForaDaFila({ ...m, ativo: false })).toBe("Modelo inativo");
  });
  it("o que falta, o link e o prazo da sequência", () => {
    const itens = [CONTRATO, item("d1", "A", true), item("d2", "B", false)];
    expect(textoDoQueFalta(itens)).toBe("Falta assinar: A");
    expect(temLinkDaFila({ situacao: "ASSINADO", assinaturas: itens })).toBe(true);
    expect(temLinkDaFila({ situacao: "ADMITIDO", assinaturas: itens })).toBe(false);
    const t = new Date(HORA), limite = SEQUENCIA_MINUTOS * 60_000;
    expect([sequenciaVale(t, new Date(t.getTime() + limite)), sequenciaVale(t, new Date(t.getTime() + limite + 1)), sequenciaVale(null, t)]).toEqual([true, false, false]);
  });
});
