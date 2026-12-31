/** "Cheguei" sem os 4 s de espera: vale a posição que o Meu dia já acompanha; parado o acompanhamento, uma leitura nova. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEITURA_ACOMPANHADA_MS, observarPosicao, posicaoDaChegada } from "@/lib/tecnico/geo";

type Leitura = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
const em = (latitude: number) => ({ coords: { latitude, longitude: -49.26, accuracy: 12 } });
let mandar: Leitura; const ler = vi.fn((ok: Leitura) => ok(em(-1)));
beforeEach(() => {
  ler.mockClear();
  vi.stubGlobal("navigator", { geolocation: { watchPosition: (ok: Leitura) => { mandar = ok; return 1; }, clearWatch: () => {}, getCurrentPosition: ler } });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("posicaoDaChegada", () => {
  it("com o Meu dia acompanhando: a última leitura, na hora, sem ler de novo", async () => {
    const parar = observarPosicao(() => {});
    mandar(em(-16.68));
    expect(await posicaoDaChegada(4000)).toEqual({ lat: -16.68, lng: -49.26, precisao: 12 });
    expect(ler).not.toHaveBeenCalled();
    parar();
  });
  it("sem acompanhamento, sem leitura ainda ou com a leitura velha: lê de novo", async () => {
    expect((await posicaoDaChegada(4000))?.lat).toBe(-1);
    const parar = observarPosicao(() => {});
    expect((await posicaoDaChegada(4000))?.lat).toBe(-1);
    mandar(em(-16.68));
    expect((await posicaoDaChegada(4000, Date.now() + LEITURA_ACOMPANHADA_MS + 1))?.lat).toBe(-1);
    parar(); parar(); // parar duas vezes não desconta de outro acompanhamento
    expect((await posicaoDaChegada(4000))?.lat).toBe(-1);
    const parar2 = observarPosicao(() => {});
    expect((await posicaoDaChegada(4000))?.lat).toBe(-1); // a leitura do acompanhamento anterior não fica
    parar2();
  });
});
