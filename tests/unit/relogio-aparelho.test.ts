// @vitest-environment happy-dom
/**
 * Dia inteiro simulado (2ª rodada da varredura, 22/12): o celular do Paulo com o relógio adiantado 3h17. O servidor
 * gravava as horas certas, mas o aparelho carimbava a foto tirada às 13:46 com "17:03" (marca d'água do relatório do
 * cliente) e o Concluir mostrava "13:38–17:04 · 3h26" num serviço de 9 minutos.
 *
 * O relógio do app passa a ser acertado pela hora do servidor (cabeçalho Date de cada resposta), guardada no aparelho.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESVIO_MINIMO_MS, agoraAcertado, desvioDoRelogio, esquecerDesvio, registrarHoraDoServidor } from "@/lib/tecnico/relogio";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { montarLinhasMarca } from "@/components/tecnico/captura";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { dataHoraMarca } from "@/lib/fuso";

// O aparelho acha que são 17:03 (Brasília); o servidor sabe que são 13:46
const APARELHO = Date.parse("2026-12-22T20:03:00.000Z");
const SERVIDOR = Date.parse("2026-12-22T16:46:00.000Z");

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(APARELHO); localStorage.clear(); esquecerDesvio(); });
afterEach(() => { vi.useRealTimers(); esquecerDesvio(); });

describe("o relógio acertado pela hora do servidor", () => {
  it("o aparelho adiantado 3h17: a hora de agora é a do servidor", () => {
    registrarHoraDoServidor(new Date(SERVIDOR).toUTCString());
    expect(agoraAcertado().toISOString()).toBe("2026-12-22T16:46:00.000Z");
    // e continua andando junto com o aparelho
    vi.setSystemTime(APARELHO + 5 * 60_000);
    expect(agoraAcertado().toISOString()).toBe("2026-12-22T16:51:00.000Z");
  });

  it("diferença pequena (rede, o Date só tem segundos) não conta: vale o relógio do aparelho", () => {
    registrarHoraDoServidor(new Date(APARELHO - DESVIO_MINIMO_MS + 1000).toUTCString());
    expect(desvioDoRelogio()).toBe(0);
    expect(agoraAcertado().getTime()).toBe(APARELHO);
  });

  it("sem cabeçalho ou com cabeçalho inválido, nada muda", () => {
    registrarHoraDoServidor(new Date(SERVIDOR).toUTCString());
    registrarHoraDoServidor(null);
    registrarHoraDoServidor("não é data");
    expect(agoraAcertado().toISOString()).toBe("2026-12-22T16:46:00.000Z");
  });

  it("fica guardado no aparelho: vale sem sinal e depois de fechar o app", async () => {
    registrarHoraDoServidor(new Date(SERVIDOR).toUTCString());
    vi.resetModules();
    const outro = await import("@/lib/tecnico/relogio");
    expect(outro.agoraAcertado().toISOString()).toBe("2026-12-22T16:46:00.000Z");
  });

  it("a resposta do servidor ao motor do app já acerta o relógio", async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    const banco = await BancoTecnico.abrir("uR");
    const fetch = vi.fn(async () => new Response(JSON.stringify({ atividades: [] }), { status: 200, headers: { "content-type": "application/json", date: new Date(SERVIDOR).toUTCString() } }));
    const motor = new MotorSync(banco, { fetch: fetch as unknown as typeof globalThis.fetch, online: () => true, agora: () => Date.now() });
    await motor.baixarLista("meuDia", "/api/tecnico/meu-dia?dia=2026-12-22").catch(() => null);
    expect(fetch).toHaveBeenCalled();
    expect(agoraAcertado().toISOString()).toBe("2026-12-22T16:46:00.000Z");
    banco.fechar();
  });

  it("a marca d'água da foto leva a hora acertada, não a do aparelho", async () => {
    registrarHoraDoServidor(new Date(SERVIDOR).toUTCString());
    const linhas = await montarLinhasMarca({ ...CONFIG_APP_PADRAO, marcaDaguaOs: true, marcaDaguaEndereco: false, marcaDaguaCoordenadas: false }, { osNumero: "OS-1287" });
    expect(linhas[0]).toBe(dataHoraMarca(new Date(SERVIDOR)));
    expect(linhas[0]).toContain("13:46");
    expect(linhas[1]).toBe("OS-1287");
  });
});
