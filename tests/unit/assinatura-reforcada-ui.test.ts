// @vitest-environment happy-dom
/**
 * A tela da assinatura reforçada: o visto parte a parte, os campos só com tudo visto, a localização pedida ao assinar (a
 * recusa não impede), o texto que mudou volta para a leitura, o CPF fora do endereço no link e a chave na configuração.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PNG } from "./assinatura-reforcada-util";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
const geo = vi.hoisted(() => ({ posicao: null as any, pedidos: 0 }));
vi.mock("@/lib/tecnico/geo", () => ({ posicaoAtual: async () => { geo.pedidos++; return geo.posicao; } }));
// A câmera e o quadro não existem no DOM de teste: um toque entrega a foto e o desenho
vi.mock("@/components/ui/captura-foto", () => ({ CapturaFoto: ({ onValor }: any) => createElement("button", { type: "button", "data-foto": true, onClick: () => onValor(PNG) }) }));
vi.mock("@/components/os/campo-assinatura", () => ({ CampoAssinatura: ({ onSalvar, semNome }: any) => createElement("button", { type: "button", "data-desenho": semNome ? "sem-nome" : "com-nome", onClick: () => onSalvar({ resposta: "", arquivoUrl: PNG }) }) }));

import { DocumentoDoLink } from "@/components/assinatura/documento-link";
import { AdmissaoConfigClient } from "@/components/config/admissao-config-client";

let caixa: HTMLDivElement, root: Root;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let responder: (url: string, corpo: any) => { status: number; dados: any };
const parte = (ordem: number, vistoEm: string | null = null) => ({ ordem, titulo: `CLÁUSULA ${ordem}`, texto: `Texto da cláusula ${ordem}.`, hash: `h${ordem}`, vistoEm });
const doc = (partes: any[], hash = "H") => ({ titulo: "Termo de responsabilidade", empresa: "Clima Modelo", colaborador: "Marina", assinadoEm: null, assinadoPor: null, leitura: { hash, partes } });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };
const digitar = async (s: string, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call($(s), v); $(s)!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
beforeEach(() => {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa); chamadas.length = 0; geo.posicao = null; geo.pedidos = 0;
  (globalThis as any).fetch = vi.fn(async (url: string, op: any = {}) => {
    const corpo = op.body ? JSON.parse(op.body) : undefined;
    chamadas.push({ url: String(url), metodo: op.method ?? "GET", corpo });
    const r = responder(String(url), corpo);
    return { ok: r.status < 400, status: r.status, json: async () => r.dados } as never;
  });
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

/** Abre o link com o CPF */
async function abrir() {
  await act(async () => { root.render(createElement(DocumentoDoLink, { token: "tok" })); });
  await digitar("[data-cpf-documento]", "529.982.247-25");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar();
}

describe("Leitura por partes no link do documento", () => {
  it("o CPF vai no corpo e nunca no endereço; o recusado fica no campo e nada do documento aparece", async () => {
    responder = () => ({ status: 403, dados: { erro: "CPF diferente do cadastro. Confira o número." } });
    await abrir();
    expect(document.body.textContent).toContain("CPF diferente do cadastro");
    expect(document.body.textContent).not.toContain("Termo");
    expect(chamadas[0]).toEqual({ url: "/api/publico/documento/tok", metodo: "POST", corpo: { cpf: "52998224725" } });
  });

  it("um visto por vez, os campos só no fim, a localização pedida ao assinar e a recusa não impede", async () => {
    responder = (url, corpo) => url.endsWith("/visto") ? { status: 200, dados: { ordem: corpo.ordem, vistoEm: "2026-12-30T12:00:00.000Z" } }
      : url.endsWith("/assinar") ? { status: 200, dados: { ...doc([]), leitura: null, assinadoEm: "2026-12-30T12:05:00.000Z", assinadoPor: "Marina Exemplo" } } : { status: 200, dados: doc([parte(1), parte(2)]) };
    await abrir();
    expect($("[data-progresso-vistos]")!.dataset.progressoVistos).toBe("0/2");
    expect($("[data-assinar]")).toBeNull();
    expect($("[data-dar-visto='2']")).toBeNull();
    await clicar("[data-dar-visto='1']");
    expect($("[data-parte='1']")!.dataset.vista).toBe("sim");
    expect($("[data-parte='1'] [data-hora-visto]")!.textContent).toContain("30/12/2026 09:00");
    await clicar("[data-dar-visto='2']");
    expect($<HTMLButtonElement>("[data-assinar]")!.disabled).toBe(true);
    await digitar("[data-assinatura-nome]", "Marina Exemplo");
    await clicar("[data-foto]");
    expect($<HTMLButtonElement>("[data-assinar]")!.disabled).toBe(true);
    await clicar("[data-desenho='sem-nome']");
    expect(geo.pedidos).toBe(0);
    await clicar("[data-assinar]");
    expect(geo.pedidos).toBe(1);
    expect(chamadas.at(-1)!.corpo).toEqual({ nome: "Marina Exemplo", selfie: PNG, desenho: PNG, hash: "H", localizacao: null, cpf: "52998224725" });
    expect($("[data-assinado-em]")!.textContent).toContain("Assinado por Marina Exemplo");
    expect($("[data-baixar-via]")).toBeTruthy();
  });

  it("com permissão, a posição vai na assinatura; o texto que mudou volta para a leitura com o motivo", async () => {
    geo.posicao = { lat: -16.68, lng: -49.26, precisao: 12 };
    let leituras = 0;
    responder = (url) => url.endsWith("/assinar") ? { status: 409, dados: { erro: "O texto mudou depois da abertura. Leia de novo as partes sem visto." } }
      : { status: 200, dados: leituras++ ? doc([parte(1, "2026-12-30T12:00:00.000Z"), parte(2)], "H2") : doc([parte(1, "2026-12-30T12:00:00.000Z")]) };
    await abrir();
    await digitar("[data-assinatura-nome]", "Marina Exemplo"); await clicar("[data-foto]"); await clicar("[data-desenho]"); await clicar("[data-assinar]");
    expect(chamadas.find((c) => c.url.endsWith("/assinar"))!.corpo.localizacao).toEqual({ latitude: -16.68, longitude: -49.26, precisao: 12 });
    expect($("[data-erro-assinatura]")!.textContent).toContain("O texto mudou");
    expect($("[data-dar-visto='2']")).toBeTruthy();
    expect($("[data-assinar]")).toBeNull();
  });
});

describe("Configurações › Admissão digital", () => {
  it("desligada por padrão; ligada, pede nome e cargo antes de salvar", async () => {
    const cfg = { contratoModelo: "", orientacoes: "", documentos: [], validadeDias: 7, experienciaDias: 45, experienciaProrrogacaoDias: 45, assinaturaReforcada: false, representanteNome: "", representanteCargo: "", documentosAssinar: [], modelos: [], cargos: [], camposDesconhecidos: [] };
    responder = (_u, corpo) => ({ status: 200, dados: { ...cfg, ...corpo } });
    await act(async () => { root.render(createElement(AdmissaoConfigClient)); }); await esperar();
    expect($("[data-representante-nome]")).toBeNull();
    await clicar("[data-assinatura-reforcada] [role=switch]");
    await clicar("[data-salvar-config]");
    expect(document.body.textContent).toContain("Informe o cargo de quem assina pela empresa.");
    expect(chamadas.filter((c) => c.metodo !== "GET")).toHaveLength(0);
    await digitar("[data-representante-nome]", "Paulo Modelo"); await digitar("[data-representante-cargo]", "Diretor");
    await clicar("[data-salvar-config]");
    expect(chamadas.filter((c) => c.metodo !== "GET")).toHaveLength(1);
  });
});
