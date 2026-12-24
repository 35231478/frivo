// ROBÔ DO APP DO GESTOR — as checagens de celular que rodam dentro da página (docs/varredura/app-gestor-mapa.md).
// Cada função é passada ao page.evaluate: não pode usar nada de fora dela.

/** Área segura simulada do iPhone (47 em cima, 34 embaixo): as variáveis do tema e o env() das folhas de estilo. */
export function simularAreaSegura({ topo, baixo }) {
  const css = `:root{--area-segura-topo:${topo}px !important;--area-segura-baixo:${baixo}px !important}`;
  let st = document.getElementById("robo-area-segura");
  if (!st) { st = document.createElement("style"); st.id = "robo-area-segura"; document.head.appendChild(st); }
  st.textContent = css;
  const trocar = (t) => t.replace(/env\(safe-area-inset-top(,[^)]*)?\)/g, `${topo}px`).replace(/env\(safe-area-inset-bottom(,[^)]*)?\)/g, `${baixo}px`);
  for (const folha of [...document.styleSheets]) {
    let regras;
    try { regras = folha.cssRules; } catch { continue; }
    const percorrer = (lista, dono) => {
      for (let i = 0; i < lista.length; i++) {
        const r = lista[i];
        if (r.cssRules && !r.style) { percorrer(r.cssRules, r); continue; }
        if (!r.cssText || !r.cssText.includes("safe-area-inset")) continue;
        const novo = trocar(r.cssText);
        try { dono.deleteRule(i); dono.insertRule(novo, i); } catch { /* regra que o navegador não reescreve */ }
      }
    };
    percorrer(regras, folha);
  }
}

/** Lê a tela inteira e devolve os achados de layout de celular. `fase`: "topo" ou "fim" (depois de rolar até o fim). */
export function lerLayoutCelular({ topo, baixo, fase }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const achados = [];
  const visivel = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    if (el.closest("[aria-hidden=true], [inert], .sr-only")) return false;
    // recortado por inteiro por um pai com overflow hidden/clip (a seção recolhida "Instalação, garantia e
    // observações" guarda os campos com altura, mas fora do recorte): não está na tela
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (!/hidden|clip/.test(o.overflowX + o.overflowY)) continue;
      const q = p.getBoundingClientRect();
      if (r.bottom <= q.top + 1 || r.top >= q.bottom - 1 || r.right <= q.left + 1 || r.left >= q.right - 1) return false;
    }
    return true;
  };
  // o retângulo do elemento recortado pelos pais que rolam ou escondem o que passa (null: nada aparece)
  const parteVisivel = (el, r) => {
    let { top, bottom, left, right } = r;
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (o.overflowX === "visible" && o.overflowY === "visible") continue;
      const q = p.getBoundingClientRect();
      top = Math.max(top, q.top); bottom = Math.min(bottom, q.bottom); left = Math.max(left, q.left); right = Math.min(right, q.right);
      if (bottom - top < 1 || right - left < 1) return null;
    }
    return { top, bottom, left, right };
  };
  const nome = (el) => (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("placeholder") || el.value || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const assinatura = (el) => {
    const partes = [];
    let e = el;
    for (let i = 0; i < 3 && e && e !== document.body; i++) {
      const slot = e.getAttribute("data-slot") || e.getAttribute("role") || "";
      partes.unshift(e.tagName.toLowerCase() + (slot ? `[${slot}]` : ""));
      e = e.parentElement;
    }
    return partes.join(">");
  };
  const rolagemLateral = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return p;
    }
    return null;
  };
  const fixo = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") return p;
    }
    return null;
  };
  const doc = document.scrollingElement;
  const main = document.querySelector("main") || document.body;
  const barra = document.querySelector("nav[aria-label='Navegação principal']");
  const rBarra = barra && visivel(barra) ? barra.getBoundingClientRect() : null;
  const dialogo = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].filter(visivel).pop();

  if (fase === "topo" && doc.scrollWidth > vw + 1) {
    // o culpado: o elemento mais largo que passa da borda e não está numa rolagem lateral de propósito
    let culpado = null;
    for (const el of main.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0 && !rolagemLateral(el) && visivel(el)) { if (!culpado || r.width < culpado.r.width) culpado = { el, r }; }
    }
    achados.push({ tipo: "rolagem-lateral", detalhe: `${doc.scrollWidth}px numa tela de ${vw}px`, nome: culpado ? nome(culpado.el) : "", alvo: culpado ? assinatura(culpado.el) : "" });
  }

  const interativos = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=menuitem], [role=combobox], [role=checkbox], [role=switch], summary")]
    .filter((el) => visivel(el) && !el.matches(":disabled"));
  const pequenos = new Map();
  for (const el of interativos) {
    if (dialogo && !dialogo.contains(el)) continue; // com janela aberta, só ela conta
    const r = el.getBoundingClientRect();
    if (r.right <= 0 || r.left >= vw) continue; // fora de propósito: gaveta fechada, carrossel
    const lateral = rolagemLateral(el);
    if ((r.right > vw + 1 || r.left < -1) && !lateral) {
      achados.push({ tipo: "fora-da-tela", nome: nome(el), detalhe: `x ${Math.round(r.left)} a ${Math.round(r.right)} (tela ${vw})`, alvo: assinatura(el) });
    }
    // área de toque: links dentro de texto corrido não contam; checkbox e radio contam pelo rótulo
    const tipo = el.getAttribute("type");
    const emTexto = el.tagName === "A" && el.closest("p") && el.closest("p").innerText.length > el.innerText.length + 20;
    let alvoR = r;
    if ((tipo === "checkbox" || tipo === "radio") && el.closest("label")) alvoR = el.closest("label").getBoundingClientRect();
    // a área invisível em volta do ícone (::before posicionado) também recebe o toque
    const extra = getComputedStyle(el, "::before");
    if (extra.content !== "none" && extra.position === "absolute" && extra.pointerEvents !== "none") {
      const l = parseFloat(extra.width) || 0, a = parseFloat(extra.height) || 0;
      if (l > alvoR.width || a > alvoR.height) alvoR = { width: Math.max(l, alvoR.width), height: Math.max(a, alvoR.height), top: alvoR.top, bottom: alvoR.bottom };
    }
    if (!emTexto && (alvoR.height < 44 || alvoR.width < 44) && alvoR.top < vh && alvoR.bottom > 0) {
      const chave = assinatura(el) + "|" + Math.round(Math.min(alvoR.height, alvoR.width) / 4) * 4;
      const atual = pequenos.get(chave) || { tipo: "toque-pequeno", alvo: assinatura(el), detalhe: `${Math.round(alvoR.width)}x${Math.round(alvoR.height)}`, nomes: [], n: 0 };
      atual.n++;
      if (atual.nomes.length < 4) atual.nomes.push(nome(el));
      pequenos.set(chave, atual);
    }
    // por baixo do relógio e da barra do iPhone: conta só a parte que aparece. Um item de lista interna que a rolagem
    // dela esconde (Filtros, Montar equipes, pódio do Desempenho) não está sob o relógio nem sob a barra
    const v = parteVisivel(el, r);
    if (!v) continue;
    const f = fixo(el);
    if (v.top < topo && v.bottom > 0 && (fase === "topo" || f)) {
      achados.push({ tipo: "sob-relogio", nome: nome(el), detalhe: `topo em ${Math.round(v.top)}px (área segura ${topo}px)`, alvo: assinatura(el) });
    }
    if (v.bottom > vh - baixo && v.bottom <= vh + 2 && v.top < vh - 4 && (f || fase === "fim") && !(barra && barra.contains(el))) {
      achados.push({ tipo: "sob-barra-iphone", nome: nome(el), detalhe: `base em ${Math.round(v.bottom)}px (tela ${vh}, área segura ${baixo}px)`, alvo: assinatura(el) });
    }
    if (rBarra && fase === "fim" && !f && !dialogo && main.contains(el) && v.bottom > rBarra.top + 2 && v.top < rBarra.bottom) {
      achados.push({ tipo: "coberto-pela-barra", nome: nome(el), detalhe: `base em ${Math.round(v.bottom)}px, barra de baixo em ${Math.round(rBarra.top)}px`, alvo: assinatura(el) });
    }
  }
  for (const p of pequenos.values()) achados.push({ ...p, nome: p.nomes.join(" · ") });

  if (fase === "topo" && !dialogo) {
    for (const t of main.querySelectorAll("table")) {
      if (!visivel(t)) continue;
      const r = t.getBoundingClientRect();
      if (r.width > vw + 1 || rolagemLateral(t)) {
        const cab = [...t.querySelectorAll("th")].map((th) => th.innerText.trim()).filter(Boolean).slice(0, 5).join(", ");
        achados.push({ tipo: "tabela-no-celular", nome: cab, detalhe: `${Math.round(r.width)}px de largura`, alvo: assinatura(t) });
      }
    }
    for (const h of main.querySelectorAll("h1, h2")) {
      if (visivel(h) && h.scrollWidth > h.clientWidth + 1 && getComputedStyle(h).overflow !== "visible") achados.push({ tipo: "titulo-cortado", nome: nome(h), alvo: assinatura(h) });
    }
    for (const p of main.querySelectorAll("p")) {
      if (visivel(p) && p.innerText.length > 260) achados.push({ tipo: "texto-longo", nome: p.innerText.slice(0, 60), detalhe: `${p.innerText.length} caracteres`, alvo: assinatura(p) });
    }
  }
  // valor cortado: um "R$ 1.234,56" com reticências ou escondido
  for (const el of (dialogo || main).querySelectorAll("span, td, div, p, strong, dd, b")) {
    if (el.children.length > 2 || !visivel(el)) continue;
    const t = el.innerText || "";
    if (!/R\$\s?-?[\d.]+,\d{2}/.test(t) || t.length > 40) continue;
    const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && (s.overflow === "hidden" || s.overflowX === "hidden" || s.textOverflow === "ellipsis")) {
      achados.push({ tipo: "valor-cortado", nome: t.trim(), alvo: assinatura(el) });
    }
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && !rolagemLateral(el)) achados.push({ tipo: "valor-cortado", nome: t.trim(), detalhe: "passa da borda", alvo: assinatura(el) });
  }
  // rolagem espremida: uma faixa que rola para o lado mas ficou estreita demais para mostrar um item inteiro (o
  // funil dos orçamentos ficou com 19 px ao lado do período: os contadores sumiam e não havia onde tocar)
  for (const el of (dialogo || main).querySelectorAll("div, nav, ul")) {
    if (!visivel(el)) continue;
    const s = getComputedStyle(el);
    if (!/auto|scroll/.test(s.overflowX) || el.scrollWidth <= el.clientWidth + 20) continue;
    const primeiro = [...el.children].find((c) => c.getBoundingClientRect().width > 0);
    const larguraItem = primeiro ? primeiro.getBoundingClientRect().width : 0;
    if (el.clientWidth < Math.min(48, larguraItem)) {
      achados.push({ tipo: "rolagem-espremida", nome: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60), detalhe: `${el.clientWidth}px de ${el.scrollWidth}px`, alvo: assinatura(el) });
    }
  }
  return achados;
}

/** Janela aberta: cabe na tela, rola até o fim e os botões do rodapé ficam à vista. */
export function lerJanela({ baixo }) {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const achados = [];
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none"; };
  const d = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].filter(visivel).pop();
  if (!d) return null;
  const titulo = (d.querySelector("h2, h1, [id*=title]")?.innerText || d.getAttribute("aria-label") || "").trim().slice(0, 60);
  const r = d.getBoundingClientRect();
  if (r.top < -1 || r.bottom > vh + 1 || r.left < -1 || r.right > vw + 1) achados.push({ tipo: "janela-fora-da-tela", nome: titulo, detalhe: `x ${Math.round(r.left)}-${Math.round(r.right)}, y ${Math.round(r.top)}-${Math.round(r.bottom)}` });
  // conteúdo maior que a janela sem nada que role
  const rolaveis = [d, ...d.querySelectorAll("*")].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1);
  const corta = [d, ...d.querySelectorAll("*")].some((el) => getComputedStyle(el).overflowY === "hidden" && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 100);
  if (corta && !rolaveis.length) achados.push({ tipo: "janela-nao-rola", nome: titulo });
  // rola até o fim e confere o último botão
  for (const el of rolaveis) el.scrollTop = el.scrollHeight;
  const botoes = [...d.querySelectorAll("button")].filter(visivel);
  const ultimo = botoes[botoes.length - 1];
  if (ultimo) {
    const rb = ultimo.getBoundingClientRect();
    if (rb.bottom > vh - baixo + 1) achados.push({ tipo: "botao-da-janela-escondido", nome: `${titulo}: ${(ultimo.innerText || ultimo.getAttribute("aria-label") || "").trim()}`, detalhe: `base em ${Math.round(rb.bottom)}px (tela ${vh})` });
    if (rb.right > vw + 1) achados.push({ tipo: "fora-da-tela", nome: `${titulo}: ${(ultimo.innerText || "").trim()}`, detalhe: "botão da janela passa da borda" });
  }
  return { titulo, achados };
}

/** Menu aberto (Radix ou role=menu/listbox): inteiro dentro da tela. */
export function lerMenu() {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const m = [...document.querySelectorAll("[role=menu], [role=listbox], [data-radix-popper-content-wrapper] > *")].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
  }).pop();
  if (!m) return null;
  const r = m.getBoundingClientRect();
  const itens = [...m.querySelectorAll("[role=menuitem], [role=option], button, a")].map((x) => (x.innerText || x.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")).filter(Boolean);
  const achados = [];
  if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) {
    const rolavel = /(auto|scroll)/.test(getComputedStyle(m).overflowY) && m.scrollHeight > m.clientHeight;
    if (!(rolavel && r.bottom <= vh + 1)) achados.push({ tipo: "menu-fora-da-tela", nome: itens.slice(0, 3).join(" · "), detalhe: `x ${Math.round(r.left)}-${Math.round(r.right)}, y ${Math.round(r.top)}-${Math.round(r.bottom)}` });
  }
  return { itens, achados };
}

/** Os nomes das ações visíveis no conteúdo (para comparar o computador com o celular). */
export function lerAcoes() {
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && !el.closest("[aria-hidden=true], .sr-only"); };
  const main = document.querySelector("main") || document.body;
  const nomes = new Set();
  for (const el of main.querySelectorAll("button, a[href], [role=button], [role=tab]")) {
    if (!visivel(el)) continue;
    const n = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "").trim().replace(/\s+/g, " ");
    if (n && n.length <= 40 && !/^\d+$/.test(n) && !/R\$/.test(n)) nomes.add(n.toLowerCase());
  }
  return [...nomes];
}

/** Os gatilhos de menu e de janela do conteúdo (marcados com data-robo-gatilho para o clique). */
export function marcarGatilhos({ limite }) {
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && !el.closest("[aria-hidden=true]"); };
  const main = document.querySelector("main") || document.body;
  const lista = [];
  const vistos = new Set();
  let n = 0;
  for (const el of main.querySelectorAll("[aria-haspopup], button")) {
    if (!visivel(el) || el.matches(":disabled")) continue;
    const nomeEl = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    const pop = el.getAttribute("aria-haspopup");
    const ehMenu = pop === "menu" || pop === "true" || /^(mais a[cç][oõ]es|a[cç][oõ]es|op[cç][oõ]es|mais|\.\.\.|⋯)$/i.test(nomeEl);
    const ehJanela = pop === "dialog" || /^(filtros?|novo|nova|adicionar|\+)/i.test(nomeEl);
    if (!ehMenu && !ehJanela) continue;
    if (/sair|excluir|apagar|remover|cancelar|enviar|emitir|pagar|gerar boleto/i.test(nomeEl)) continue;
    const chave = (ehMenu ? "m:" : "j:") + nomeEl;
    if (vistos.has(chave) && ehJanela) continue; // a mesma janela uma vez; menus de linha: até 2
    if ([...vistos].filter((v) => v === chave).length >= 2) continue;
    vistos.add(chave);
    el.setAttribute("data-robo-gatilho", String(++n));
    lista.push({ n, nome: nomeEl || "(sem nome)", tipo: ehMenu ? "menu" : "janela" });
    if (lista.length >= limite) break;
  }
  return lista;
}
