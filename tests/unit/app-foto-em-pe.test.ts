// @vitest-environment happy-dom
/**
 * FOTO EM PÉ (prioridade alta): as fotos da câmera do app tiradas com o celular deitado apareciam de lado na OS e no
 * relatório (o app fica em retrato, o quadro do vídeo continua em pé e a foto não tem marca de orientação). O giro é
 * decidido pela gravidade na hora do disparo e o quadro já sai girado.
 *  - giroPelaGravidade: Android e iOS (sinais invertidos), os 4 lados, histerese, deitado na mesa;
 *  - giroEfetivo: tela travada em retrato e tela que girou junto (o quadro já vem em pé);
 *  - quadroEmPe: dimensões trocadas em 90/270, translate para o centro, rotate, drawImage;
 *  - pedirMovimento: iOS concedido/negado, sem a função (Android), sem sensor, só uma vez por abertura do app.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  anguloDaTela, ehIos, esquecerPedidoMovimento, giroEfetivo, giroPelaGravidade, pedirMovimento, quadroEmPe, type Giro,
} from "@/lib/tecnico/orientacao-foto";

const G = 9.81;

describe("giroPelaGravidade", () => {
  it("Android (convenção W3C): em pé 0, ponta-cabeça 180, lado direito para cima 270, lado esquerdo para cima 90", () => {
    expect(giroPelaGravidade(0, G, false, 90)).toBe(0);
    expect(giroPelaGravidade(0, -G, false, 0)).toBe(180);
    expect(giroPelaGravidade(G, 0, false, 0)).toBe(270); // topo do celular apontando para a esquerda
    expect(giroPelaGravidade(-G, 0, false, 0)).toBe(90); // topo do celular apontando para a direita
  });

  it("iOS (sinais invertidos): os mesmos 4 lados com a leitura do iPhone", () => {
    expect(giroPelaGravidade(0, -G, true, 90)).toBe(0); // em pé no iPhone: y ≈ -9,8
    expect(giroPelaGravidade(0, G, true, 0)).toBe(180);
    expect(giroPelaGravidade(-G, 0, true, 0)).toBe(270);
    expect(giroPelaGravidade(G, 0, true, 0)).toBe(90);
  });

  it("inclinado (não reto), com um eixo claramente dominante, já decide", () => {
    expect(giroPelaGravidade(7, 4, false, 0)).toBe(270);
    expect(giroPelaGravidade(-3, 8, false, 90)).toBe(0);
  });

  it("histerese: perto de 45° (um eixo não passa o outro por 1,5) fica o anterior; passou, muda", () => {
    expect(giroPelaGravidade(6.5, 6.9, false, 270)).toBe(270);
    expect(giroPelaGravidade(6.5, 6.9, false, 0)).toBe(0);
    expect(giroPelaGravidade(6.9, 5.4, false, 0)).toBe(270); // 1,5 de folga: muda
    expect(giroPelaGravidade(6.9, 5.5, false, 0)).toBe(0); // 1,4: não muda
  });

  it("deitado na mesa / apontando para baixo (fotografar a condensadora de cima): gravidade toda no z, fica o último", () => {
    for (const anterior of [0, 90, 180, 270] as Giro[]) {
      expect(giroPelaGravidade(0.3, -0.2, false, anterior)).toBe(anterior);
      expect(giroPelaGravidade(2.9, 0, true, anterior)).toBe(anterior); // abaixo de 3 nos dois eixos
    }
  });

  it("leitura vazia (aparelho sem o sensor manda null): fica o anterior", () => {
    expect(giroPelaGravidade(null, null, false, 90)).toBe(90);
    expect(giroPelaGravidade(undefined, 5, false, 0)).toBe(0);
    expect(giroPelaGravidade(Number.NaN, 9, false, 180)).toBe(180);
  });
});

describe("giroEfetivo", () => {
  it("tela travada em retrato (ângulo 0): o giro físico vale como está", () => {
    for (const g of [0, 90, 180, 270] as Giro[]) expect(giroEfetivo(g, 0)).toBe(g);
  });

  it("tela que girou junto: o quadro já vem em pé, sobra 0 (os quatro casos)", () => {
    expect(giroEfetivo(270, 90)).toBe(0); // landscape-primary (aparelho no anti-horário)
    expect(giroEfetivo(90, 270)).toBe(0); // landscape-secondary
    expect(giroEfetivo(180, 180)).toBe(0); // ponta-cabeça com a tela girada
    expect(giroEfetivo(0, 0)).toBe(0);
  });

  it("window.orientation antigo (-90) vale como 270", () => {
    expect(giroEfetivo(90, -90)).toBe(0);
    expect(giroEfetivo(0, -90)).toBe(270);
  });

  it("ângulo inválido conta como 0", () => {
    expect(giroEfetivo(90, Number.NaN)).toBe(90);
  });
});

describe("anguloDaTela", () => {
  afterEach(() => { delete (window.screen as any).orientation; delete (window as any).orientation; });
  it("lê screen.orientation.angle; sem ele, window.orientation; sem nada, 0", () => {
    Object.defineProperty(window.screen, "orientation", { configurable: true, value: { angle: 90 } });
    expect(anguloDaTela()).toBe(90);
    Object.defineProperty(window.screen, "orientation", { configurable: true, value: undefined });
    (window as any).orientation = -90;
    expect(anguloDaTela()).toBe(-90);
    delete (window as any).orientation;
    expect(anguloDaTela()).toBe(0);
  });
});

describe("quadroEmPe", () => {
  let chamadas: unknown[][];
  beforeEach(() => {
    chamadas = [];
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({
        translate: (...a: unknown[]) => chamadas.push(["translate", ...a]),
        rotate: (...a: unknown[]) => chamadas.push(["rotate", ...a]),
        drawImage: (_f: unknown, ...a: unknown[]) => chamadas.push(["drawImage", ...a]),
      }),
    });
  });
  const fonte = {} as CanvasImageSource;

  it("em pé (0): mesmas dimensões e o desenho de sempre, sem girar", () => {
    const c = quadroEmPe(fonte, 900, 1600, 0);
    expect([c.width, c.height]).toEqual([900, 1600]);
    expect(chamadas).toEqual([["drawImage", 0, 0, 900, 1600]]);
  });

  it("90 e 270: largura e altura trocam; translate para o centro, rotate, drawImage centrado", () => {
    for (const giro of [90, 270] as const) {
      chamadas = [];
      const c = quadroEmPe(fonte, 900, 1600, giro);
      expect([c.width, c.height]).toEqual([1600, 900]);
      expect(chamadas).toEqual([["translate", 800, 450], ["rotate", (giro * Math.PI) / 180], ["drawImage", -450, -800, 900, 1600]]);
    }
  });

  it("180: mesmas dimensões, girado meia volta", () => {
    const c = quadroEmPe(fonte, 900, 1600, 180);
    expect([c.width, c.height]).toEqual([900, 1600]);
    expect(chamadas).toEqual([["translate", 450, 800], ["rotate", Math.PI], ["drawImage", -450, -800, 900, 1600]]);
  });
});

describe("pedirMovimento (licença do sensor)", () => {
  const original = (window as any).DeviceMotionEvent;
  beforeEach(() => esquecerPedidoMovimento());
  afterEach(() => { (window as any).DeviceMotionEvent = original; esquecerPedidoMovimento(); });
  const ios = (resposta: () => Promise<string>) => {
    const requestPermission = vi.fn(resposta);
    (window as any).DeviceMotionEvent = { requestPermission };
    return requestPermission;
  };

  it("iOS concedido: pergunta na hora (dentro do toque) e não pergunta de novo nesta abertura do app", async () => {
    const pedir = ios(async () => "granted");
    expect(ehIos()).toBe(true);
    const p = pedirMovimento();
    expect(pedir).toHaveBeenCalledTimes(1); // chamado já, sem espera antes (o gesto ainda vale)
    expect(await p).toBe(true);
    expect(await pedirMovimento()).toBe(true);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("iOS negado: false, e também não pergunta de novo", async () => {
    const pedir = ios(async () => "denied");
    expect(await pedirMovimento()).toBe(false);
    expect(await pedirMovimento()).toBe(false);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("dois toques seguidos antes da resposta: um pedido só", async () => {
    const pedir = ios(async () => "granted");
    const [a, b] = [pedirMovimento(), pedirMovimento()];
    expect(await a).toBe(true); expect(await b).toBe(true);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("iOS recusou por falta de gesto (erro): não conta como resposta, o próximo toque pergunta de novo", async () => {
    let n = 0;
    const pedir = ios(async () => { if (n++ === 0) throw Object.assign(new Error("gesto"), { name: "NotAllowedError" }); return "granted"; });
    expect(await pedirMovimento()).toBe(false);
    expect(await pedirMovimento()).toBe(true);
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it("sem a função (Android, Chrome): não pergunta nada, o sensor já vale", async () => {
    (window as any).DeviceMotionEvent = function DeviceMotionEvent() {};
    expect(ehIos()).toBe(false);
    expect(await pedirMovimento()).toBe(true);
  });

  it("sem sensor nenhum: false, sem erro", async () => {
    delete (window as any).DeviceMotionEvent;
    expect(ehIos()).toBe(false);
    expect(await pedirMovimento()).toBe(false);
  });
});
