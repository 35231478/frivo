/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5) — as regras puras (lib/tecnico/chegada-gps), o raio na
 * configuração do App do colaborador, o "Cheguei" que leva a posição do local e o cartão que diz se a unidade
 * está sem posição. Sem banco.
 */
import { describe, expect, it } from "vitest";
import {
  ORIGEM_CHEGADA_APP, PRECISAO_MAX_GRAVAR_M, RAIO_CHEGADA_PADRAO, candidatasChegada, chegadaPerto, dentroDoRaio, detalhePosicaoLocal,
  leituraServeParaLocal, limiteRaioChegada, nomeDoLocalChegada, origemAoEditarPosicao, raioChegadaSchema, recusar, recusasDeHoje, temPosicao,
  tituloChegada, type CartaoChegada,
} from "@/lib/tecnico/chegada-gps";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";
import { avisoClienteSchema } from "@/lib/tecnico/aviso-cliente";
import { montarCartao } from "@/lib/tecnico/dia";

const LOCAL = { lat: -23.5, lng: -46.6 };
const rota = (destino: string) => `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(destino)}`;

describe("o raio (configuração da empresa)", () => {
  it("padrão de fábrica 150 m, no ConfigApp e na linha sem a coluna", () => {
    expect(RAIO_CHEGADA_PADRAO).toBe(150);
    expect(CONFIG_APP_PADRAO.raioChegadaM).toBe(150);
    expect(normalizarConfigApp(null).raioChegadaM).toBe(150);
    expect(normalizarConfigApp({ appRastrearLocalizacao: true }).raioChegadaM).toBe(150);
  });
  it("valor da empresa vale; 0 = sem a pergunta; abaixo de 30 sobe a 30; acima de 1000 desce a 1000; lixo = padrão", () => {
    expect(normalizarConfigApp({ appRaioChegadaM: 300 }).raioChegadaM).toBe(300);
    expect(limiteRaioChegada(0)).toBe(0);
    expect(limiteRaioChegada(-5)).toBe(0);
    expect(limiteRaioChegada(10)).toBe(30);
    expect(limiteRaioChegada(5000)).toBe(1000);
    expect(limiteRaioChegada(Number.NaN)).toBe(150);
    expect(limiteRaioChegada("200")).toBe(150);
  });
  it("ida e volta pelo PUT da tela (App do colaborador): o raio vai junto e volta igual", () => {
    const payload = configAppParaPayload({ ...CONFIG_APP_PADRAO, raioChegadaM: 250 });
    expect(payload.appRaioChegadaM).toBe(250);
    expect(normalizarConfigApp(payload).raioChegadaM).toBe(250);
    expect(configAppParaPayload(CONFIG_APP_PADRAO).appRaioChegadaM).toBe(150);
  });
  it("a validação do PUT: 0 ou 30 a 1000, inteiro", () => {
    for (const ok of [0, 30, 150, 1000]) expect(raioChegadaSchema.safeParse(ok).success, String(ok)).toBe(true);
    for (const ruim of [-1, 10, 29, 1001, 150.5]) expect(raioChegadaSchema.safeParse(ruim).success, String(ruim)).toBe(false);
  });
});

describe("dentro do raio", () => {
  it("a 55 m com raio 150: sim; a 1,1 km: não; raio 0: nunca", () => {
    expect(dentroDoRaio({ lat: -23.5005, lng: -46.6, precisao: 10 }, LOCAL, 150)).toBe(true);
    expect(dentroDoRaio({ lat: -23.51, lng: -46.6, precisao: 10 }, LOCAL, 150)).toBe(false);
    expect(dentroDoRaio({ lat: -23.5005, lng: -46.6, precisao: 10 }, LOCAL, 0)).toBe(false);
  });
  it("a precisão do GPS conta a favor até o tamanho do raio; leitura pior que 1 km não decide", () => {
    // ~170 m do local
    const p = { lat: -23.50153, lng: -46.6 };
    expect(dentroDoRaio({ ...p, precisao: 5 }, LOCAL, 150)).toBe(false);
    expect(dentroDoRaio({ ...p, precisao: 40 }, LOCAL, 150)).toBe(true);
    expect(dentroDoRaio({ lat: -23.5, lng: -46.6, precisao: 1500 }, LOCAL, 150)).toBe(false);
    expect(dentroDoRaio(null, LOCAL, 150)).toBe(false);
  });
  it("de várias OS, a mais perto dentro do raio", () => {
    const a = { id: "a", local: LOCAL };
    const b = { id: "b", local: { lat: -23.5008, lng: -46.6 } };
    expect(chegadaPerto([a, b], { lat: -23.5007, lng: -46.6, precisao: 5 }, 150)?.id).toBe("b");
    expect(chegadaPerto([a, b], { lat: -23.6, lng: -46.6, precisao: 5 }, 150)).toBeNull();
  });
});

describe("as OS que podem perguntar", () => {
  const c = (atividadeId: string, x: Partial<CartaoChegada> = {}): CartaoChegada => ({ atividadeId, dia: "2026-11-12", rota: rota("-23.5,-46.6"), unidade: "Loja Centro", cliente: "Hospital", ...x });
  const todas = (lista: CartaoChegada[], recusadas = new Set<string>(), naoChegou = (_: CartaoChegada) => true) =>
    candidatasChegada(lista, { hoje: "2026-11-12", recusadas, aindaNaoChegou: naoChegou }).map((x) => x.c.atividadeId);
  it("só de hoje, antes do 'Cheguei', com posição na rota, sem pedido travando e sem 'Agora não'", () => {
    const lista = [
      c("ok"), c("ontem", { dia: "2026-11-11" }), c("amanha", { dia: "2026-11-13" }), c("escrita", { rota: rota("Rua A, 10") }),
      c("semRota", { rota: null }), c("pedido", { aguardandoPedido: true }), c("recusada"), c("chegou"),
    ];
    expect(todas(lista, new Set(["recusada"]), (x) => x.atividadeId !== "chegou")).toEqual(["ok"]);
  });
  it("o nome da pergunta: a unidade; sem ela, o local; sem ele, o cliente", () => {
    expect(nomeDoLocalChegada(c("a"))).toBe("Loja Centro");
    expect(nomeDoLocalChegada(c("a", { unidade: null, local: { nome: "Galpão 3" } }))).toBe("Galpão 3");
    expect(nomeDoLocalChegada(c("a", { unidade: " ", local: null }))).toBe("Hospital");
    // nome que não diz o lugar: o cliente (23/12, "Chegou em Principal?")
    expect(nomeDoLocalChegada(c("a", { unidade: "Principal" }))).toBe("Hospital");
    expect(nomeDoLocalChegada(c("a", { unidade: null, local: { nome: "Matriz" } }))).toBe("Hospital");
    expect(nomeDoLocalChegada(c("a", { unidade: "Principal", cliente: "" }))).toBe("Principal");
    expect(tituloChegada("Loja Centro")).toBe("Chegou em Loja Centro?");
  });
  it("'Agora não' vale para a atividade NAQUELE dia; o de ontem cai sozinho", () => {
    const r = recusar({ velha: "2026-11-11" }, "a1", "2026-11-12");
    expect(r).toEqual({ a1: "2026-11-12" });
    expect([...recusasDeHoje(r, "2026-11-12")]).toEqual(["a1"]);
    expect([...recusasDeHoje(r, "2026-11-13")]).toEqual([]);
    expect([...recusasDeHoje(null, "2026-11-12")]).toEqual([]);
  });
});

describe("a posição do local", () => {
  it("sem posição = nula ou 0,0 (a mesma regra da rota)", () => {
    expect(temPosicao(-23.5, -46.6)).toBe(true);
    expect(temPosicao(null, -46.6)).toBe(false);
    expect(temPosicao(0, 0)).toBe(false);
    expect(temPosicao(Number.NaN, 1)).toBe(false);
  });
  it("só leitura com precisão conhecida e de até 100 m vira posição do local", () => {
    expect(PRECISAO_MAX_GRAVAR_M).toBe(100);
    expect(leituraServeParaLocal({ lat: -23.5, lng: -46.6, precisao: 100 })).toBe(true);
    expect(leituraServeParaLocal({ lat: -23.5, lng: -46.6, precisao: 101 })).toBe(false);
    expect(leituraServeParaLocal({ lat: -23.5, lng: -46.6, precisao: null })).toBe(false);
    expect(leituraServeParaLocal({ lat: 0, lng: 0, precisao: 5 })).toBe(false);
    expect(leituraServeParaLocal(null)).toBe(false);
  });
  it("o 'Cheguei' aceita posicaoLocal (lat, lng, precisão) e recusa o que vier a mais", () => {
    expect(avisoClienteSchema.safeParse({ evento: "CHEGOU", posicaoLocal: { lat: -23.5, lng: -46.6, precisao: 12 } }).success).toBe(true);
    expect(avisoClienteSchema.safeParse({ evento: "CHEGOU" }).success).toBe(true);
    expect(avisoClienteSchema.safeParse({ evento: "CHEGOU", posicaoLocal: { lat: -23.5, lng: -46.6, precisao: 12, bateria: 80 } }).success).toBe(false);
    expect(avisoClienteSchema.safeParse({ evento: "CHEGOU", posicaoLocal: { lat: 95, lng: -46.6, precisao: 12 } }).success).toBe(false);
  });
  it("o histórico da OS diz o local, a precisão e a posição", () => {
    expect(detalhePosicaoLocal("Loja Centro", { lat: -23.5, lng: -46.6, precisao: 12.4 }))
      .toBe("\"Loja Centro\" não tinha posição no cadastro: ficou a do aparelho na chegada do técnico (precisão do GPS 12 m). Posição -23.500000, -46.600000.");
    expect(ORIGEM_CHEGADA_APP).toBe("CHEGADA_APP");
  });
  it("o escritório mudou a posição: a origem 'chegada pelo app' sai; sem mudança, fica", () => {
    const antes = { latitude: -23.5, longitude: -46.6 };
    const limpa = { posicaoOrigem: null, posicaoRegistradaEm: null, posicaoRegistradaPorId: null, posicaoPrecisaoM: null };
    expect(origemAoEditarPosicao(antes, { latitude: -23.4, longitude: -46.6 })).toEqual(limpa);
    expect(origemAoEditarPosicao(antes, { latitude: null, longitude: null })).toEqual(limpa);
    expect(origemAoEditarPosicao(antes, { latitude: -23.5, longitude: -46.6 })).toEqual({});
    expect(origemAoEditarPosicao(antes, {})).toEqual({});
  });
});

describe("o cartão diz se a unidade está sem posição (só o sim/não)", () => {
  const base = {
    id: "a1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: null, semHorario: false, duracaoMin: null, observacao: null, planoVisitasId: null, prazo: null, iniciadaEm: null,
    tipoOs: null, _count: { equipamentos: 0, servicosAdicionais: 0 }, equipamentos: [], pausas: [],
  };
  const os = (unidadeId: string | null, unidade: Record<string, unknown> | null) => ({
    id: "os1", numero: "OS-1", status: "ABERTA", prioridade: "NORMAL", descricao: "", origem: "MANUAL", observacoes: null, prazoExecucao: null,
    clienteId: "c1", unidadeId, criadoPor: null, projetoVinculo: null,
    cliente: { nome: "Hospital", nomeFantasia: null, telefone: null, endereco: "Rua A", numero: "1", bairro: null, cidade: "São Paulo", estado: "SP", cep: null },
    unidade,
  });
  const u = (lat: number | null, lng: number | null) => ({ nome: "Loja Centro", logradouro: "Rua B", numero: "2", complemento: null, bairro: null, cidade: "São Paulo", estado: "SP", cep: null, latitude: lat, longitude: lng, telefone: null });
  const montar = (o: ReturnType<typeof os>) => montarCartao({ ...base, ordemServico: o } as never);
  it("unidade sem latitude/longitude (ou 0,0): true; com posição: false; OS sem unidade: false", () => {
    expect(montar(os("u1", u(null, null))).localSemPosicao).toBe(true);
    expect(montar(os("u1", u(0, 0))).localSemPosicao).toBe(true);
    expect(montar(os("u1", u(-23.5, -46.6))).localSemPosicao).toBe(false);
    expect(montar(os(null, null)).localSemPosicao).toBe(false);
  });
});
