"use client";

/**
 * FOTO EM PÉ (câmera do app): o app fica em retrato (manifest "orientation": "portrait", e muitos iPhones com a rotação
 * travada), então com o celular deitado o quadro do vídeo continua em pé e o conteúdo da foto sai de lado. A foto da
 * câmera do app não tem marca de orientação no arquivo: o giro é decidido aqui, pela gravidade (sensor de movimento),
 * na hora do disparo, e o quadro já sai girado para a foto ficar como foi tirada.
 * Sem sensor ou com o sensor negado (iOS), tudo continua como antes: giro 0, sem aviso na tela.
 * (A foto que vem de arquivo, da galeria ou da câmera do sistema, já é endireitada pelo EXIF em lib/imagem-cliente.ts.)
 */
import { useEffect, useRef } from "react";

/** Graus no sentido horário a aplicar ao quadro para a foto ficar em pé */
export type Giro = 0 | 90 | 180 | 270;

/** Abaixo disso (m/s²) nos dois eixos o celular está deitado na mesa / apontando para baixo: fica o giro anterior */
export const GRAVIDADE_MINIMA = 3;
/** O eixo dominante precisa passar o outro por isto (m/s²) para o giro mudar (histerese: perto de 45°, não pisca) */
export const FOLGA_EIXO = 1.5;

/**
 * O giro pela gravidade (`accelerationIncludingGravity` do `devicemotion`, eixos do APARELHO). Convenção do W3C: em pé
 * (retrato) y ≈ +9,8; o iOS inverte os sinais (lá, em pé, y ≈ -9,8).
 *  - em pé (y dominante, positivo) → 0; de ponta-cabeça (y dominante, negativo) → 180;
 *  - deitado com o lado direito para cima (x dominante, positivo: o topo do celular aponta para a esquerda) → 270;
 *  - deitado com o lado esquerdo para cima (x dominante, negativo) → 90;
 *  - fraco nos dois eixos (deitado na mesa, fotografando a condensadora de cima) ou perto de 45° → o `anterior`.
 */
export function giroPelaGravidade(x: number | null | undefined, y: number | null | undefined, ios: boolean, anterior: Giro): Giro {
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return anterior;
  const s = ios ? -1 : 1;
  const gx = s * x, gy = s * y;
  const ax = Math.abs(gx), ay = Math.abs(gy);
  if (Math.max(ax, ay) < GRAVIDADE_MINIMA) return anterior;
  if (ay - ax >= FOLGA_EIXO) return gy > 0 ? 0 : 180;
  if (ax - ay >= FOLGA_EIXO) return gx > 0 ? 270 : 90;
  return anterior;
}

const normalizar = (graus: number): Giro => ((((Math.round(graus / 90) * 90) % 360) + 360) % 360) as Giro;

/**
 * O giro que falta no quadro. Se a TELA girou junto (Safari/Chrome sem trava de rotação), o quadro do vídeo já vem em
 * pé: desconta o ângulo da tela. `anguloDaTela` como `screen.orientation.angle` (0/90/180/270; 90 = landscape-primary,
 * aparelho girado no anti-horário) ou `window.orientation` (0/90/-90/180). Ex.: giro físico 270 com a tela a 90 → 0.
 */
export function giroEfetivo(giroFisico: Giro, anguloDaTela: number): Giro {
  return normalizar(giroFisico + (Number.isFinite(anguloDaTela) ? anguloDaTela : 0));
}

/** O ângulo atual da tela (0 com a tela travada em retrato ou sem a informação) */
export function anguloDaTela(): number {
  if (typeof window === "undefined") return 0;
  const a = window.screen?.orientation?.angle;
  if (typeof a === "number") return a;
  const antigo = (window as unknown as { orientation?: number }).orientation;
  return typeof antigo === "number" ? antigo : 0;
}

/** O quadro (vídeo ou canvas) desenhado num canvas novo, já girado: em 90/270 a largura e a altura trocam. */
export function quadroEmPe(fonte: CanvasImageSource, largura: number, altura: number, giro: Giro): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const deitado = giro === 90 || giro === 270;
  canvas.width = deitado ? altura : largura;
  canvas.height = deitado ? largura : altura;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  if (giro === 0) { ctx.drawImage(fonte, 0, 0, largura, altura); return canvas; } // em pé: exatamente como sempre
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((giro * Math.PI) / 180);
  ctx.drawImage(fonte, -largura / 2, -altura / 2, largura, altura);
  return canvas;
}

type MovimentoIos = { requestPermission?: () => Promise<"granted" | "denied" | "default"> };
const movimento = (): MovimentoIos | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { DeviceMotionEvent?: MovimentoIos }).DeviceMotionEvent;

/**
 * iPhone/iPad (o WebKit do iOS, também no Chrome do iPhone): lá os sinais da gravidade vêm invertidos. NÃO dá para
 * saber pela existência de `DeviceMotionEvent.requestPermission`: o Chromium novo também tem a função (resolve
 * "granted"), e um Android tratado como iOS giraria a foto de ponta-cabeça. Vale o aparelho: iPhone/iPod/iPad no
 * userAgent, ou o iPad no modo "site para computador" (Macintosh com tela de toque).
 */
export function ehIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

// A resposta desta abertura do app (concedido ou negado: não pergunta de novo até recarregar)
let pedido: Promise<boolean> | null = null;

/**
 * Pede o sensor de movimento onde o navegador tem o pedido (`DeviceMotionEvent.requestPermission`: o iOS 13+ pergunta
 * ao usuário; o Chromium novo também tem a função e responde sozinho). TEM de ser chamado DENTRO do toque que abre a
 * câmera (o iOS só aceita o pedido num gesto do usuário): `requestPermission` é chamado na hora, sem espera antes.
 * Concedido ou negado, a resposta vale para esta abertura do app. Um pedido recusado por falta de gesto (erro) não conta
 * como resposta: o próximo toque pede de novo. Sem sensor ou negado: a câmera segue como sempre (giro 0), sem aviso.
 */
export function pedirMovimento(): Promise<boolean> {
  if (pedido) return pedido;
  const DM = movimento();
  if (!DM) return (pedido = Promise.resolve(false));
  if (typeof DM.requestPermission !== "function") return (pedido = Promise.resolve(true)); // Android antigo e outros: sem licença
  let resposta: Promise<string>;
  try { resposta = Promise.resolve(DM.requestPermission.call(DM)); } catch { return Promise.resolve(false); }
  const este: Promise<boolean> = resposta.then((r) => r === "granted", () => {
    if (pedido === este) pedido = null;
    return false;
  });
  pedido = este;
  return este;
}

/** Só para os testes: esquece a resposta desta abertura do app */
export function esquecerPedidoMovimento() { pedido = null; }

/**
 * Enquanto a câmera está aberta, o giro físico atual do aparelho (escuta o `devicemotion`). Sem sensor, fica 0.
 * Na hora do disparo: `giroEfetivo(ref.current, anguloDaTela())`.
 */
export function useGiroDoAparelho() {
  const giro = useRef<Giro>(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ios = ehIos();
    const aoMover = (e: Event) => {
      const g = (e as DeviceMotionEvent).accelerationIncludingGravity;
      if (g) giro.current = giroPelaGravidade(g.x, g.y, ios, giro.current);
    };
    window.addEventListener("devicemotion", aoMover);
    return () => window.removeEventListener("devicemotion", aoMover);
  }, []);
  return giro;
}
