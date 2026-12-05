/**
 * O botão flutuante "Anotar" pode ser ARRASTADO (mouse ou dedo) para não cobrir o que se quer ver. A posição
 * fica neste navegador, por usuário (localStorage), e nunca sai da área visível. Regras puras; a tela é
 * components/anotacoes/ferramenta.
 */

export interface Ponto { x: number; y: number }
export interface Tamanho { w: number; h: number }

/** Distância mínima (px) para um toque/clique virar arraste — abaixo disso é clique (liga o modo) */
export const LIMIAR_ARRASTE = 5;
/** Folga mínima até a borda da janela */
export const MARGEM_BORDA = 8;

export const chavePosicaoBotao = (usuarioId: string) => `frivo:anotacoes-botao:${usuarioId}`;

/** A posição gravada (JSON {x,y}), ou null se não houver ou estiver estragada. */
export function lerPosicao(texto: string | null | undefined): Ponto | null {
  if (!texto) return null;
  try {
    const v = JSON.parse(texto) as unknown;
    if (!v || typeof v !== "object") return null;
    const { x, y } = v as Record<string, unknown>;
    return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  } catch {
    return null;
  }
}

/** Prende o canto de cima/esquerda do botão dentro da janela (com a folga), mesmo se a janela encolher. */
export function limitarPosicao(p: Ponto, botao: Tamanho, janela: Tamanho, margem = MARGEM_BORDA): Ponto {
  const maxX = Math.max(margem, janela.w - botao.w - margem);
  const maxY = Math.max(margem, janela.h - botao.h - margem);
  return { x: Math.round(Math.min(Math.max(p.x, margem), maxX)), y: Math.round(Math.min(Math.max(p.y, margem), maxY)) };
}

/** O ponteiro andou o bastante para ser arraste (e não um clique)? */
export const ehArraste = (inicio: Ponto, agora: Ponto, limiar = LIMIAR_ARRASTE) => Math.hypot(agora.x - inicio.x, agora.y - inicio.y) >= limiar;

/** Onde o botão vai: a posição de quando o arraste começou + o quanto o ponteiro andou, presa na janela. */
export function posicaoArrastada(origemBotao: Ponto, inicioPonteiro: Ponto, ponteiro: Ponto, botao: Tamanho, janela: Tamanho): Ponto {
  return limitarPosicao({ x: origemBotao.x + ponteiro.x - inicioPonteiro.x, y: origemBotao.y + ponteiro.y - inicioPonteiro.y }, botao, janela);
}

/* ───────── a posição PADRÃO desvia das barras de ações (Teste de campo 05/12) ───────── */

/** Distância padrão do botão até o pé da janela (o `bottom-[5rem]` de sempre) */
export const BASE_BOTAO = 80;
/** Distância da borda direita (o `right-4`) */
export const DIREITA_BOTAO = 16;
/** Folga entre o botão e a barra que ele deixa livre */
export const FOLGA_BARRA = 8;
/**
 * Onde as telas marcam a barra de ações fixa (rodapé da gaveta, barra presa do formulário): o botão sobe e não cobre
 * "Salvar"/"Inativar". Uma marca só, posta pelo Drawer e pelas barras presas dos formulários.
 */
export const SELETOR_BARRA_ACOES = "[data-rodape-acoes], [data-barra-acoes]";

export interface Retangulo { top: number; bottom: number; left: number; right: number }

/**
 * A distância (px) do pé da janela ao botão na posição padrão: 80 px, ou logo acima da barra de ações que estiver
 * embaixo dele (no canto de baixo, à direita). Barras empilhadas: sobe acima de todas. Barra invisível (tamanho 0 ou
 * fora da janela) não conta.
 */
export function alturaPadraoBotao(barras: readonly Retangulo[], botao: Tamanho, janela: Tamanho): number {
  const direita = janela.w - DIREITA_BOTAO;
  const esquerda = direita - botao.w;
  const visiveis = barras.filter((b) => b.bottom > b.top && b.right > b.left && b.bottom > 0 && b.top < janela.h
    && b.right > esquerda && b.left < direita);
  let bottom = BASE_BOTAO;
  // Repete até assentar: subir acima de uma barra pode encostar em outra mais alta
  for (let i = 0; i <= visiveis.length; i++) {
    const baixo = janela.h - bottom, alto = baixo - botao.h;
    const cobre = visiveis.filter((b) => b.top < baixo + FOLGA_BARRA && b.bottom > alto);
    if (!cobre.length) break;
    bottom = Math.max(bottom, Math.round(janela.h - Math.min(...cobre.map((b) => b.top)) + FOLGA_BARRA));
  }
  return bottom;
}

/**
 * O espaço que o fim da página e da gaveta reservam (a variável CSS VAR_RESERVA) para a última linha (o rodapé
 * "Cancelar / Salvar" que não é preso, o "Inativar" da última linha) rolar até acima do botão: a altura do botão
 * na posição padrão + folga.
 */
export const reservaNoFim = (bottom: number, alturaBotao: number) => Math.round(bottom + alturaBotao + FOLGA_BARRA);
export const VAR_RESERVA = "--folga-anotacoes";

/**
 * Onde fica o botão "voltar à posição padrão": à esquerda do botão de anotações (40 px antes); encostado na borda
 * esquerda (não cabe), à direita dele — nunca por cima.
 */
export function posicaoDoVoltar(botao: Ponto, larguraBotao: number): { left: number; top: number } {
  const esquerda = botao.x - 40;
  return { left: esquerda >= 8 ? esquerda : botao.x + larguraBotao + 8, top: botao.y + 2 };
}
