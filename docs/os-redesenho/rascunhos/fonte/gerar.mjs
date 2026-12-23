// Gera os rascunhos estáticos do redesenho da OS (docs/os-redesenho/rascunhos/*.html).
// Não é código de produto: só HTML de exemplo. Rodar: node docs/os-redesenho/rascunhos/fonte/gerar.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SAIDA = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------- ícones (traço do lucide, que o app já usa)
const P = {
  voltar: '<path d="m15 18-6-6 6-6"/>',
  dir: '<path d="m9 18 6-6-6-6"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  mais: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  conversa: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  fone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  local: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  agenda: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  ok: '<path d="M20 6 9 17l-5-5"/>',
  alerta: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>',
  doc: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><path d="M14 2v6h6"/>',
  foto: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  somar: '<path d="M5 12h14M12 5v14"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  pessoa: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  historico: '<path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  enviar: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  lapis: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  chave: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  dinheiro: '<circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 18V6"/>',
  sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  caixa: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
};
const ic = (n, cls = "ico") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const assinatura = `<svg width="150" height="44" viewBox="0 0 150 44" fill="none" stroke="#1A2230" stroke-width="1.6" stroke-linecap="round" aria-label="Assinatura de Marina Alves"><path d="M6 30c8-14 14-22 18-18s-8 22-2 20 10-18 16-16-2 14 4 13 8-12 13-10 0 10 6 9 9-8 14-8 2 8 8 7 10-6 16-7 10 2 16-2"/><path d="M40 36c20-3 50-4 90-6"/></svg>`;

// ---------------------------------------------------------------- moldura de cada página
const DIRECOES = {
  a: "A · Ficha do atendimento",
  b: "B · Linha do tempo",
  c: "C · Tela por momento",
};
const MOMENTOS = {
  1: "Recém-aberta, sem agendar",
  2: "Em execução",
  3: "Concluída, falta faturar",
  4: "OS grande de contrato",
};

function pagina({ arquivo, dir, momento, nota, numero, corpo, depois = "", sino = 0, trilhaTopo = "" }) {
  const nav = Object.entries(DIRECOES).map(([d, nome]) => `<a class="${d === dir ? "on" : ""}" href="${d}-${momento ?? 1}.html">${nome}</a>`).join(' <span class="sep">|</span> ');
  const navM = Object.entries(MOMENTOS).map(([m, nome]) => `<a class="${String(m) === String(momento) ? "on" : ""}" href="${dir}-${m}.html">${m}. ${nome}</a>`).join(' <span class="sep">·</span> ');
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rascunho ${DIRECOES[dir] ?? ""} · ${MOMENTOS[momento] ?? nota ?? ""}</title>
<link rel="stylesheet" href="estilo.css"></head>
<body>
<div class="rascunho-barra" data-rascunho><b>Rascunho</b> <a href="index.html">Índice</a> <span class="sep">|</span> ${nav} <span class="sep">|</span> ${navM}${nota ? ` <span class="sep">|</span> <span>${nota}</span>` : ""}</div>
<div class="app">
  <nav class="menu">
    <div class="marca"><i></i>frivo</div>
    <a class="item">Painel</a><a class="item">Pendências</a><a class="item">Clientes</a>
    <div class="grupo">Operações</div>
    <a class="item ativo">Ordens de serviço</a><a class="item">Agenda</a><a class="item">Cumprimento de prazos</a><a class="item">Mapa</a>
    <div class="grupo">Cadastros</div>
    <a class="item">Equipamentos</a><a class="item">Estoque</a><a class="item">Comercial</a><a class="item">Equipes</a><a class="item">Frota</a>
    <div class="grupo">&nbsp;</div><a class="item">Configurações</a>
  </nav>
  <div class="principal">
    <header class="topo"><span class="trilha">${trilhaTopo || `Clima Total › Ordens de serviço › <b>${numero}</b>`}</span><span class="topo-dir"><span class="sino-btn" aria-label="Avisos">${ic("sino")}${sino ? `<span class="cont">${sino}</span>` : ""}</span><span class="busca">Pesquisar…</span></span></header>
    <header class="cel-topo"><span>${ic("voltar")}</span><b>Ordem de serviço</b><span>${ic("mais")}</span></header>
    <main class="conteudo">${corpo}</main>
    <nav class="cel-nav"><span><i></i>Início</span><span class="on"><i></i>OS</span><span><i></i>Agenda</span><span><i></i>Clientes</span><span><i></i>Mais</span></nav>
  </div>
</div>
${depois}
</body></html>`;
  writeFileSync(join(SAIDA, arquivo), html);
}

// ---------------------------------------------------------------- dados de exemplo
const OSP = {
  numero: "OS-2026-0418", tipo: "Manutenção corretiva",
  cliente: "Clínica Odontológica Sorriso Pleno", local: "Matriz — Campinas/SP",
  endereco: "Av. Brasil, 1420 — Jardim Guanabara", contato: "Marina Alves", fone: "(19) 99812-4410",
  pedido: "Split do consultório 2 pingando água sobre a cadeira e não gela. Aproveitar a visita para olhar o split da recepção, que está fazendo barulho.",
};
const OSG = {
  numero: "OS-2026-0392", tipo: "Preventiva mensal — dezembro",
  cliente: "Hospital Regional Vale Verde", local: "Sede — Jundiaí/SP",
  endereco: "Rua das Palmeiras, 300 — Centro", contato: "Eng. Paulo Mendes", fone: "(11) 4521-7700",
};

const fotos = (n, rot = ["Antes", "Antes", "Depois", "Depois", "Antes", "Depois"], tam = "") =>
  Array.from({ length: Math.min(n, 5) }, (_, i) => `<span class="foto ${tam} f${(i % 6) + 1}" data-r="${rot[i % rot.length]}"></span>`).join("") +
  (n > 5 ? `<span class="foto ${tam} mais">+${n - 5}</span>` : "");

const trilha = (feitos) => `<span class="trilha5" title="Aberta › Agendada › Em execução › Concluída › Conferida › Faturada">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i < feitos ? "f" : i === feitos ? "a" : ""}"></i>`).join("")}</span>`;

// ---------------------------------------------------------------- peças comuns às direções
function cabecalho({ os, prioridade, frase, sub, etapa, rotEtapa, prox, tambem, conversa = 0, menuAberto = false, semPrioridade = false }) {
  const menu = menuAberto ? `
    <div class="menu-flut" data-menu-mais>
      <div class="g">Esta OS</div>
      <div class="i">Editar a OS</div>
      <div class="i">Nova visita</div>
      <div class="i">Adicionar item <small>serviço, produto ou linha livre</small></div>
      <div class="i">Vincular ou criar orçamento</div>
      <div class="i">Solicitar compra de material</div>
      <div class="i">Adicionar etapas com prazo</div>
      <div class="i">Adicionar foto ou anexo</div>
      <hr><div class="g">Documentos</div>
      <div class="i">Ver relatório <small>interno</small></div>
      <div class="i">Copiar o link do relatório do cliente</div>
      <div class="i">Imprimir</div>
      <hr><div class="g">Exceções</div>
      <div class="i">Ajustar o status à mão <small>automático: Em execução</small></div>
      <div class="i">Justificar atraso</div>
      <div class="i">Planejar visitas</div>
      <div class="i perigo">Cancelar a OS</div>
    </div>` : "";
  const botaoConversa = `<button class="btn">${ic("conversa")} Conversa e histórico${conversa ? ` <span class="cont">${conversa}</span>` : ""}</button>`;
  return `
  <section class="os-cab" data-cabecalho>
    <div class="l1">
      <div style="min-width:0">
        <div class="id"><span class="muted so-desk">${ic("voltar")}</span><h1 class="num">${os.numero}</h1><span class="tipo">${os.tipo}</span>${!semPrioridade && prioridade ? `<span class="pill at">${prioridade}</span>` : ""}</div>
        <div class="l2"><b>${os.cliente}</b><span>·</span><span>${os.local}</span></div>
      </div>
      <div class="acoes desk">
        ${botaoConversa}
        <button class="btn" aria-label="Mais ações">${ic("mais")} Mais</button>
        ${menu}
      </div>
      <div class="acoes cel">
        <button class="btn peq">${ic("conversa")} Conversa${conversa ? ` <span class="cont">${conversa}</span>` : ""}</button>
      </div>
    </div>
    <div class="estado" style="justify-content:space-between">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;min-width:0">
        <span class="frase">${frase}</span>${sub ? `<small class="muted" style="font-size:13.5px">${sub}</small>` : ""}
        <span style="display:inline-flex;gap:8px;align-items:center">${trilha(etapa)}<span class="rot so-desk">${rotEtapa}</span></span>
      </div>
      ${prox ? `<div class="proxima">${prox}${tambem ? `<span class="tambem">${tambem}</span>` : ""}</div>` : ""}
    </div>
  </section>
  ${barraCelular(prox, tambem)}`;
}

function barraCelular(prox, tambem = "") {
  return prox ? `<div class="barra-acao">${prox}<button class="btn" aria-label="Mais ações">${ic("mais")}</button></div>${tambem ? `<div class="so-cel peq muted" style="margin-top:6px">${tambem}</div>` : ""}` : `<div class="barra-acao"><button class="btn" style="flex:1;justify-content:center">${ic("mais")} Mais ações</button></div>`;
}

function ficha(linhas) {
  return `<section class="card p ficha" data-ficha><h3 class="card-titulo">Ficha <a class="acao" href="#">${ic("lapis")} Editar</a></h3><dl>${linhas.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join("")}</dl></section>`;
}

function fichaPequena(extra = []) {
  return ficha([
    ["Local", `${OSP.endereco}<br><span class="muted">Campinas/SP</span> · <a href="#">Mapa</a>`],
    ["Contato", `${OSP.contato}<br><a href="#">${OSP.fone}</a>`],
    ...extra,
    ["Origem", `WhatsApp · <a href="#">ver a conversa</a>`],
    ["Aberta", `08/12 às 09:14 por Juliana Rocha`],
  ]);
}

function valores({ linhas, rodape = "", titulo = "Valores", acao = "" }) {
  return `<section class="card p valores" data-valores><h3 class="card-titulo">${titulo} ${acao}</h3>${linhas}${rodape}</section>`;
}

function secoes(lista) {
  return `<section class="card secoes" data-secoes>${lista.map(([t, r, acao = ""]) => `<div class="secao"><span class="t">${t}</span><span class="r">${r}</span>${acao}<span class="seta">${ic("dir")}</span></div>`).join("")}</section>`;
}

function eq({ nome, sub, chip, corpo = "", extra = "" }) {
  return `<div class="eq"><div><div class="nome">${nome}</div><div class="sub">${sub}</div></div><div style="display:flex;gap:8px;align-items:center">${chip}<span class="muted" title="Mais">${ic("mais")}</span></div>${corpo ? `<div class="corpo">${corpo}</div>` : ""}${extra ? `<div style="grid-column:1/-1">${extra}</div>` : ""}</div>`;
}
const CHIP = {
  fazer: '<span class="pill neutro">A fazer</span>',
  andamento: '<span class="pill ac">Em andamento</span>',
  feito: `<span class="pill ok">${ic("ok")} Feito</span>`,
  atencao: '<span class="pill at">Atenção</span>',
  parado: '<span class="pill atr">Parado</span>',
};

// ================================================================= DIREÇÃO A: Ficha do atendimento
function a1() {
  const prox = `<button class="btn prim grande">${ic("agenda")} Agendar visita</button>`;
  const corpo = cabecalho({ os: OSP, prioridade: "Alta", frase: `<span class="ponto" style="background:var(--prev)"></span> Aberta há 2 h, sem visita marcada`, sub: "prazo sex, 11/12", etapa: 0, rotEtapa: "1 de 6 · Aberta", prox }) + `
  <div class="grade-a">
    <div class="coluna">
      <section class="card p pedido" data-o-que-pediram>
        <h3 class="card-titulo">O que foi pedido <span class="acao muted">Marina Alves pelo WhatsApp, hoje às 09:10</span></h3>
        <div>${OSP.pedido}</div>
      </section>
      <section class="card p" data-agendar>
        <h3 class="card-titulo">Agendar a visita</h3>
        <div class="agendar">
          <div class="campo"><label>Dia</label><div class="in">qua, 09/12 ${ic("agenda")}</div></div>
          <div class="campo"><label>Hora</label><div class="in">08:30</div></div>
          <div class="campo"><label>Quem executa</label><div class="in">Rafael Souza e Lucas Prado ${ic("baixo")}</div></div>
          <button class="btn prim">Agendar</button>
        </div>
        <div class="sugestoes">Sugestões: <span class="chip">Rafael Souza já atendeu este cliente <b>4 vezes</b></span><span class="chip">Livre: <b>qua 09/12 08:00</b></span><span class="chip">Livre: <b>qui 10/12 13:30</b></span></div>
        <div class="sugestoes"><span>${ic("ok")}</span> Avisar o cliente pelo WhatsApp quando agendar <span class="muted">· duração prevista 2 h · Strada ABC-1D23</span></div>
      </section>
      <section class="card p" data-atendimento>
        <h3 class="card-titulo">Equipamentos desta OS <a class="acao" href="#">${ic("somar")} Adicionar</a></h3>
        ${eq({ nome: "Consultório 2", sub: "Split hi-wall 12.000 BTU · Midea · QR-0231 · última preventiva em 12/09", chip: CHIP.fazer })}
        ${eq({ nome: "Recepção", sub: "Split piso-teto 36.000 BTU · Carrier · QR-0228 · em garantia até 03/2027", chip: CHIP.fazer })}
      </section>
    </div>
    <aside class="lateral depois">
      ${fichaPequena([["Responsável", "Juliana Rocha"], ["Prazo", "sex, 11/12 · faltam 3 dias"]])}
      ${valores({ linhas: `<p class="muted" style="margin:0;font-size:13.5px">Nenhum valor nesta OS ainda.</p><p style="margin:8px 0 0;font-size:13.5px"><a href="#">${ic("somar")} Adicionar item</a> · <a href="#">Vincular orçamento</a></p>` })}
    </aside>
  </div>`;
  pagina({ arquivo: "a-1.html", dir: "a", momento: 1, numero: OSP.numero, corpo });
}

function visitaExecucao() {
  return `
      <section class="card visita" data-visita>
        <div class="vcab">
          <div><h3>Visita de hoje <span class="pill at"><span class="ponto vivo"></span> Em andamento há 1h12</span></h3>
          <div class="meta">${ic("pessoa")} Rafael Souza (resp.) e Lucas Prado · Strada ABC-1D23 · chegou às 08:42, cliente avisado</div></div>
          <span class="muted">${ic("mais")}</span>
        </div>
        <div class="vcorpo">
          ${eq({ nome: "Consultório 2", sub: "Split hi-wall 12.000 BTU · Midea · QR-0231", chip: CHIP.andamento,
            corpo: `<div class="fotos">${fotos(3, ["Antes"], "g")}</div><div class="relato"><div>Checklist <b>6 de 10</b> · <span class="chk-at">1 em atenção: dreno obstruído</span></div><div class="linhas"><span>Material: <b>R-410A 0,8 kg</b></span><span>Iniciado às 09:05</span></div></div>`,
            extra: `<div class="decidir" data-adicional><div class="txt"><b>Adicional pedido pelo técnico:</b> troca do capacitor 35 µF da condensadora<small>Rafael Souza às 09:31 · 2 fotos · preço de tabela R$ 180,00</small></div><button class="btn ok">Cobrar R$ 180,00</button><button class="btn">Não cobrar</button></div>` })}
          ${eq({ nome: "Recepção", sub: "Split piso-teto 36.000 BTU · Carrier · QR-0228", chip: CHIP.fazer })}
        </div>
      </section>`;
}

function a2({ menuAberto = false } = {}) {
  const prox = `<button class="btn prim grande">Decidir 1 adicional</button>`;
  const corpo = cabecalho({ os: OSP, prioridade: "Alta", frase: `<span class="ponto vivo"></span> Em execução há 1h12`, sub: "Rafael Souza no Consultório 2", etapa: 2, rotEtapa: "3 de 6 · Em execução", prox, conversa: 1, menuAberto }) + `
  <div class="grade-a">
    <div class="coluna">
      ${visitaExecucao()}
      <section class="card p pedido"><h3 class="card-titulo">O que foi pedido</h3><div class="muted">${OSP.pedido}</div></section>
    </div>
    <aside class="lateral depois">
      ${fichaPequena([["Responsável", "Juliana Rocha"], ["Prazo", "sex, 11/12 · faltam 2 dias"]])}
      ${valores({ linhas: `
        <div class="linha"><span>Orçado</span><span>R$ 650,00</span></div>
        <div class="linha"><span>Executado</span><span>R$ 0,00</span></div>
        <div class="linha muted"><span>Adicional a decidir</span><span>R$ 180,00</span></div>`, acao: `<a class="acao" href="#">Itens ›</a>` })}
      ${secoes([["Materiais", "1 lançado em campo"]])}
    </aside>
  </div>`;
  pagina({ arquivo: menuAberto ? "a-2-mais-acoes.html" : "a-2.html", dir: "a", momento: 2, nota: menuAberto ? "Menu Mais aberto" : "", numero: OSP.numero, corpo });
}

function visitaConcluida({ semValores = false, material = "" } = {}) {
  return `
      <section class="card visita" data-visita>
        <div class="vcab">
          <div><h3>Visita de qua, 09/12 ${CHIP.feito}</h3>
          <div class="meta">${ic("pessoa")} Rafael Souza (resp.) e Lucas Prado · 08:42 às 11:46 (3h04) · Strada ABC-1D23</div></div>
          <span class="muted">${ic("mais")}</span>
        </div>
        <div class="vcorpo">
          ${eq({ nome: "Consultório 2", sub: "Split hi-wall 12.000 BTU · Midea · QR-0231", chip: CHIP.feito,
            corpo: `<div class="fotos">${fotos(6, undefined, "g")}</div><div class="relato">“Dreno obstruído por limo. Desobstruí a linha e limpei a bandeja. Completei a carga de fluido refrigerante (0,8 kg de R-410A). Sucção 118 psi, insuflamento a 12 °C.”<div class="quem">Rafael Souza, 11:02</div>
            <div class="linhas"><span class="chk-ok">${ic("ok")} Checklist 10 de 10</span><span>Material: <b>R-410A 0,8 kg · mangueira de dreno 1,5 m</b>${material}</span><span>Adicional: <b>troca do capacitor 35 µF</b>${semValores ? "" : " · cobrar R$ 180,00"}</span></div></div>` })}
          ${eq({ nome: "Recepção", sub: "Split piso-teto 36.000 BTU · Carrier · QR-0228", chip: CHIP.feito,
            corpo: `<div class="fotos">${fotos(4, ["Antes", "Depois"], "g")}</div><div class="relato">“O ruído vinha da hélice da evaporadora, que estava solta. Fixei a hélice e lubrifiquei o motor. Filtros lavados.”<div class="quem">Rafael Souza, 11:40</div>
            <div class="linhas"><span class="chk-ok">${ic("ok")} Checklist 8 de 8</span></div></div>` })}
          <div class="eq aceite-linha">
            ${assinatura}
            <div><b>Confirmado por Marina Alves</b> às 11:44, no local, com assinatura · avaliação 5 de 5<div class="sub">Relatório enviado por e-mail às 11:50 · aberto às 12:03</div></div>
            <div style="display:flex;gap:6px"><button class="btn peq">${ic("doc")} Ver relatório</button><button class="btn peq">Reenviar</button></div>
          </div>
        </div>
      </section>`;
}

function a3({ conversa = false, semFinanceiro = false, itensAbertos = false } = {}) {
  const prox = semFinanceiro ? "" : `<div style="display:flex;gap:0"><button class="btn prim grande" style="border-radius:10px 0 0 10px">${ic("dinheiro")} Faturar R$ 1.180,00</button><button class="btn prim grande" style="border-radius:0 10px 10px 0;border-left:1px solid #0B5566;padding:0 10px" aria-label="Escolher à vista ou parcelado">${ic("baixo")}</button></div>`;
  const frase = semFinanceiro
    ? `<span class="ponto" style="background:var(--ok)"></span> Concluída em qua, 09/12 · conferida`
    : `<span class="ponto" style="background:var(--ok)"></span> Concluída em qua, 09/12 · conferida por Carla · falta faturar`;
  const itens = itensAbertos ? `
      <section class="card" data-itens-aberto>
        <div class="secao" style="border-bottom:1px solid var(--borda)"><span class="t">Itens e valores</span><span class="r">4 itens · executados</span><a href="#" class="peq">${ic("somar")} Adicionar item</a><span class="seta">${ic("baixo")}</span></div>
        <div style="padding:6px 12px 12px;overflow:auto"><table class="tabela"><thead><tr><th>Item</th><th class="dir">Qtd</th><th class="dir">Unit. (R$)</th><th class="dir">Total (R$)</th><th></th></tr></thead><tbody>
          <tr><td>Manutenção corretiva — split até 36.000 BTU<div class="peq muted">Serviço · executado</div></td><td class="dir">1</td><td class="dir">650,00</td><td class="dir">650,00</td><td>${CHIP.feito}</td></tr>
          <tr><td>Troca do capacitor 35 µF<div class="peq muted">Adicional pedido na visita · cobrar</div></td><td class="dir">1</td><td class="dir">180,00</td><td class="dir">180,00</td><td>${CHIP.feito}</td></tr>
          <tr><td>Fluido refrigerante R-410A<div class="peq muted">Material de campo · conferido por Carla</div></td><td class="dir">0,8 kg</td><td class="dir">350,00</td><td class="dir">280,00</td><td>${CHIP.feito}</td></tr>
          <tr><td>Mangueira de dreno 1/2"<div class="peq muted">Material de campo · conferido por Carla</div></td><td class="dir">1,5 m</td><td class="dir">46,67</td><td class="dir">70,00</td><td>${CHIP.feito}</td></tr>
          <tr><td><b>Total</b></td><td></td><td></td><td class="dir"><b>1.180,00</b></td><td></td></tr>
        </tbody></table></div>
      </section>` : "";
  const lista = semFinanceiro
    ? [["Materiais e compras", "2 usados em campo · conferidos por Carla"], ["Relatório, fotos e anexos", "10 fotos · relatório enviado e aberto"]]
    : [["Itens e valores", "4 itens · R$ 1.180,00"], ["Materiais e compras", "2 usados em campo · conferidos por Carla"], ["Relatório, fotos e anexos", "10 fotos · relatório enviado e aberto"]];
  const corpo = cabecalho({ os: OSP, prioridade: "Alta", frase, etapa: 5, rotEtapa: "5 de 6 · Conferida", prox, tambem: semFinanceiro ? "" : `Depois: emitir a NFS-e`, conversa: 0 }) + `
  <div class="grade-a">
    <div class="coluna">
      ${visitaConcluida({ semValores: semFinanceiro })}
      ${itens}
      ${itensAbertos ? secoes(lista.slice(1)) : secoes(lista)}
    </div>
    <aside class="lateral depois">
      ${fichaPequena([["Responsável", "Juliana Rocha"], ["Prazo", "sex, 11/12 · cumprido"]])}
      ${semFinanceiro ? "" : valores({ linhas: `
        <div class="linha"><span>Orçado</span><span>R$ 650,00</span></div>
        <div class="linha"><span>Executado</span><span>R$ 1.180,00</span></div>
        <div class="regua"><i style="width:100%;background:var(--acento)"></i></div>
        <div class="linha muted"><span>serviço 650 · adicional 180 · material 350</span><span></span></div>
        <div class="linha total"><span>Faturado</span><span>R$ 0,00</span></div>
        <div class="linha"><span>Recebido</span><span>—</span></div>`, acao: `<span class="dica" title="Executado = itens marcados como feitos e adicionais com Cobrar.">i</span>` })}
    </aside>
  </div>`;
  const gaveta = conversa ? `
  <div class="veu"></div>
  <aside class="gaveta" data-gaveta-conversa>
    <div class="gcab"><h2>Conversa e histórico <span class="muted">×</span></h2>
      <div class="abas"><span class="on">Com o técnico</span><span>Entre as equipes</span><span>Histórico</span></div></div>
    <div class="gcorpo">
      <div class="msg ele"><small>Rafael Souza · qua 09:58</small>Dreno entupido de limo. Vou usar 1,5 m de mangueira do carro.</div>
      <div class="msg eu"><small>Juliana Rocha · 10:02</small>Pode usar. Lança no app, por favor.</div>
      <div class="msg ele"><small>Rafael Souza · 10:20</small>Capacitor da condensadora estufado. Pedi o adicional com foto.</div>
      <div class="msg eu"><small>Juliana Rocha · 10:24</small>Cliente aprovou por telefone. Pode trocar.</div>
      <div class="msg ele"><small>Rafael Souza · 11:46</small>Concluído. A Dra. Marina assinou.</div>
      <div class="peq muted" style="margin-top:8px;text-transform:uppercase;letter-spacing:.05em;font-weight:600">Histórico (resumo)</div>
      <div class="hist">
        <div><small>qua 12:03 · sistema</small>Cliente abriu o relatório</div>
        <div><small>qua 11:50 · automático</small>Relatório enviado por e-mail para marina@sorrisopleno.com.br</div>
        <div><small>qua 11:46 · Rafael Souza</small>Visita concluída · a OS passou para Concluída</div>
        <div><small>qua 10:24 · Juliana Rocha</small>Adicional "troca do capacitor" marcado para cobrar (R$ 180,00)</div>
        <div><small>ter 14:05 · Juliana Rocha</small>Visita agendada para qua, 09/12 às 08:30</div>
      </div>
    </div>
    <div class="compor"><span class="in">Escrever para o técnico</span><button class="btn prim">${ic("enviar")}</button></div>
  </aside>` : "";
  const arq = conversa ? "a-3-conversa.html" : semFinanceiro ? "a-3-sem-financeiro.html" : itensAbertos ? "a-3-itens-abertos.html" : "a-3.html";
  const nota = conversa ? "Gaveta Conversa e histórico aberta" : semFinanceiro ? "Quem não vê o financeiro" : itensAbertos ? "Seção Itens e valores aberta" : "";
  pagina({ arquivo: arq, dir: "a", momento: 3, nota, numero: OSP.numero, corpo, depois: gaveta });
}

function a4() {
  const prox = `<button class="btn prim grande">Decidir 2 adicionais</button>`;
  const mini = (n, sub, chip, f) => `<div class="eq-mini"><span class="n">${n}<small>${sub}</small></span>${f ? `<span class="peq muted">${ic("foto")} ${f}</span>` : ""}${chip}</div>`;
  const corpo = cabecalho({ os: OSG, prioridade: "", frase: `<span class="ponto vivo"></span> Em execução · visita 2 de 3 agora`, sub: "25 de 42 equipamentos feitos · PMOC até 18/12", etapa: 2, rotEtapa: "3 de 6 · Em execução", prox, tambem: `Também falta (2): <a href="#">ver</a>`, conversa: 3 }) + `
  <div class="grade-a">
    <div class="coluna">
      <section class="card p" data-precisa>
        <h3 class="card-titulo">Precisa de você <span class="acao muted">3 equipamentos</span></h3>
        ${eq({ nome: "Fancoil FC-07 · Bloco B, 2º andar", sub: "Fancoil 5 TR · Trane · QR-1188", chip: CHIP.parado,
          corpo: `<div class="fotos">${fotos(2, ["Antes"])}</div><div class="relato">“Motor do ventilador queimado. Fancoil desligado e isolado. Precisa de motor 1/3 cv 220 V.”<div class="quem">Carlos Oliveira, hoje 10:12</div></div>`,
          extra: `<div class="decidir"><div class="txt"><b>Adicional:</b> troca do motor do ventilador<small>sugerido R$ 1.450,00 · fora do escopo do contrato</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div>` })}
        ${eq({ nome: "UTI 2 · Bloco B", sub: "Split hi-wall 24.000 BTU · LG · QR-1203", chip: CHIP.atencao,
          corpo: `<div class="fotos">${fotos(3, ["Antes", "Depois"])}</div><div class="relato">“Isolamento térmico da linha de sucção ressecado em 4 m. Fiz reparo provisório.”<div class="quem">Bia Reis, hoje 09:40</div></div>`,
          extra: `<div class="decidir"><div class="txt"><b>Adicional:</b> troca do isolamento térmico (4 m)<small>sugerido R$ 320,00</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div>` })}
        ${eq({ nome: "Posto de enfermagem · Bloco B", sub: "Split hi-wall 18.000 BTU · Midea · QR-1210", chip: CHIP.atencao,
          corpo: `<div class="fotos">${fotos(2, ["Depois"])}</div><div class="relato">“Corrente acima do nominal (9,8 A para 8,5 A). Equipamento funcionando; acompanhar na próxima preventiva.”<div class="quem">Bia Reis, hoje 09:15</div></div>` })}
      </section>
      <section class="card p" data-visitas>
        <h3 class="card-titulo">Visitas <a class="acao" href="#">Replanejar</a></h3>
        <div class="barra-prog"><i style="width:59.5%;background:var(--ok)"></i><i style="width:7.1%;background:var(--at)"></i><i style="width:0%"></i></div>
        <div class="legenda"><span><span class="ponto" style="background:var(--ok)"></span>Feitos 25</span><span><span class="ponto" style="background:var(--at)"></span>Atenção ou parado 3</span><span><span class="ponto" style="background:#DDE2E8"></span>A fazer 14</span></div>
        <div style="margin-top:8px">
          <div class="vis-linha"><span><b>1 · qua, 09/12</b></span><span>Bloco A · Equipe Norte</span><span class="esconde-cel">14 de 14</span>${CHIP.feito}</div>
          <div class="vis-linha"><span><b>2 · hoje</b></span><span>Bloco B · Carlos Oliveira e Bia Reis</span><span class="esconde-cel">11 de 16</span><span class="pill at"><span class="ponto vivo"></span> Em andamento</span></div>
          <div class="vis-linha"><span><b>3 · seg, 14/12</b></span><span>Bloco C e centro cirúrgico · Equipe Norte</span><span class="esconde-cel">0 de 12</span><span class="pill ac">Agendada</span></div>
        </div>
      </section>
      <section class="card p" data-equipamentos>
        <h3 class="card-titulo">Equipamentos <span class="acao muted">42</span></h3>
        <div class="filtros"><span class="f on">Todos 42</span><span class="f">Precisam de você 3</span><span class="f">Feitos 25</span><span class="f">A fazer 14</span><span class="f">Pesquisar sala, TAG ou QR</span></div>
        <div class="bloco-t"><span>Bloco B · visita 2</span><span>11 de 16</span></div>
        ${mini("Recepção central", "Cassete 36.000 · Carrier", CHIP.feito, 4)}
        ${mini("Farmácia", "Split 24.000 · LG", CHIP.feito, 4)}
        ${mini("Fancoil FC-07", "Trane 5 TR", CHIP.parado, 2)}
        ${mini("UTI 2", "Split 24.000 · LG", CHIP.atencao, 3)}
        ${mini("Posto de enfermagem", "Split 18.000 · Midea", CHIP.atencao, 2)}
        ${mini("Sala de laudos", "Split 12.000 · Midea", CHIP.andamento, 1)}
        ${mini("Copa", "Split 9.000 · Consul", CHIP.fazer, 0)}
        <div class="eq-mini muted"><span class="n">e mais 9 do Bloco B</span>${ic("baixo")}</div>
        <div class="bloco-t"><span>Bloco A · visita 1</span><span>14 de 14 · 58 fotos ›</span></div>
        <div class="bloco-t"><span>Bloco C e centro cirúrgico · visita 3</span><span>0 de 12 · seg, 14/12 ›</span></div>
      </section>
    </div>
    <aside class="lateral depois">
      ${ficha([
        ["Contrato", `<a href="#">CT-0032</a> · mensal`],
        ["PMOC", `<a href="#">PMOC Vale Verde 2026</a>`],
        ["Local", `${OSG.endereco}<br><span class="muted">Jundiaí/SP</span> · <a href="#">Mapa</a>`],
        ["Contato", `${OSG.contato}<br><a href="#">${OSG.fone}</a>`],
        ["Responsável", "Equipe Norte"],
        ["Prazo", "sex, 18/12 · faltam 10 dias"],
        ["Etapas", `Laudo PMOC · <span class="pill at">vence em 3 dias</span>`],
      ])}
      ${valores({ linhas: `
        <div class="linha"><span>Mensalidade</span><span class="muted" style="font-weight:500">pelo contrato</span></div>
        <div class="linha"><span>Adicionais a decidir</span><span>R$ 1.770,00</span></div>`, acao: `<span class="dica" title="Na OS de contrato a mensalidade sai pelo contrato (Medições › Gerar mês). Aqui entram só os adicionais e o material cobrado à parte.">i</span>` })}
      ${secoes([["Materiais e compras", "6 lançados · 1 pedido de compra"], ["Relatório e anexos", "72 fotos · laudo PMOC"]])}
    </aside>
  </div>`;
  pagina({ arquivo: "a-4.html", dir: "a", momento: 4, numero: OSG.numero, corpo });
}

// ================================================================= DIREÇÃO B: Linha do tempo
function filtrosTl() {
  return `<div class="filtros" style="margin-bottom:14px"><span class="f on">Tudo</span><span class="f">Atendimento</span><span class="f">Conversa</span><span class="f">Valores</span><span class="f">Sistema</span></div>`;
}
function ev({ cls = "", quando, titulo, corpo = "" }) {
  return `<div class="ev ${cls}"><span class="marco"></span><div class="quando">${quando}</div><div class="titulo">${titulo}</div>${corpo ? `<div style="margin-top:6px">${corpo}</div>` : ""}</div>`;
}
function lateralB(valoresHtml, extra = []) {
  return `<aside class="lateral depois">${fichaPequena(extra)}${valoresHtml}</aside>`;
}
function b(m) {
  const os = m === 4 ? OSG : OSP;
  let estado, prox, tl, lat;
  if (m === 1) {
    estado = { frase: `<span class="ponto" style="background:var(--prev)"></span> Aberta há 2 h, sem visita marcada`, sub: "prazo sex, 11/12", etapa: 0, rot: "1 de 6 · Aberta" };
    prox = `<button class="btn prim grande">${ic("agenda")} Agendar visita</button>`;
    tl = `
      ${ev({ cls: "agora", quando: "Agora", titulo: "Próximo passo: agendar a visita", corpo: `<div class="card p"><div class="agendar"><div class="campo"><label>Dia</label><div class="in">qua, 09/12</div></div><div class="campo"><label>Hora</label><div class="in">08:30</div></div><div class="campo"><label>Quem executa</label><div class="in">Rafael Souza ${ic("baixo")}</div></div><button class="btn prim">Agendar</button></div><div class="sugestoes">Rafael Souza já atendeu este cliente 4 vezes · livre qua 09/12 08:00</div></div>` })}
      ${ev({ cls: "futuro", quando: "Depois", titulo: "Visita ao local · 2 equipamentos: Consultório 2 e Recepção" })}
      ${ev({ cls: "futuro", quando: "Depois", titulo: "Conclusão, confirmação do cliente e faturamento" })}
      <div class="dia">Hoje, ter 08/12</div>
      ${ev({ cls: "msgev", quando: "09:14 · Juliana Rocha", titulo: "OS aberta a partir do WhatsApp" })}
      ${ev({ cls: "feito", quando: "09:10 · Marina Alves pelo WhatsApp", titulo: "Pedido do cliente", corpo: `<div class="card p" style="font-size:13.5px">${OSP.pedido}</div>` })}`;
    lat = lateralB(valores({ linhas: `<p class="muted" style="margin:0;font-size:13.5px">Nenhum valor ainda. <a href="#">Adicionar item</a></p>` }));
  } else if (m === 2) {
    estado = { frase: `<span class="ponto vivo"></span> Em execução há 1h12`, sub: "Rafael Souza no Consultório 2", etapa: 2, rot: "3 de 6 · Em execução" };
    prox = `<button class="btn prim grande">Decidir 1 adicional</button>`;
    tl = `
      ${ev({ cls: "agora", quando: "Agora · 09:31", titulo: "Rafael pediu um adicional: troca do capacitor 35 µF", corpo: `<div class="decidir" style="margin:0"><div class="fotos">${fotos(2, ["Antes"])}</div><div class="txt">Preço de tabela R$ 180,00<small>Consultório 2 · Split hi-wall 12.000 BTU</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div>` })}
      ${ev({ cls: "vivo", quando: "09:05 até agora", titulo: "Consultório 2 em andamento · checklist 6 de 10", corpo: `<div class="fotos">${fotos(3, ["Antes"])}</div><div class="peq muted" style="margin-top:6px">1 item em atenção: dreno obstruído · material lançado: R-410A 0,8 kg</div>` })}
      ${ev({ cls: "msgev", quando: "09:58 · Rafael Souza", titulo: "“Dreno entupido de limo. Vou usar 1,5 m de mangueira do carro.”", corpo: `<a href="#" class="peq">Responder</a>` })}
      ${ev({ cls: "feito", quando: "08:42 · Rafael Souza", titulo: "Chegou ao local · cliente avisado pelo WhatsApp" })}
      ${ev({ cls: "feito", quando: "08:05 · Rafael Souza", titulo: "A caminho · Strada ABC-1D23" })}
      <div class="dia">Ontem, ter 08/12</div>
      ${ev({ cls: "feito", quando: "14:05 · Juliana Rocha", titulo: "Visita agendada para qua, 09/12 às 08:30 com Rafael Souza e Lucas Prado" })}
      ${ev({ cls: "feito", quando: "09:14 · Juliana Rocha", titulo: "OS aberta a partir do WhatsApp de Marina Alves" })}`;
    lat = lateralB(valores({ linhas: `<div class="linha"><span>Orçado</span><span>R$ 650,00</span></div><div class="linha"><span>Executado</span><span>R$ 0,00</span></div>` }));
  } else if (m === 3) {
    estado = { frase: `<span class="ponto" style="background:var(--ok)"></span> Concluída em qua, 09/12 · conferida · falta faturar`, sub: "", etapa: 5, rot: "5 de 6 · Conferida" };
    prox = `<button class="btn prim grande">${ic("dinheiro")} Faturar R$ 1.180,00</button>`;
    tl = `
      ${ev({ cls: "agora", quando: "Agora", titulo: "Próximo passo: faturar R$ 1.180,00", corpo: `<div class="peq muted">serviço 650,00 · adicional 180,00 · material 350,00 · <a href="#">ver itens</a></div>` })}
      <div class="dia">Qua, 09/12</div>
      ${ev({ cls: "feito", quando: "14:20 · Carla Menezes", titulo: "Conferência aprovada · 2 materiais e 1 adicional, sem correção" })}
      ${ev({ cls: "feito", quando: "12:03 · sistema", titulo: "Cliente abriu o relatório" })}
      ${ev({ cls: "feito", quando: "11:50 · automático", titulo: "Relatório enviado por e-mail a Marina Alves" })}
      ${ev({ cls: "feito", quando: "11:44 · Marina Alves", titulo: "Cliente confirmou o serviço, com assinatura · avaliação 5 de 5", corpo: assinatura })}
      ${ev({ cls: "feito", quando: "08:42 às 11:46 · Rafael Souza e Lucas Prado", titulo: "Visita concluída · 2 equipamentos feitos", corpo: `<div class="card p" style="display:flex;flex-direction:column;gap:12px">
        <div><b>Consultório 2</b> ${CHIP.feito}<div class="fotos" style="margin:6px 0">${fotos(6)}</div><div style="font-size:13.5px">“Dreno obstruído por limo. Desobstruí a linha e limpei a bandeja. Completei a carga (0,8 kg de R-410A).”</div><div class="peq chk-ok">Checklist 10 de 10</div></div>
        <div><b>Recepção</b> ${CHIP.feito}<div class="fotos" style="margin:6px 0">${fotos(4, ["Antes", "Depois"])}</div><div style="font-size:13.5px">“O ruído vinha da hélice da evaporadora, que estava solta. Fixei e lubrifiquei o motor.”</div><div class="peq chk-ok">Checklist 8 de 8</div></div></div>` })}
      ${ev({ cls: "msgev", quando: "10:24 · Juliana Rocha", titulo: "Adicional “troca do capacitor” marcado para cobrar: R$ 180,00" })}
      ${ev({ cls: "msgev", quando: "09:58 · Rafael Souza", titulo: "“Dreno entupido de limo. Vou usar 1,5 m de mangueira do carro.”" })}
      ${ev({ cls: "feito", quando: "08:42 · Rafael Souza", titulo: "Chegou ao local · cliente avisado" })}
      <div class="dia">Ter, 08/12</div>
      ${ev({ cls: "feito", quando: "14:05 · Juliana Rocha", titulo: "Visita agendada para qua, 09/12 às 08:30" })}
      ${ev({ cls: "feito", quando: "09:14 · Juliana Rocha", titulo: "OS aberta a partir do WhatsApp" })}`;
    lat = lateralB(valores({ linhas: `<div class="linha"><span>Orçado</span><span>R$ 650,00</span></div><div class="linha"><span>Executado</span><span>R$ 1.180,00</span></div><div class="linha total"><span>Faturado</span><span>R$ 0,00</span></div>` }));
  } else {
    estado = { frase: `<span class="ponto vivo"></span> Em execução · visita 2 de 3 agora`, sub: "25 de 42 equipamentos feitos", etapa: 2, rot: "3 de 6 · Em execução" };
    prox = `<button class="btn prim grande">Decidir 2 adicionais</button>`;
    tl = `
      ${ev({ cls: "agora", quando: "Agora", titulo: "2 adicionais esperando decisão · 1 equipamento parado", corpo: `<div class="decidir" style="margin:0 0 8px"><div class="txt"><b>Fancoil FC-07:</b> troca do motor do ventilador<small>sugerido R$ 1.450,00</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div><div class="decidir" style="margin:0"><div class="txt"><b>UTI 2:</b> troca do isolamento térmico (4 m)<small>sugerido R$ 320,00</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div>` })}
      ${ev({ cls: "futuro", quando: "Seg, 14/12", titulo: "Visita 3 · Bloco C e centro cirúrgico · 12 equipamentos" })}
      ${ev({ cls: "vivo", quando: "Hoje, 08:10 até agora · Carlos Oliveira e Bia Reis", titulo: "Visita 2 · Bloco B · 11 de 16 equipamentos", corpo: `<div class="barra-prog" style="max-width:420px"><i style="width:68%;background:var(--ok)"></i><i style="width:19%;background:var(--at)"></i></div><div class="peq muted" style="margin-top:6px">Feitos 11 · atenção 2 · parado 1 · a fazer 2 · <a href="#">ver os 16</a></div>` })}
      ${ev({ cls: "msgev", quando: "10:12 · Carlos Oliveira", titulo: "“FC-07 com motor queimado. Deixei desligado e isolado.”" })}
      ${ev({ cls: "msgev", quando: "09:40 · Bia Reis", titulo: "Equipamento em atenção: UTI 2 · isolamento ressecado" })}
      <div class="dia">Qua, 09/12</div>
      ${ev({ cls: "feito", quando: "08:05 às 16:40 · Equipe Norte", titulo: "Visita 1 · Bloco A · 14 de 14 feitos", corpo: `<div class="fotos">${fotos(9)}</div><div class="peq muted" style="margin-top:6px">58 fotos · <a href="#">ver os 14 equipamentos</a></div>` })}
      <div class="dia">Ter, 01/12</div>
      ${ev({ cls: "feito", quando: "06:00 · cronograma do PMOC", titulo: "OS gerada pelo PMOC Vale Verde 2026 · 3 visitas planejadas" })}`;
    lat = `<aside class="lateral depois">${ficha([["Contrato", `<a href="#">CT-0032</a>`], ["PMOC", `<a href="#">PMOC Vale Verde 2026</a>`], ["Local", OSG.endereco], ["Contato", `${OSG.contato} · <a href="#">${OSG.fone}</a>`], ["Prazo", "sex, 18/12"]])}${valores({ linhas: `<div class="linha"><span>Mensalidade</span><span class="muted" style="font-weight:500">pelo contrato</span></div><div class="linha"><span>Adicionais a decidir</span><span>R$ 1.770,00</span></div>` })}</aside>`;
  }
  const corpo = cabecalho({ os, prioridade: m === 4 ? "" : "Alta", frase: estado.frase, sub: estado.sub, etapa: estado.etapa, rotEtapa: estado.rot, prox, conversa: m === 2 ? 1 : 0 }).replace(`${ic("conversa")} Conversa e histórico`, `${ic("doc")} Itens e documentos`).replace(`${ic("conversa")} Conversa`, `${ic("doc")} Itens`) + `
  <div class="grade-a"><div class="coluna"><section class="card p">${filtrosTl()}<div class="tl">${tl}</div></section></div>${lat}</div>`;
  pagina({ arquivo: `b-${m}.html`, dir: "b", momento: m, numero: os.numero, corpo });
}

// ================================================================= DIREÇÃO C: Tela por momento

// ================================================================= A-3 por papel: a mesma OS concluída, ainda a conferir
// Juliana Rocha é a encarregada (perfil Supervisor, sem o financeiro); Carla Menezes é a auxiliar administrativa
// (confere e fatura). Rafael Souza lançou o material em campo; nada foi conferido ainda.
const FRASE_A_CONFERIR = `<span class="ponto" style="background:var(--ok)"></span> Concluída em qua, 09/12 · cliente confirmou · a conferir`;
const lateralSemValores = () => fichaPequena([["Responsável", "Juliana Rocha"], ["Prazo", "sex, 11/12 · cumprido"]]);

function a3Encarregado() {
  const prox = `<div class="com-quem">${ic("pessoa")}<div><b>Com Carla Menezes para conferir</b><small>na fila "A conferir" desde 11:46</small></div></div>`;
  const corpo = cabecalho({ os: OSP, prioridade: "Alta", frase: FRASE_A_CONFERIR, etapa: 4, rotEtapa: "4 de 6 · Concluída", prox }) + `
  <div class="grade-a">
    <div class="coluna">
      ${visitaConcluida({ semValores: true, material: ` <span class="pill prev">a conferir</span>` })}
      ${secoes([["Materiais e compras", "2 usados em campo · com Carla para conferir"], ["Relatório, fotos e anexos", "10 fotos · relatório enviado e aberto"]])}
    </div>
    <aside class="lateral depois">${lateralSemValores()}</aside>
  </div>`;
  pagina({ arquivo: "a-3-encarregado.html", dir: "a", momento: 3, nota: "Vista pela encarregada (Juliana): a parte técnica está fechada, nada a fazer", numero: OSP.numero, corpo });
}

function painelConferir() {
  const linha = ({ item, origem, qtd, unit, total, estado, acoes = "", editar = false }) => `
        <tr${editar ? ' class="editando"' : ""}><td><b>${item}</b><div class="peq muted">${origem}</div>${estado ? `<div style="margin-top:4px">${estado}</div>` : ""}</td>
          <td class="dir">${editar ? `<span class="in-mini">${qtd}</span>` : qtd}</td>
          <td class="dir">${editar ? `<span class="in-mini">${unit}</span><div class="peq muted">da tabela</div>` : unit}</td>
          <td class="dir">${total}</td>
          <td class="acoes-linha">${acoes}</td></tr>`;
  const aprovado = `<span class="pill ok">${ic("ok")} Aprovado</span>`;
  const aprovarCorrigir = `<button class="btn peq">${ic("ok")} Aprovar</button><button class="btn peq fant">${ic("lapis")} Corrigir</button>`;
  return `
      <section class="card conf" data-conferir>
        <div class="conf-cab">
          <div><h3>Conferir o que foi lançado em campo</h3>
          <div class="peq muted">Rafael Souza lançou na visita de qua, 09/12. Aprove ou corrija aqui: nada precisa ser digitado de novo.</div></div>
          <span class="pill at">2 para olhar</span>
        </div>
        <div style="overflow:auto"><table class="tabela">
          <thead><tr><th>Lançado</th><th class="dir">Qtd</th><th class="dir">Unit. (R$)</th><th class="dir">Total (R$)</th><th></th></tr></thead>
          <tbody>
          ${linha({ item: "Manutenção corretiva — split até 36.000 BTU", origem: "Serviço do orçamento · executado", qtd: "1", unit: "650,00", total: "650,00", acoes: aprovado })}
          ${linha({ item: "Troca do capacitor 35 µF", origem: "Adicional pedido em campo · Juliana decidiu cobrar às 10:24", qtd: "1", unit: "180,00", total: "180,00", acoes: aprovado })}
          ${linha({ item: "Fluido refrigerante R-410A", origem: "Material de campo · do estoque da Strada ABC-1D23", qtd: "0,8 kg", unit: "350,00", total: "280,00",
            estado: `<span class="pill at">Separado 1,0 kg · sobra de 0,2 kg a devolver</span>`, acoes: aprovarCorrigir })}
          ${linha({ item: "Mangueira de dreno 1/2\"", origem: "Material de campo · fora do previsto do serviço", qtd: "1,5 m", unit: "46,67", total: "70,00",
            estado: `<span class="pill at">Fora do previsto</span>`, editar: true, acoes: `<button class="btn peq ok">Salvar</button><button class="btn peq fant">Cancelar</button>` })}
          </tbody>
        </table></div>
        <div class="conf-pe">
          <div class="peq muted">2 linhas já vêm aprovadas (como orçado ou já decididas). A sobra de R-410A volta ao estoque do veículo ao aprovar.</div>
          <div class="conf-tot"><span class="muted">A cobrar</span> <b>R$ 1.180,00</b></div>
          <div class="conf-botoes"><button class="btn prim grande">${ic("ok")} Aprovar a conferência</button><button class="btn">Aprovar e abrir a próxima (6)</button></div>
        </div>
      </section>`;
}

function a3Auxiliar({ conferindo = false } = {}) {
  const prox = conferindo ? "" : `<button class="btn prim grande">${ic("ok")} Conferir materiais</button>`;
  const corpo = cabecalho({ os: OSP, prioridade: "Alta", frase: FRASE_A_CONFERIR, etapa: 4, rotEtapa: "4 de 6 · Concluída", prox, tambem: conferindo ? "" : "Depois: faturar R$ 1.180,00" }) + `
  <div class="grade-a">
    <div class="coluna">
      ${conferindo ? painelConferir() : ""}
      ${visitaConcluida({ material: conferindo ? "" : ` <span class="pill prev">a conferir</span>` })}
      ${secoes([["Itens e valores", "4 itens · R$ 1.180,00 · 2 a conferir"], ["Materiais e compras", "2 usados em campo · sobra de 0,2 kg a devolver"], ["Relatório, fotos e anexos", "10 fotos · relatório enviado e aberto"]])}
    </div>
    <aside class="lateral depois">
      ${fichaPequena([["Responsável", "Juliana Rocha"], ["Prazo", "sex, 11/12 · cumprido"]])}
      ${valores({ linhas: `
        <div class="linha"><span>Orçado</span><span>R$ 650,00</span></div>
        <div class="linha"><span>Executado</span><span>R$ 1.180,00</span></div>
        <div class="regua"><i style="width:100%;background:var(--acento)"></i></div>
        <div class="linha muted"><span>serviço 650 · adicional 180 · material 350</span><span></span></div>
        <div class="linha"><span>A conferir</span><span>R$ 350,00</span></div>
        <div class="linha total"><span>Faturado</span><span>R$ 0,00</span></div>` })}
    </aside>
  </div>`;
  pagina({ arquivo: conferindo ? "a-3-auxiliar-conferir.html" : "a-3-auxiliar.html", dir: "a", momento: 3, sino: 11,
    nota: conferindo ? "Vista pela auxiliar (Carla): o painel Conferir aberto" : "Vista pela auxiliar (Carla): a próxima ação é dela", numero: OSP.numero, corpo });
}

// ================================================================= A fila de quem confere e fatura (Pendências e sino)
function filaConferir() {
  const linha = (num, cliente, quando, tec, lancado, destaque) => `
      <div class="fila-l"><div class="fl-os"><b>${num}</b><span class="muted">${cliente}</span></div>
        <div class="fl-q peq"><span>${quando}</span><span class="muted">${tec}</span></div>
        <div class="fl-l peq">${lancado}</div>
        <div class="fl-d">${destaque}</div>
        <button class="btn peq">Conferir</button></div>`;
  const corpo = `
  <section class="pend-cab"><h1 class="num" style="margin:0">Pendências</h1><span class="muted">Carla Menezes · o que é seu para fazer</span></section>
  <div class="filas">
    <div class="card p fila-n on"><span class="t">A conferir</span><b>7</b><span class="peq muted">a mais antiga: ter, 08/12 às 16:20</span></div>
    <div class="card p fila-n"><span class="t">A faturar</span><b>4</b><span class="peq muted">R$ 6.840,00 conferidos</span></div>
    <div class="card p fila-n"><span class="t">Cobrança vencida</span><b>2</b><span class="peq muted">R$ 1.310,00</span></div>
  </div>
  <section class="card fila" data-fila>
    <div class="fila-t"><h3>A conferir <span class="muted">· 7 OS concluídas</span></h3><span class="peq muted">Mais antigas primeiro</span></div>
    ${linha("OS-2026-0411", "Padaria Pão de Mel", "ter, 08/12 às 16:20", "Bia Reis", "1 material", `<span class="pill atr">Estoque negativo</span>`)}
    ${linha("OS-2026-0415", "Escritório Contábil Moraes", "hoje às 09:10", "Lucas Prado", "Sem material", `<span class="pill at">Não usei material</span>`)}
    ${linha("OS-2026-0409", "Academia Corpo em Forma", "hoje às 10:32", "Rafael Souza", "3 materiais", `<span class="pill neutro">Dentro do previsto</span>`)}
    ${linha("OS-2026-0418", "Clínica Odontológica Sorriso Pleno", "hoje às 11:46", "Rafael Souza", "2 materiais · 1 adicional", `<span class="pill at">Fora do previsto</span>`)}
    ${linha("OS-2026-0420", "Condomínio Edifício Ipê", "hoje às 14:05", "Equipe Norte", "1 adicional", `<span class="pill neutro">Dentro do previsto</span>`)}
    <div class="fila-mais peq muted">e mais 2 · <a href="#">ver todas na lista de OS</a></div>
  </section>`;
  const sino = `
  <div class="sino-pop" data-sino>
    <div class="g">Para você</div>
    <div class="i"><span>A conferir</span><b>7</b></div>
    <div class="i"><span>A faturar</span><b>4</b></div>
    <div class="i"><span>Cobrança vencida</span><b>2</b></div>
    <hr><div class="i peq"><a href="#">Ver todas as pendências</a></div>
  </div>`;
  pagina({ arquivo: "fila-a-conferir.html", dir: "a", momento: 3, sino: 13, nota: "Pendências e sino de quem confere e fatura", numero: "", trilhaTopo: "Clima Total › <b>Pendências</b>", corpo, depois: sino });
}

function passos(atual) {
  const nomes = [["Aberta", "pedido registrado"], ["Agendar", "quem e quando"], ["Executar", "visita no local"], ["Conferir", "antes de cobrar"], ["Faturar", "cobrança"]];
  return `<div class="passos">${nomes.map(([n, s], i) => `<div class="${i < atual ? "feito" : i === atual ? "agora" : ""}"><b>${n}</b>${s}</div>`).join("")}</div>`;
}
function abasC(on = 0, conteudo = "") {
  const nomes = ["Atendimento", "Itens e valores", "Materiais", "Documentos", "Conversa e histórico"];
  return `<section class="card" style="margin-top:16px"><div class="abas-c">${nomes.map((n, i) => `<span class="${i === on ? "on" : ""}">${n}</span>`).join("")}</div><div style="padding:14px 20px">${conteudo}</div></section>`;
}
function c(m) {
  const os = m === 4 ? OSG : OSP;
  let estado, area, baixo, atual;
  if (m === 1) {
    atual = 1;
    estado = { frase: `<span class="ponto" style="background:var(--prev)"></span> Aberta há 2 h`, sub: "prazo sex, 11/12", etapa: 0 };
    area = `<h2>Agendar a visita</h2><p class="muted" style="margin:0 0 12px">${OSP.pedido}</p>
      <div class="agendar"><div class="campo"><label>Dia</label><div class="in">qua, 09/12</div></div><div class="campo"><label>Hora</label><div class="in">08:30</div></div><div class="campo"><label>Duração</label><div class="in">2 h</div></div><button class="btn prim grande">Agendar e avisar o cliente</button></div>
      <div class="agenda-mini">
        <div class="h">Quem</div><div class="h">ter 08</div><div class="h">qua 09</div><div class="h so-desk">qui 10</div><div class="h so-desk">sex 11</div><div class="h so-desk">sáb 12</div>
        <div><b>Rafael Souza</b><br><span class="muted">4 vezes aqui</span></div><div><span class="oc">ocupado</span></div><div><span class="livre">08:00 livre</span></div><div class="so-desk"><span class="livre">13:30</span></div><div class="so-desk"><span class="oc">ocupado</span></div><div class="so-desk"></div>
        <div><b>Bia Reis</b></div><div><span class="livre">15:00</span></div><div><span class="oc">ocupado</span></div><div class="so-desk"><span class="livre">08:00</span></div><div class="so-desk"><span class="livre">08:00</span></div><div class="so-desk"></div>
        <div><b>Equipe Norte</b></div><div><span class="oc">PMOC</span></div><div><span class="oc">PMOC</span></div><div class="so-desk"><span class="oc">PMOC</span></div><div class="so-desk"><span class="livre">10:00</span></div><div class="so-desk"></div>
      </div>`;
    baixo = abasC(0, `${eq({ nome: "Consultório 2", sub: "Split hi-wall 12.000 BTU · Midea · QR-0231", chip: CHIP.fazer })}${eq({ nome: "Recepção", sub: "Split piso-teto 36.000 BTU · Carrier · QR-0228", chip: CHIP.fazer })}`);
  } else if (m === 2) {
    atual = 2;
    estado = { frase: `<span class="ponto vivo"></span> Em execução há 1h12`, sub: "", etapa: 2 };
    area = `<h2>Rafael Souza está no Consultório 2</h2><p class="muted" style="margin:0 0 12px">Chegou às 08:42 · cliente avisado · Strada ABC-1D23 · com Lucas Prado</p>
      <div class="decidir" style="margin:0 0 14px"><div class="txt"><b>Decida agora:</b> adicional “troca do capacitor 35 µF”<small>pedido às 09:31 · preço de tabela R$ 180,00 · 2 fotos</small></div><button class="btn ok">Cobrar</button><button class="btn">Não cobrar</button></div>
      <div class="quadro"><div class="col"><h4>Consultório 2 ${CHIP.andamento}</h4><div class="fotos">${fotos(3, ["Antes"])}</div><div class="peq muted" style="margin-top:6px">Checklist 6 de 10 · dreno obstruído</div></div>
      <div class="col"><h4>Recepção ${CHIP.fazer}</h4><div class="peq muted">Ainda não iniciado</div></div>
      <div class="col"><h4>Hoje</h4><div class="hist"><div><small>09:31</small>Pediu adicional</div><div><small>09:05</small>Iniciou o Consultório 2</div><div><small>08:42</small>Chegou</div><div><small>08:05</small>A caminho</div></div></div></div>`;
    baixo = abasC(4, `<div class="msg ele"><small>Rafael Souza · 09:58</small>Dreno entupido de limo. Vou usar 1,5 m de mangueira do carro.</div>`);
  } else if (m === 3) {
    atual = 3;
    estado = { frase: `<span class="ponto" style="background:var(--ok)"></span> Concluída em qua, 09/12`, sub: "", etapa: 3 };
    const c1 = (ok, t, s) => `<div class="c"><span class="st ${ok ? "ok" : "pend"}">${ok ? "✓" : "!"}</span><div class="x">${t}<small>${s}</small></div><span class="seta muted">${ic("dir")}</span></div>`;
    area = `<h2>Conferir e faturar</h2><p class="muted" style="margin:0">Tudo conferido. O faturamento gera a fatura e libera a NFS-e.</p>
      <div class="conferir">
        ${c1(true, "2 de 2 equipamentos feitos, com checklist completo", "Consultório 2 e Recepção · 10 fotos de antes e depois")}
        ${c1(true, "Relato do técnico conferido", "2 textos de Rafael Souza · sem correção")}
        ${c1(true, "Material de campo conferido", "R-410A 0,8 kg · mangueira de dreno 1,5 m")}
        ${c1(true, "Adicional decidido", "troca do capacitor 35 µF · cobrar R$ 180,00")}
        ${c1(true, "Cliente confirmou", "Marina Alves às 11:44, com assinatura · 5 de 5")}
        ${c1(true, "Relatório enviado", "por e-mail às 11:50 · aberto às 12:03")}
      </div>
      <div style="display:flex;gap:12px;align-items:center;margin-top:16px;flex-wrap:wrap"><button class="btn prim grande">${ic("dinheiro")} Faturar R$ 1.180,00</button><span class="campo"><span class="in" style="width:150px">À vista ${ic("baixo")}</span></span><span class="muted peq">serviço 650 · adicional 180 · material 350</span></div>`;
    baixo = abasC(0, `${eq({ nome: "Consultório 2", sub: "Split hi-wall 12.000 BTU · Midea · QR-0231", chip: CHIP.feito, corpo: `<div class="fotos">${fotos(6)}</div><div class="relato">“Dreno obstruído por limo. Desobstruí a linha e limpei a bandeja…”</div>` })}`);
  } else {
    atual = 2;
    estado = { frase: `<span class="ponto vivo"></span> Em execução · visita 2 de 3`, sub: "25 de 42 feitos", etapa: 2 };
    const card = (n, s, ch) => `<div class="eq-mini" style="background:#fff;border-radius:8px;padding:8px 10px;border:1px solid var(--borda);margin-bottom:6px"><span class="n">${n}<small>${s}</small></span>${ch}</div>`;
    area = `<h2>Visitas do PMOC de dezembro</h2><p class="muted" style="margin:0">Equipe Norte · Hospital Regional Vale Verde · 3 visitas · 42 equipamentos</p>
      <div class="quadro">
        <div class="col"><h4>1 · qua 09/12 · Bloco A ${CHIP.feito}</h4>${card("14 equipamentos", "58 fotos", CHIP.feito)}</div>
        <div class="col"><h4>2 · hoje · Bloco B <span class="pill at">11 de 16</span></h4>${card("Fancoil FC-07", "motor queimado", CHIP.parado)}${card("UTI 2", "isolamento", CHIP.atencao)}${card("Posto de enfermagem", "corrente alta", CHIP.atencao)}${card("Sala de laudos", "", CHIP.andamento)}${card("+ 12", "feitos ou a fazer", "")}</div>
        <div class="col"><h4>3 · seg 14/12 · Bloco C <span class="pill ac">Agendada</span></h4>${card("12 equipamentos", "Equipe Norte · 08:00", CHIP.fazer)}</div>
      </div>
      <div class="decidir"><div class="txt"><b>Decida:</b> 2 adicionais pedidos hoje (motor do FC-07, isolamento da UTI 2)<small>R$ 1.770,00 sugeridos</small></div><button class="btn prim">Decidir 2 adicionais</button></div>`;
    baixo = abasC(0, `<div class="peq muted">Lista completa dos 42 equipamentos por bloco, com filtro e pesquisa (como na direção A).</div>`);
  }
  const corpo = cabecalho({ os, prioridade: m === 4 ? "" : "Alta", frase: estado.frase, sub: estado.sub, etapa: estado.etapa, rotEtapa: "", prox: "", conversa: 0 })
    .replace(/<span class="trilha5"[\s\S]*?<\/span><span class="rot so-desk"><\/span>/, "") + `
  <section class="card mesa">${passos(atual)}<div class="area">${area}</div></section>
  <div class="grade-a"><div class="coluna">${baixo}</div><aside class="lateral depois" style="margin-top:16px">${m === 4 ? ficha([["Contrato", `<a href="#">CT-0032</a>`], ["PMOC", `<a href="#">PMOC Vale Verde 2026</a>`], ["Local", OSG.endereco], ["Prazo", "sex, 18/12"]]) : fichaPequena()}</aside></div>`;
  pagina({ arquivo: `c-${m}.html`, dir: "c", momento: m, numero: os.numero, corpo });
}

// ================================================================= índice
function indice() {
  const linha = (arq, o) => `<tr><td><a href="${arq}">${arq}</a></td><td>${o}</td><td><a href="../prints/${arq.replace(".html", "-1366.png")}">1366</a> · <a href="../prints/${arq.replace(".html", "-390.png")}">390</a></td></tr>`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rascunhos · redesenho da OS</title><link rel="stylesheet" href="estilo.css"></head>
<body><div class="indice">
<h1>Redesenho da tela da OS · rascunhos</h1>
<p class="muted">HTML estático com dados de exemplo. Não é o produto: serve para comparar as direções. Abra cada página no navegador; a barra escura no topo troca de direção e de momento. Em 390 px de largura a mesma página vira a versão de celular.</p>
<p>Leitura recomendada: <a href="../proposta.md">proposta.md</a> e <a href="../diagnostico.md">diagnostico.md</a>.</p>
${Object.entries(DIRECOES).map(([d, nome]) => `<div class="dir"><h2>Direção ${nome}${d === "a" ? ' <span class="pill ok">recomendada</span>' : ""}</h2><table><thead><tr><th>Página</th><th>Momento</th><th>Prints</th></tr></thead><tbody>
${Object.entries(MOMENTOS).map(([m, nome]) => linha(`${d}-${m}.html`, nome)).join("")}
${d === "a" ? [linha("a-2-mais-acoes.html", "Em execução · menu Mais aberto"), linha("a-3-conversa.html", "Concluída · gaveta Conversa e histórico"), linha("a-3-itens-abertos.html", "Concluída · seção Itens e valores aberta"), linha("a-3-sem-financeiro.html", "Concluída · pessoa sem permissão de ver o financeiro"), linha("a-3-encarregado.html", "Concluída, a conferir · vista pela encarregada (opera)"), linha("a-3-auxiliar.html", "Concluída, a conferir · vista pela auxiliar (confere e fatura)"), linha("a-3-auxiliar-conferir.html", "Concluída, a conferir · painel Conferir aberto"), linha("fila-a-conferir.html", "Pendências e sino: as filas A conferir e A faturar")].join("") : ""}
</tbody></table></div>`).join("")}
</div></body></html>`;
  writeFileSync(join(SAIDA, "index.html"), html);
}

a1(); a2(); a2({ menuAberto: true }); a3(); a3({ conversa: true }); a3({ semFinanceiro: true }); a3({ itensAbertos: true }); a3Encarregado(); a3Auxiliar(); a3Auxiliar({ conferindo: true }); filaConferir(); a4();
[1, 2, 3, 4].forEach(b); [1, 2, 3, 4].forEach(c);
indice();
console.log("rascunhos gerados em", SAIDA);
