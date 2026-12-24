// @vitest-environment happy-dom
/**
 * Leva campo 05/12 — T4, item 18: OS SIMULTÂNEAS.
 *  - a opção da empresa (Equipes › App do colaborador): uma por vez / mais de uma no mesmo local (padrão) / sem restrição;
 *  - a regra é pelo LOCAL de atendimento (o endereço da unidade; sem ele, o do cliente), não só pelo cliente;
 *  - no aparelho (sem sinal): "A caminho", "Cheguei" e "Retomar" perguntam "A OS-0000 está em andamento em [local].
 *    Pausar e iniciar esta?" — "Voltar" não grava nada; "Pausar e iniciar" pede o motivo da pausa da OUTRA OS e segue;
 *  - "Cheguei" longe do endereço avisa com a distância e pergunta (não bloqueia);
 *  - horas de OS simultâneas não contam em dobro.
 * (O servidor confere de novo ao sincronizar: leva-campo-t4-simultaneas-pg.)
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp, type ConfigApp } from "@/lib/tecnico/config-app";
import {
  ROTULO_SIMULTANEAS, chaveDoLocal, conflitoSimultanea, faixasDeExecucao, modoSimultaneas, partilharHoras, nomeDoLocal, textoConflito, type Ocupada,
} from "@/lib/tecnico/simultaneas";
import { ocupadasNoAparelho } from "@/lib/tecnico/simultaneas-aparelho";
import { aplicarPrivacidade, linkRota, localDoAtendimento } from "@/lib/tecnico/cartao";
import { coordDaRota, distanciaLonge, textoLonge } from "@/lib/tecnico/chegada-longe";
import { horasPartilhadas } from "@/lib/projetos/horas-simultaneas-server";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => false) }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar, Avisos: () => null }));
vi.mock("@/components/tecnico/captura", () => ({ BotaoDitar: () => null, BotaoFoto: () => null, Miniatura: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

/* ───────── as regras puras ───────── */

describe("a opção da empresa", () => {
  it("nasce em 'mais de uma no mesmo local'; ida e volta pelo PUT; valor estranho cai no padrão", () => {
    expect(CONFIG_APP_PADRAO.osSimultaneas).toBe("MESMO_LOCAL");
    expect(normalizarConfigApp(null).osSimultaneas).toBe("MESMO_LOCAL");
    const c: ConfigApp = { ...CONFIG_APP_PADRAO, osSimultaneas: "UMA" };
    expect(configAppParaPayload(c).appOsSimultaneas).toBe("UMA");
    expect(normalizarConfigApp(configAppParaPayload(c))).toEqual(c);
    expect(modoSimultaneas("QUALQUER")).toBe("MESMO_LOCAL");
    expect(ROTULO_SIMULTANEAS).toEqual({ UMA: "Uma OS por vez", MESMO_LOCAL: "Mais de uma no mesmo local", LIVRE: "Sem restrição" });
  });
});

describe("o local de atendimento", () => {
  const cliente = (nome: string, endereco: string | null = null) => ({ nome, endereco, numero: null, bairro: null, cidade: endereco ? "Santos" : null, estado: endereco ? "SP" : null, cep: null });
  const unidade = (nome: string, logradouro: string | null, latitude: number | null = null) => ({ nome, logradouro, numero: "10", complemento: null, bairro: null, cidade: logradouro ? "Santos" : null, estado: "SP", cep: null, latitude, longitude: latitude === null ? null : -46.3 });

  it("é o endereço (unidade; sem ela, o cliente): o mesmo endereço é o mesmo local, mesmo de clientes diferentes", () => {
    const a = localDoAtendimento({ unidadeId: "u1", clienteId: "c1", unidade: unidade("Loja Centro", "Rua das Flores"), cliente: cliente("Mercado") });
    const b = localDoAtendimento({ unidadeId: "u9", clienteId: "c2", unidade: unidade("Farmácia", "RUA DAS FLÔRES"), cliente: cliente("Farmácia") });
    const c = localDoAtendimento({ unidadeId: "u2", clienteId: "c1", unidade: unidade("Loja Norte", "Av. Brasil"), cliente: cliente("Mercado") });
    expect(a.local.chave).toBe(b.local.chave);
    expect(a.local.chave).not.toBe(c.local.chave);
    expect(a.local.nome).toBe("Loja Centro");
    // sem endereço nenhum: a unidade; sem unidade, o cliente
    expect(chaveDoLocal({ endereco: "", unidadeId: "u7", clienteId: "c1" })).toBe("u:u7");
    expect(chaveDoLocal({ endereco: null, unidadeId: null, clienteId: "c1" })).toBe("c:c1");
    // a chave não leva o endereço para o aparelho
    expect(a.local.chave).not.toContain("flores");
  });

  it("sem 'Exibir dados do cliente', a chave fica e o nome do local sai", () => {
    const c = { cliente: "Mercado", telefone: "1", unidade: "Loja", endereco: "Rua", rota: null, descricao: "", local: { chave: "e:1", nome: "Loja" } };
    expect(aplicarPrivacidade(c, { exibirDadosCliente: false, exibirContatosCliente: true }).local).toEqual({ chave: "e:1", nome: null });
    expect(aplicarPrivacidade(c, { exibirDadosCliente: true, exibirContatosCliente: true }).local).toEqual({ chave: "e:1", nome: "Loja" });
  });
});

describe("o conflito", () => {
  const A: Ocupada = { atividadeId: "aA", osNumero: "OS-0001", local: { chave: "e:1", nome: "Loja Centro" } };
  it("mesmo local: só outra OS em OUTRO local bloqueia; uma por vez: qualquer outra; sem restrição: nada", () => {
    const mesmo = { atividadeId: "aC", local: { chave: "e:1", nome: "Loja Centro" } };
    const outro = { atividadeId: "aB", local: { chave: "e:2", nome: "Shopping Norte" } };
    expect(conflitoSimultanea("MESMO_LOCAL", mesmo, [A])).toBeNull();
    expect(conflitoSimultanea("MESMO_LOCAL", outro, [A])).toBe(A);
    expect(conflitoSimultanea("UMA", mesmo, [A])).toBe(A);
    expect(conflitoSimultanea("LIVRE", outro, [A])).toBeNull();
    expect(conflitoSimultanea("UMA", { atividadeId: "aA", local: null }, [A])).toBeNull(); // a própria não conta
    expect(textoConflito(A)).toBe("A OS-0001 está em andamento em Loja Centro. Pausar e iniciar esta?");
    // 23/12: "em andamento em Principal" não dizia onde
    expect(nomeDoLocal({ unidade: "Principal", endereco: "Rua 1", cliente: "Padaria Sol" })).toBe("Padaria Sol");
    expect(nomeDoLocal({ unidade: "Loja Centro", endereco: "Rua 1", cliente: "Padaria Sol" })).toBe("Loja Centro");
    expect(nomeDoLocal({ unidade: null, endereco: "Rua 1", cliente: "Padaria Sol" })).toBe("Rua 1");
    expect(textoConflito({ osNumero: "OS-0001", local: { chave: "e:1", nome: null } })).toBe("A OS-0001 está em andamento em outro local. Pausar e iniciar esta?");
  });
});

describe("horas sem contar em dobro", () => {
  const H = 3_600_000;
  const t0 = Date.parse("2026-12-01T11:00:00Z");
  it("duas OS sobrepostas do mesmo técnico: a soma é o tempo real (a união); o pedaço sobreposto é dividido", () => {
    // A: 8h–12h; B: 10h–14h (Brasília) → sobreposição de 2 h; união = 6 h
    const partes = partilharHoras([
      { id: "A", faixas: faixasDeExecucao(new Date(t0), new Date(t0 + 4 * H), []) },
      { id: "B", faixas: faixasDeExecucao(new Date(t0 + 2 * H), new Date(t0 + 6 * H), []) },
    ]);
    expect(partes.get("A")! / H).toBe(3);
    expect(partes.get("B")! / H).toBe(3);
    // a pausa da A no meio da B: aquele pedaço é só da B
    const comPausa = partilharHoras([
      { id: "A", faixas: faixasDeExecucao(new Date(t0), new Date(t0 + 4 * H), [{ inicio: new Date(t0 + 2 * H), fim: new Date(t0 + 4 * H) }]) },
      { id: "B", faixas: faixasDeExecucao(new Date(t0 + 2 * H), new Date(t0 + 6 * H), []) },
    ]);
    expect([comPausa.get("A")! / H, comPausa.get("B")! / H]).toEqual([2, 4]);
  });

  it("por pessoa: o colega que só estava numa delas fica com as horas inteiras", () => {
    const at = (id: string, ini: number, fim: number, tecnicoId: string, equipe: string[] = []) =>
      ({ id, iniciadaEm: new Date(ini), concluidaEm: new Date(fim), pausas: [], tecnicoId, tecnicosEquipe: equipe.map((t) => ({ tecnicoId: t })) });
    const A = at("A", t0, t0 + 4 * H, "t1", ["t2"]);
    const B = at("B", t0 + 2 * H, t0 + 6 * H, "t1");
    const h = horasPartilhadas([A], [B]);
    expect(h.get("A|t1")).toBe(3);
    expect(h.get("A|t2")).toBe(4);
  });

  it("a visita em aberto (reaberta ou esquecida) não tira horas das outras; concluída, entra na divisão", () => {
    const at = (id: string, ini: number, fim: number | null) => ({ id, iniciadaEm: new Date(ini), concluidaEm: fim === null ? null : new Date(fim), pausas: [], tecnicoId: "t1", tecnicosEquipe: [] });
    const A = at("A", t0, t0 + 4 * H), depois = at("C", t0 + 30 * 24 * H, t0 + 30 * 24 * H + 2 * H);
    // Duas esquecidas desde as 10h do primeiro dia: a de um mês depois continua com as 2 h dela
    const h = horasPartilhadas([A, depois], [at("x", t0 + 2 * H, null), at("y", t0 + 2 * H, null)]);
    expect([h.get("A|t1"), h.get("C|t1")]).toEqual([4, 2]);
    expect(horasPartilhadas([A], [at("x", t0 + 2 * H, t0 + 6 * H)]).get("A|t1")).toBe(3);
  });
});

describe("chegada longe do endereço", () => {
  it("compara a posição com as coordenadas da rota; perto (contando a precisão do GPS) não pergunta", () => {
    const rota = linkRota({ latitude: -23.95, longitude: -46.33 });
    expect(coordDaRota(rota)).toEqual({ lat: -23.95, lng: -46.33 });
    expect(coordDaRota(linkRota({ logradouro: "Rua X", cidade: "Santos" }))).toBeNull(); // só endereço escrito: sem conta
    const os = { lat: -23.95, lng: -46.33 };
    expect(distanciaLonge({ lat: -23.95, lng: -46.33, precisao: 10 }, os)).toBeNull();
    const longe = distanciaLonge({ lat: -23.97, lng: -46.33, precisao: 20 }, os)!;
    expect(longe).toBeGreaterThan(2000);
    expect(distanciaLonge({ lat: -23.9555, lng: -46.33, precisao: 200 }, os)).toBeNull(); // ~610 m, GPS ruim: não acusa
    expect(textoLonge(2300)).toBe("A posição do celular está a 2,3 km do endereço da OS. Registrar a chegada mesmo assim?");
    // número em pt-BR (vírgula decimal, ponto de milhar), a mesma função das outras distâncias (lib/geo)
    expect(textoLonge(84_512)).toContain("a 84,5 km do endereço");
    expect(textoLonge(1_234_500)).toContain("a 1.234,5 km do endereço");
    expect(textoLonge(850)).toContain("a 850 m do endereço");
  });
});

/* ───────── no aparelho (sem sinal) ───────── */

const LOJA = { chave: "e:loja", nome: "Loja Centro" };
const SHOPPING = { chave: "e:shop", nome: "Shopping Norte" };
const cartao = (atividadeId: string, osNumero: string, status: string, local: typeof LOJA, extra: Partial<CartaoTela> = {}): CartaoTela => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero, titulo: "Visita", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: null, hora: null,
  duracaoMin: null, cliente: "Mercado", telefone: null, unidade: local.nome, endereco: "Rua", rota: null, descricao: "", equipamentos: 0, atendidos: 0, adicionais: 0,
  pausa: null, local, ...extra,
});
const LISTA = [cartao("aA", "OS-0001", "EM_ANDAMENTO", LOJA), cartao("aB", "OS-0002", "AGENDADA", SHOPPING), cartao("aC", "OS-0003", "AGENDADA", LOJA)];

describe("quais OS ocupam (o que o aparelho sabe)", () => {
  const op = (tipo: string, atividadeId: string, dados: unknown, seq: number) => ({ id: `o${seq}`, seq, tipo, atividadeId, dados, criadoEm: "2026-12-01T12:00:00Z", estado: "pendente", tentativas: 0 }) as unknown as OperacaoFila;
  it("em andamento sem pausa; pausada no aparelho (ainda na fila) não ocupa; retomada volta a ocupar", () => {
    expect(ocupadasNoAparelho(LISTA, [], new Map(), 1).map((o) => o.atividadeId)).toEqual(["aA"]);
    const pausou = op("pausar", "aA", { clientId: "p1", motivo: "Almoço/intervalo", impedimento: false }, 1);
    expect(ocupadasNoAparelho(LISTA, [pausou], new Map(), 1)).toEqual([]);
    expect(ocupadasNoAparelho(LISTA, [pausou, op("retomar", "aA", { pausaClientId: "p1" }, 2)], new Map(), 1).map((o) => o.atividadeId)).toEqual(["aA"]);
    // a pausa que já veio do servidor
    expect(ocupadasNoAparelho([{ ...LISTA[0], pausa: { clientId: "p", motivo: "x", inicio: "2026-12-01T10:00:00Z", impedimento: true } }], [], new Map(), 1)).toEqual([]);
  });
});

let root: Root | null = null; let caixa: HTMLDivElement | null = null; let banco: BancoTecnico; let motor: MotorSync;
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };

beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  await banco.gravar("meuDia", { dados: { atividades: LISTA, anteriores: [] }, baixadoEm: Date.now() });
  avisos.confirmar.mockReset(); avisos.confirmar.mockImplementation(async () => false); avisos.toast.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar();
});

async function montarApp(filho: unknown, config: Partial<ConfigApp> = {}) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { HostSimultaneas } = await import("@/components/tecnico/simultaneas");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ProvedorTecnico, {
      usuario: USUARIO, config: { ...CONFIG_APP_PADRAO, ...config }, motorPronto: motor,
      children: [createElement(HostSimultaneas, { key: "host" }), createElement("div", { key: "tela" }, filho as any)],
    }));
  });
  await esperar();
}

/** Os botões "Cheguei" / "A caminho" de uma OS, com o mesmo gancho do card do Meu dia */
async function botoes(c: CartaoTela) {
  const { useAcoesDeChegada } = await import("@/components/tecnico/aviso-cliente");
  return function Botoes() {
    const a = useAcoesDeChegada(c);
    return createElement("div", null,
      createElement("button", { type: "button", "data-cheguei": "", onClick: a.chegar }, "Cheguei"),
      createElement("button", { type: "button", "data-a-caminho": "", onClick: a.aCaminho }, "A caminho"));
  };
}
const avisosNaFila = async () => (await banco.fila()).filter((o) => o.tipo === "avisoCliente").map((o) => `${o.atividadeId}:${(o as any).dados.evento}`);

describe("app: 'Cheguei' / 'A caminho' com outra OS em andamento", () => {
  it("em outro local pergunta; 'Voltar' não grava nada (sem sinal)", async () => {
    await montarApp(createElement(await botoes(LISTA[1])));
    await act(async () => { $("[data-cheguei]")!.click(); }); await esperar();
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(avisos.confirmar.mock.calls[0][0]).toEqual({ titulo: "Outra OS em andamento", mensagem: "A OS-0001 está em andamento em Loja Centro. Pausar e iniciar esta?", confirmarTexto: "Pausar e iniciar", cancelarTexto: "Voltar" });
    expect(await avisosNaFila()).toEqual([]);
    // "A caminho" já conta
    await act(async () => { $("[data-a-caminho]")!.click(); }); await esperar();
    expect(avisos.confirmar).toHaveBeenCalledTimes(2);
    expect(await avisosNaFila()).toEqual([]);
  });

  it("no mesmo local não pergunta (padrão); com 'uma OS por vez', pergunta; 'sem restrição', nunca", async () => {
    await montarApp(createElement(await botoes(LISTA[2])));
    await act(async () => { $("[data-a-caminho]")!.click(); }); await esperar();
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(await avisosNaFila()).toEqual(["aC:A_CAMINHO"]);
  });

  it("uma OS por vez: até no mesmo local pergunta", async () => {
    await montarApp(createElement(await botoes(LISTA[2])), { osSimultaneas: "UMA" });
    await act(async () => { $("[data-cheguei]")!.click(); }); await esperar();
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(await avisosNaFila()).toEqual([]);
  });

  it("sem restrição: grava direto", async () => {
    await montarApp(createElement(await botoes(LISTA[1])), { osSimultaneas: "LIVRE" });
    await act(async () => { $("[data-a-caminho]")!.click(); }); await esperar();
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(await avisosNaFila()).toEqual(["aB:A_CAMINHO"]);
  });

  it("'Pausar e iniciar': a pausa de sempre (pede o motivo) para a OUTRA OS; pausada, o toque segue — tudo na fila", async () => {
    avisos.confirmar.mockImplementation(async () => true);
    await montarApp(createElement(await botoes(LISTA[1])));
    await act(async () => { $("[data-a-caminho]")!.click(); }); await esperar();
    expect($("[data-modal-pausar]")).not.toBeNull();
    expect(await avisosNaFila()).toEqual([]); // ainda esperando o motivo
    await act(async () => { $("[data-motivo-pausa='Almoço/intervalo']")!.click(); }); await esperar(2);
    await act(async () => { $("[data-confirmar-pausa]")!.click(); }); await esperar();
    const fila = await banco.fila();
    expect(fila.map((o) => `${o.tipo}:${o.atividadeId}`)).toEqual(["pausar:aA", "avisoCliente:aB"]);
    expect((fila[0] as any).dados).toMatchObject({ motivo: "Almoço/intervalo", impedimento: false });
    expect($("[data-modal-pausar]")).toBeNull();
  });

  it("fechar a pausa sem pausar: nada é gravado", async () => {
    avisos.confirmar.mockImplementation(async () => true);
    await montarApp(createElement(await botoes(LISTA[1])));
    await act(async () => { $("[data-cheguei]")!.click(); }); await esperar();
    const fechar = document.body.querySelector<HTMLElement>("[aria-label='Fechar']");
    expect(fechar).not.toBeNull();
    await act(async () => { fechar!.click(); }); await esperar();
    expect(await banco.fila()).toEqual([]);
  });
});

describe("app: Retomar com outra OS em andamento", () => {
  it("pergunta antes de retomar (retomar volta a ocupar o técnico)", async () => {
    const { useRetomar } = await import("@/components/tecnico/pausa");
    const x = { atividade: { id: "aB", titulo: "Visita", status: "EM_ANDAMENTO", tipoOs: null }, pausa: { clientId: "pB", motivo: "x", impedimento: false, inicio: "2026-12-01T10:00:00Z" } } as any;
    const registrar = vi.fn(async () => {});
    function Retomar() { const { retomar } = useRetomar(x, registrar); return createElement("button", { type: "button", "data-retomar": "", onClick: retomar }, "Retomar"); }
    await montarApp(createElement(Retomar));
    await act(async () => { $("[data-retomar]")!.click(); }); await esperar();
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(registrar).not.toHaveBeenCalled();
  });
});

describe("escritório: Equipes › App do colaborador", () => {
  it("as 3 opções, o padrão marcado; escolher 'Uma OS por vez' e salvar manda a opção", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    const fetchFalso = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO })); });
    const radios = [...document.body.querySelectorAll<HTMLElement>("[data-secao-simultaneas] [role='radio']")];
    expect(radios.map((r) => [r.textContent, r.getAttribute("aria-checked")])).toEqual([
      ["Uma OS por vez", "false"], ["Mais de uma no mesmo local", "true"], ["Sem restrição", "false"],
    ]);
    expect(radios.every((r) => r.className.includes("min-h-[44px]"))).toBe(true);
    await act(async () => { radios[0].click(); });
    await act(async () => { $("[data-salvar]")!.click(); }); await esperar();
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.appOsSimultaneas).toBe("UMA");
    vi.unstubAllGlobals();
  });
});
