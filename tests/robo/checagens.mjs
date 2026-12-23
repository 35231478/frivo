// ROBÔ DE VARREDURA — as checagens de cada tela (tests/robo/README.md).
// Tudo o que roda DENTRO da página fica em funções puras de navegador (passadas ao page.evaluate); o que observa a rede
// e o console fica no "monitor" da aba. Cada achado é { tipo, detalhe, alvo? }; quem chama junta perfil, rota e tela.

/** Os tipos de achado, do mais grave ao mais leve (a ordem do relatório). */
export const TIPOS = {
  "erro-servidor": { titulo: "Erro de servidor", gravidade: "grave" },
  "erro-nao-tratado": { titulo: "Erro não tratado (exceção na página)", gravidade: "grave" },
  "tela-em-branco": { titulo: "Tela em branco", gravidade: "grave" },
  "nao-encontrada": { titulo: "404 (rota do menu ou registro do seed)", gravidade: "grave" },
  "erro-hidratacao": { titulo: "Diferença entre servidor e navegador (hidratação do React)", gravidade: "media" },
  "requisicao-com-erro": { titulo: "Requisição com 4xx/5xx inesperado", gravidade: "media" },
  "erro-console": { titulo: "Erro no console", gravidade: "media" },
  "link-quebrado": { titulo: "Link interno quebrado", gravidade: "media" },
  "salvou-vazio": { titulo: "Formulário salvou vazio (sem validação)", gravidade: "media" },
  "janela-nao-fecha": { titulo: "Janela que não fecha", gravidade: "media" },
  "botao-girando": { titulo: "Botão que fica girando", gravidade: "media" },
  "tela-girando": { titulo: "Tela que fica carregando", gravidade: "media" },
  "botao-sem-acao": { titulo: "Botão que não faz nada", gravidade: "leve" },
  "rolagem-horizontal": { titulo: "Rolagem para o lado", gravidade: "leve" },
  "texto-cortado-topo": { titulo: "Texto cortado no topo", gravidade: "leve" },
  "texto-cortado": { titulo: "Texto cortado (sem como ler o resto)", gravidade: "leve" },
  "imagem-quebrada": { titulo: "Imagem quebrada", gravidade: "leve" },
};

/** Script de início de toda aba: conta as mudanças do DOM (o "mudou alguma coisa?" dos cliques). */
export const SCRIPT_INICIO = `(() => {
  window.__robo = { mut: 0 };
  const ATRIBUTOS = ["class", "aria-expanded", "aria-selected", "aria-checked", "aria-pressed", "data-state", "open", "hidden", "value", "disabled"];
  const ligar = () => {
    new MutationObserver((lista) => {
      for (const m of lista) {
        if (m.type === "attributes" && !ATRIBUTOS.includes(m.attributeName)) continue;
        window.__robo.mut++;
      }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  };
  if (document.documentElement) ligar(); else document.addEventListener("DOMContentLoaded", ligar);
})();`;

/** Ruído que não é do sistema: avisos de desenvolvimento, extensões, recursos de fora que o próprio robô bloqueou. */
const RUIDO_CONSOLE = [
  /Download the React DevTools/i,
  /\[Fast Refresh\]/i,
  /\[HMR\]/i,
  /ROBÔ: rede externa bloqueada/i,
  /net::ERR_BLOCKED_BY_CLIENT/i,
  /net::ERR_FAILED/i, // o robô abortou (rede de fora ou escrita bloqueada na exploração)
  /Failed to load resource: net::ERR_/i,
  /service ?worker/i,
];

export const ehRuidoConsole = (texto) => RUIDO_CONSOLE.some((r) => r.test(texto));

/**
 * Exceções que o PRÓPRIO robô causa: ele bloqueia o service worker (serviceWorkers: "block", senão as requisições que o
 * worker faz escapam do bloqueio de escrita e de rede), e o registro do PWA (workbox-window, do next-pwa) lê
 * `.waiting` do registro que não veio. Num navegador de verdade o registro existe. O Chromium e o WebKit (Safari) dizem
 * isso com palavras diferentes; as duas formas são o mesmo ruído.
 */
const RUIDO_EXCECAO = [
  /Cannot read properties of undefined \(reading 'waiting'\)/, // Chromium
  /undefined is not an object \(evaluating '[\w$.]*\.waiting'\)/, // WebKit
];

export const ehRuidoExcecao = (texto) => RUIDO_EXCECAO.some((r) => r.test(texto));

/**
 * Lê a tela já carregada (roda no navegador). Devolve { textoLen, branca, erroNaTela, naoEncontrada, rolagem, cortado,
 * imagens, links, titulo }.
 */
export function lerTela() {
  const visivel = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
  };
  const seletor = (el) => {
    if (!el || el === document.body) return "body";
    const id = el.id ? `#${el.id}` : "";
    const testid = el.getAttribute("data-testid") ? `[data-testid="${el.getAttribute("data-testid")}"]` : "";
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).map((c) => "." + c.replace(/[^\w-]/g, "\\$&")).join("") : "";
    const texto = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${id}${testid}${cls}${texto ? ` "${texto}"` : ""}`;
  };
  window.scrollTo(0, 0);
  const corpo = document.body;
  const texto = (corpo?.innerText ?? "").trim();
  const temMidia = !!corpo?.querySelector("img, svg, canvas, video, iframe");
  const cabecalhos = [...document.querySelectorAll("h1, h2")].filter(visivel);
  const textoCab = cabecalhos.map((h) => h.innerText.trim()).join(" | ");
  const erroNaTela = /Algo deu errado|Página indisponível|Frivo indisponível/.test(textoCab) && /Não foi possível (abrir|carregar)/.test(texto)
    ? "tela de erro do sistema (error.tsx)"
    : /Application error: a (client|server)-side exception has occurred/i.test(texto)
      ? "exceção sem tratamento (Application error)"
      : /Internal Server Error/i.test(texto) && texto.length < 200 ? "Internal Server Error" : null;
  const naoEncontrada = /Página não encontrada|This page could not be found|Registro não encontrado/i.test(textoCab);

  // Rolagem horizontal: a página é mais larga que a janela; aponta os elementos que passam da borda (os mais internos)
  const largura = window.innerWidth;
  const rolagem = document.documentElement.scrollWidth - largura > 1;
  const culpados = [];
  if (rolagem) {
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.right > largura + 1 && r.width > 0 && visivel(el) && ![...el.children].some((c) => c.getBoundingClientRect().right > largura + 1)) {
        let pai = el.parentElement, rolavel = false; // dentro de uma caixa com rolagem própria não conta
        while (pai && pai !== document.body) { const o = getComputedStyle(pai).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") { rolavel = true; break; } pai = pai.parentElement; }
        if (!rolavel) culpados.push(`${seletor(el)} (até ${Math.round(r.right)}px)`);
        if (culpados.length >= 3) break;
      }
    }
  }

  // Texto cortado no topo: o título da tela começa acima da janela ou fica embaixo de outra coisa (o cabeçalho fixo)
  let cortado = null;
  // Com um painel ou modal aberto por cima (as subtelas de Configurações e Equipes abrem assim), o título que
  // vale é o do painel: o da tela de baixo fica coberto pelo fundo escuro de propósito
  // (a gaveta com o título em outro elemento também é camada: a tela de baixo fica coberta de propósito)
  const camadas = [...document.querySelectorAll("[role=dialog], [aria-modal=true], div.fixed.inset-0")].filter((c) => visivel(c) && (c.querySelector("h1, h2") || c.matches("[role=dialog], [aria-modal=true]") || c.querySelector("[role=dialog], [aria-modal=true]")));
  const raiz = camadas.at(-1) ?? document;
  const titulo = [...raiz.querySelectorAll(raiz === document ? "main h1, h1, main h2" : "h1, h2")].find(visivel);
  if (titulo) {
    const r = titulo.getBoundingClientRect();
    if (r.top < -1) cortado = `${seletor(titulo)} começa ${Math.round(-r.top)}px acima da tela`;
    else if (r.top < window.innerHeight) {
      const x = Math.min(Math.max(r.left + Math.min(r.width, 40) / 2, 1), largura - 1);
      const y = r.top + Math.min(r.height, 20) / 2;
      const em = document.elementFromPoint(x, y);
      if (em && !titulo.contains(em) && !em.contains(titulo)) cortado = `${seletor(titulo)} coberto por ${seletor(em)}`;
    }
  }

  // Texto cortado: rótulo de botão, aba, item de menu, cabeçalho de coluna, título ou rótulo de campo que não cabe
  // (reticências ou corte) e que não diz o resto em lugar nenhum (title, aria-label ou dica). Célula de tabela com
  // reticências e o texto inteiro no title é o padrão das listas e não conta.
  const cortes = [];
  const ROTULOS = "button, a, label, th, dt, h1, h2, h3, [role=tab], [role=menuitem], [role=option], [role=columnheader], legend, summary";
  const temOResto = (el) => {
    for (let e = el, i = 0; e && i < 4; e = e.parentElement, i++) {
      if (e.getAttribute("title") || e.getAttribute("aria-label") || e.getAttribute("aria-describedby") || e.hasAttribute("data-dica")) return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll(ROTULOS)) {
    if (cortes.length >= 5) break;
    if (!visivel(el) || el.closest("[aria-hidden=true], [data-robo-ignorar]")) continue;
    // o elemento que corta: ele mesmo ou um filho direto com overflow escondido
    const candidatos = [el, ...el.querySelectorAll(":scope > span, :scope > div, :scope > p")];
    for (const c of candidatos) {
      const txt = (c.innerText || "").trim();
      if (txt.length < 4) continue;
      // texto só para leitor de tela (sr-only: 1 px de largura, recortado de propósito) não é corte
      if (c.clientWidth <= 2 || c.closest(".sr-only, [class*=sr-only]")) continue;
      const st = getComputedStyle(c);
      const escondeX = st.overflowX === "hidden" || st.overflowX === "clip" || st.textOverflow === "ellipsis";
      const escondeY = (st.overflowY === "hidden" || st.overflowY === "clip") && (st.webkitLineClamp && st.webkitLineClamp !== "none");
      const cortaX = escondeX && c.scrollWidth - c.clientWidth > 2 && c.clientWidth > 0;
      const cortaY = escondeY && c.scrollHeight - c.clientHeight > 2;
      if (!(cortaX || cortaY) || temOResto(c)) continue;
      cortes.push(`${seletor(el)} (cabe ${c.clientWidth}px de ${c.scrollWidth}px)`);
      break;
    }
  }

  const imagens = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src") && !i.getAttribute("src").startsWith("data:") && visivel(i))
    .map((i) => i.currentSrc || i.src)
    .slice(0, 10);

  const links = [...new Set([...document.querySelectorAll("a[href]")]
    .map((a) => a.getAttribute("href"))
    .filter((h) => h && h.startsWith("/") && !h.startsWith("//")))];

  return {
    textoLen: texto.length,
    cortes,
    branca: texto.length < 15 && !temMidia,
    erroNaTela,
    naoEncontrada,
    rolagem: rolagem ? `largura ${document.documentElement.scrollWidth}px em ${largura}px${culpados.length ? `: ${culpados.join("; ")}` : ""}` : null,
    cortado,
    imagens,
    links,
    titulo: (titulo?.innerText ?? document.title ?? "").trim().slice(0, 80),
  };
}

/** Links que o robô NÃO pede (sair, ou ações que mudam dados mesmo por GET). */
export const LINK_PROIBIDO = /signout|logout|\/sair\b|enviar|emitir|cancelar|pagar|excluir|apagar|remover|baixar-boleto|\/boleto/i;

/**
 * O monitor de uma aba: junta console, exceções e respostas com erro numa "janela" (a tela da vez). As requisições que
 * o próprio robô abortou (escrita bloqueada na exploração) e o ruído conhecido não entram.
 */
export function monitorar(page, base) {
  const estado = { achados: [], abortadas: 0, ultimoAborto: 0, requisicoes: 0, escritas: [], documentos: new Set() };
  const recente = () => Date.now() - estado.ultimoAborto < 3000;
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    const daRede = /^Failed to load resource/.test(t) ? m.location?.()?.url ?? "" : "";
    // a própria tela que não existe: a varredura já a trata pela resposta (404 da rota), com a lista de exceções
    if (daRede && estado.documentos.has(daRede)) return;
    if (ehRuidoConsole(t) || (recente() && /fetch|network|abort|Failed|carregar|salvar/i.test(t))) return;
    // o navegador não diz qual pedido falhou: sem o endereço, o achado não leva a lugar nenhum
    const caminho = daRede.startsWith(base) ? ` [${daRede.slice(base.length).split("?")[0]}]` : "";
    estado.achados.push({ tipo: "erro-console", detalhe: t.slice(0, 400) + caminho });
  });
  page.on("pageerror", (e) => {
    const t = `${e.name}: ${e.message}`;
    if (ehRuidoExcecao(t)) return;
    // #418/#423/#425: o HTML do servidor não bateu com o do navegador (data, hora, aleatório); o React refaz a tela
    if (/Minified React error #(418|423|425)\b|Hydration failed|did not match/i.test(t)) {
      const arg = /args\[\]=([^&\s]*)/.exec(t)?.[1];
      estado.achados.push({ tipo: "erro-hidratacao", detalhe: `React #${/#(\d+)/.exec(t)?.[1] ?? "?"}${arg ? ` (${decodeURIComponent(arg)})` : ""}` });
      return;
    }
    if (recente() && /fetch|network|abort|Failed/i.test(t)) return;
    estado.achados.push({ tipo: "erro-nao-tratado", detalhe: t.slice(0, 400) });
  });
  page.on("request", (r) => { estado.requisicoes++; if (r.resourceType() === "document") estado.documentos.add(r.url()); });
  page.on("response", (r) => {
    const url = r.url();
    if (!url.startsWith(base)) return;
    const s = r.status();
    if (s < 400) return;
    const req = r.request();
    if (req.resourceType() === "document") return; // a própria tela: tratada como erro de servidor / 404 da rota
    if (s === 401 || s === 403) return; // sem permissão é resposta prevista para um perfil
    const caminho = url.slice(base.length);
    if (/\/_next\/static\/.*\.map$/.test(caminho)) return;
    estado.achados.push({ tipo: "requisicao-com-erro", detalhe: `${req.method()} ${caminho.slice(0, 200)} → ${s}` });
  });
  return {
    estado,
    marcarAborto(descricao) {
      estado.abortadas++;
      estado.ultimoAborto = Date.now();
      if (descricao) estado.escritas.push(descricao);
    },
    /** Tira os achados acumulados (começa uma janela nova). */
    colher() {
      const a = estado.achados;
      estado.achados = [];
      const vistos = new Set();
      return a.filter((x) => { const k = x.tipo + x.detalhe; if (vistos.has(k)) return false; vistos.add(k); return true; });
    },
  };
}

/**
 * Roda no navegador: quantos indicadores de "carregando" estão à vista (o ícone girando, a região ocupada). O esqueleto
 * (animate-pulse) não conta: ele é a tela vazia esperando os dados, e some sozinho.
 */
export function contarGiros() {
  // com uma janela aberta, só vale o que gira dentro dela: o botão que a abriu espera a resposta da pessoa
  const janelas = [...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].filter((d) => d.getBoundingClientRect().width > 2);
  // a da frente é a que recebe o clique no próprio meio (a confirmação cobre a gaveta, mesmo vindo antes dela na página)
  const naFrente = janelas.filter((d) => {
    const r = d.getBoundingClientRect();
    const em = document.elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2);
    return !!em && d.contains(em);
  });
  const lugar = naFrente.at(-1) ?? janelas.at(-1) ?? document;
  return [...lugar.querySelectorAll(".animate-spin, [aria-busy=true]")].filter((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0";
  }).length;
}
