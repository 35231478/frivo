/** O endereço no mapa: só na cidade digitada, sem repetir consulta, e o ponto fora da cidade (lib/geocode, lib/operacao/posicao-suspeita) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buscarEndereco, chaveDoEndereco, escolherResultado, textoSemPosicao } from "@/lib/geocode";
import { posicoesSuspeitas } from "@/lib/operacao/posicao-suspeita";

const achado = (city: string, state: string, lat = "-16.3", campo = "city") => ({ lat, lon: "-48.9", address: { [campo]: city, state } });
const ANAPOLIS = { cidade: "Anápolis", estado: "GO" };

describe("o resultado que serve", () => {
  it("o primeiro na cidade e na UF digitadas, sem acento e em qualquer campo de cidade", () => {
    expect(escolherResultado(ANAPOLIS, [achado("Goiânia", "Goiás", "-16.6"), achado("Anapolis", "Goiás", "-16.31", "municipality")])).toEqual({ status: "ACHOU", lat: -16.31, lng: -48.9 });
  });
  it("só em outra cidade (ou na cidade de mesmo nome de outra UF): não serve, e diz onde achou", () => {
    const r = escolherResultado(ANAPOLIS, [achado("Goiânia", "Goiás")]);
    expect(r).toEqual({ status: "OUTRA_CIDADE", achou: "Goiânia/GO" });
    expect(textoSemPosicao(r as any)).toBe("Endereço encontrado só em outra cidade: Goiânia/GO.");
    expect(escolherResultado({ cidade: "Bom Jesus", estado: "GO" }, [achado("Bom Jesus", "Piauí")])).toEqual({ status: "OUTRA_CIDADE", achou: "Bom Jesus/PI" });
    expect(escolherResultado(ANAPOLIS, [])).toEqual({ status: "NAO_ACHOU" });
  });
});

describe("a consulta", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("o mesmo endereço sai uma vez; endereços diferentes, um por segundo; a falha pode ser tentada de novo", async () => {
    let ok = true;
    const f = vi.fn(async () => new Response(JSON.stringify([achado("Anápolis", "Goiás")]), { status: ok ? 200 : 503 }));
    vi.stubGlobal("fetch", f);
    const e = (logradouro: string) => ({ logradouro, numero: "10", ...ANAPOLIS });
    const a = buscarEndereco(e("Rua A")), b = buscarEndereco(e("rua  a")), c = buscarEndereco(e("Rua B"));
    expect(chaveDoEndereco(e("Rua A"))).toBe("rua a|10|anapolis|go");
    expect([await a, await b].map((r) => r.status)).toEqual(["ACHOU", "ACHOU"]);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1200);
    expect((await c).status).toBe("ACHOU");
    expect(f).toHaveBeenCalledTimes(2);
    ok = false;
    const d = buscarEndereco(e("Rua C")); await vi.advanceTimersByTimeAsync(1200);
    expect((await d).status).toBe("FALHOU");
    ok = true;
    const g = buscarEndereco(e("Rua C")); await vi.advanceTimersByTimeAsync(1200);
    expect((await g).status).toBe("ACHOU");
  });
});

it("ponto longe dos demais da cidade é suspeito; poucos vizinhos ou outra cidade, não", () => {
  const l = (id: string, lat: number, lng: number, cidade = "Anápolis") => ({ id, cidade, estado: "GO", lat, lng });
  const centro = [l("a", -16.32, -48.95), l("b", -16.33, -48.96), l("c", -16.3, -48.94), l("d", -16.35, -48.9)];
  const r = posicoesSuspeitas([...centro, l("goiania", -16.68, -49.25, "ANAPOLIS"), l("so", -10, -40, "Ceres")]);
  expect([...r.keys()]).toEqual(["goiania"]);
  expect(Math.round(r.get("goiania")!)).toBeGreaterThan(45);
});
