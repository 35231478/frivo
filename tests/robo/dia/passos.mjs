// ROBÔ — UM DIA INTEIRO: os passos do técnico no app, como ele faz: um toque por vez, sem atalho pela API.
import { fileURLToPath } from "node:url";
import path from "node:path";

export const FOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), "foto.jpg");
const MEDICOES = ["118", "310", "6,2", "0,8", "12", "24"];
const visivel = async (l) => (await l.count()) > 0 && await l.first().isVisible().catch(() => false);
const folha = (cel) => cel.page.getByRole("dialog").last();

/** Um toque de verdade; com algo por cima (aviso passando), espera e tenta de novo. */
export async function tocar(cel, alvo, espera = 500) {
  const l = typeof alvo === "string" ? cel.page.locator(alvo).first() : alvo.first();
  try { await l.click({ timeout: 5000 }); } catch { await cel.esperar(1200); await l.click({ timeout: 5000 }); }
  await cel.esperar(espera);
}
const botao = (cel, nome) => cel.page.getByRole("button", { name: nome });
export async function ate(cond, ms = 8000, passo = 150) { const fim = Date.now() + ms; while (Date.now() < fim) { if (await cond()) return true; await new Promise((r) => setTimeout(r, passo)); } return false; }

/* ── câmera ── */
/** Com a câmera aberta: tira a foto (Android: a do app; iPhone simulado, sem câmera: a do celular). */
async function disparar(cel, arquivo = FOTO) {
  const f = folha(cel).getByRole("button", { name: /^Fotografar/ });
  await ate(async () => (await f.count()) && await f.isEnabled(), 3500);
  if (await f.count() && await f.isEnabled()) { await f.click(); await cel.esperar(900); return; }
  const [fc] = await Promise.all([cel.page.waitForEvent("filechooser"), folha(cel).getByRole("button", { name: "Usar câmera do celular" }).click()]);
  await fc.setFiles(arquivo); await cel.esperar(1300);
}
async function fecharCamera(cel) {
  for (let i = 0; i < 3; i++) { const p = folha(cel).getByRole("button", { name: /^Pronto/ }); if (!(await visivel(p))) return; await tocar(cel, p, 700); }
}
const cameraAberta = async (cel) => /^Câmera/.test((await folha(cel).count()) ? (await folha(cel).getAttribute("aria-label")) ?? "" : "");
/** A câmera aberta passa sozinha de uma foto pedida para a outra e fecha na última. */
const sequencia = (cel) => naFoto(cel, () => sequenciaAgora(cel));
async function sequenciaAgora(cel) {
  for (let j = 0; j < 8 && (await cameraAberta(cel)); j++) {
    const titulo = await folha(cel).getAttribute("aria-label");
    if (/fotos? (antes|depois)$/i.test(titulo)) break;
    await disparar(cel);
    if ((await cameraAberta(cel)) && (await folha(cel).getAttribute("aria-label")) === titulo) break;
  }
  await fecharCamera(cel);
}
export async function abrirCamera(cel, alvo, arquivo = FOTO) {
  const espera = cel.page.waitForEvent("filechooser", { timeout: 1800 }).catch(() => null);
  await tocar(cel, alvo, 0);
  const fc = await espera;
  if (fc) { await fc.setFiles(arquivo); await cel.esperar(1300); return false; }
  return true;
}
/** Os toques daqui são de foto (no iPhone o botão da tela chama a câmera do celular, com outro nome) */
const naFoto = async (cel, fazer) => { cel.naFoto = true; try { return await fazer(); } finally { cel.naFoto = false; } };
export const fotografar = (cel, alvo, o) => naFoto(cel, () => fotografarAgora(cel, alvo, o));
async function fotografarAgora(cel, alvo, { quantas = 1, semFechar = false } = {}) {
  if (!(await abrirCamera(cel, alvo))) return;
  for (let i = 0; i < quantas; i++) await disparar(cel);
  if (!semFechar) await fecharCamera(cel);
}

/* ── a OS ── */
/** Abre a OS pelo Meu dia (Continuar, Retomar ou o cartão da lista) */
export async function abrirOs(cel, os) {
  const { page } = cel;
  await irAoDia(cel);
  await ate(async () => (await page.locator(`[data-cartao="${os.a2 ?? os.a}"]`).count()) > 0, 10_000);
  if (new URL(page.url()).searchParams.get("a") === os.a) return;
  const cartao = page.locator(`[data-cartao="${os.a2 ?? os.a}"]`).first();
  const continuar = cartao.getByRole("button", { name: /^(Continuar|Retomar)/ });
  if (await visivel(continuar)) await tocar(cel, continuar, 1200);
  else await tocar(cel, cartao.locator("[data-corpo-cartao], a, button").first(), 1000);
  await ate(async () => /ver=os/.test(page.url()), 6000);
}
/** "Cheguei": pela pergunta do local ou pelo cartão da próxima; a OS já aberta por um colega só se continua. */
export async function chegar(cel, os, { pausarOutra = null, texto = "" } = {}) {
  const { page } = cel;
  await irAoDia(cel);
  if (!(await ate(async () => (await cel.texto()).includes(os.numero), 10_000))) throw new Error(`${os.numero} não está no Meu dia`);
  const pergunta = page.getByRole("dialog").filter({ hasText: "Chegou em" }).getByRole("button", { name: "Cheguei" });
  await ate(async () => visivel(pergunta), 1200);
  const destaque = page.locator(`[data-cartao="${os.a2 ?? os.a}"]`).locator("[data-cheguei]:visible");
  if (await visivel(pergunta)) await tocar(cel, pergunta, 900);
  else if (await visivel(destaque)) await tocar(cel, destaque, 900);
  else {
    await abrirOs(cel, os);
    const c = page.locator("[data-cheguei]:visible").or(botao(cel, /^Cheguei/));
    if (await visivel(c)) await tocar(cel, c, 900);
  }
  // as perguntas que o app pode fazer, na ordem em que aparecem: longe do endereço e outra OS em andamento
  for (let i = 0; i < 4; i++) {
    const longe = botao(cel, "Registrar chegada"), outra = botao(cel, "Pausar e iniciar");
    if (await visivel(longe)) await tocar(cel, longe, 900);
    else if (await visivel(outra)) {
      if (!pausarOutra) throw new Error("o app pediu para pausar outra OS em andamento");
      await tocar(cel, outra, 700); await escolherMotivo(cel, pausarOutra, texto);
    } else break;
  }
  await ate(async () => /ver=os/.test(page.url()), 6000);
  const a = new URL(page.url()).searchParams.get("a");
  if (a !== os.a && a !== os.a2) throw new Error(`abriu outra atividade (${a}) no lugar da ${os.numero}`);
  if (!(await ate(async () => !(await visivel(page.locator("[data-cheguei]:visible"))), 3000))) throw new Error(`a chegada na ${os.numero} não valeu`);
}
export async function irAoDia(cel) {
  const { page } = cel;
  if (/ver=/.test(page.url()) || !/\/tecnico$/.test(page.url().split("?")[0])) await tocar(cel, page.getByRole("navigation").getByRole("button", { name: /Meu dia/ }).or(page.getByRole("navigation").getByRole("link", { name: /Meu dia/ })), 900);
}
const aba = async (cel, nome) => { const a = cel.page.getByRole("tab", { name: nome }); if (await visivel(a) && (await a.first().getAttribute("aria-selected")) !== "true") await tocar(cel, a, 350); };
const falta = async (cel) => (await cel.page.locator("main").first().innerText()).match(/Faltam? \d+/)?.[0] ?? null;

/** Um equipamento inteiro: antes, checklist, medições, depois e as fotos pedidas. */
export async function equipamento(cel, { medir = true, pedidas = true, semDepois = false } = {}) {
  const { page } = cel;
  if (!(await visivel(botao(cel, "Excluir foto 1")))) {
    const antes = botao(cel, /^(Câmera: fotos antes|Antes)$/);
    if (await visivel(antes)) await fotografar(cel, antes);
  }
  const iniciar = botao(cel, /^Iniciar (limpeza|atendimento|serviço)/);
  if (await visivel(iniciar)) await tocar(cel, iniciar, 700);
  await aba(cel, "Checklist e medições");
  const normal = botao(cel, /^Tudo normal/);
  if (await visivel(normal)) {
    await tocar(cel, normal, 200);
    // o app abre sozinho a câmera das fotos pedidas no checklist
    if (await ate(() => cameraAberta(cel), 1500)) { if (pedidas) await sequencia(cel); else await tocar(cel, folha(cel).getByRole("button", { name: "Fechar a câmera" })); }
  }
  if (medir) {
    const secao = page.locator("[data-abrir-secao=medicoes][aria-expanded=false]");
    if (await visivel(secao)) await tocar(cel, secao, 300);
    const campos = page.locator("main input[inputmode=decimal]:visible");
    // um toque no primeiro campo; a tecla "próximo" do teclado leva aos outros
    const n = await campos.count();
    for (let i = 0; i < n; i++) if (!(await campos.nth(i).inputValue())) {
      if (!(await campos.nth(i).evaluate((e) => e === document.activeElement))) await tocar(cel, campos.nth(i), 30);
      await page.keyboard.type(MEDICOES[i % 6]); await page.keyboard.press("Enter"); await cel.esperar(120);
    }
  }
  if (!semDepois) {
    const depois = botao(cel, /^(Câmera: fotos depois|Depois)$/);
    if (await visivel(depois)) await fotografar(cel, depois);
  }
  if (pedidas) for (let k = 0; k < 4; k++) {
    await aba(cel, "Checklist e medições");
    const p = botao(cel, /Foto \(pedida\)/);
    if (!(await visivel(p))) break;
    if (await abrirCamera(cel, p)) await sequencia(cel);
  }
  // tipo de OS sem checklist (vistoria): a situação é o que falta, com a sugestão em um toque
  const normalSit = botao(cel, /^Normal, sugestão/);
  if ((await falta(cel)) && (await visivel(normalSit))) await tocar(cel, normalSit, 600);
  return falta(cel);
}

/** Do equipamento de volta à OS */
export async function voltarAOs(cel) {
  const b = botao(cel, "Voltar para a atividade");
  if (await visivel(b)) return tocar(cel, b, 900);
  if (/[&?]e=/.test(cel.page.url())) await tocar(cel, botao(cel, "Voltar para Equipamentos da OS"), 900);
}
export const naFolha = async (cel) => ((await folha(cel).count()) ? folha(cel).innerText() : "");

/**
 * Concluir: materiais (`usado`: quantos do estoque do veículo pôr na lista; sem isso, o previsto ou "Não usei
 * material") e o resumo que o app escreve. Devolve o que a folha avisou.
 */
export async function concluir(cel, { usado = 0, foto = null } = {}) {
  const { page } = cel;
  await voltarAOs(cel);
  const direto = botao(cel, /^Concluir atividade$/);
  await tocar(cel, direto.last(), 1000);
  const avisos = [];
  for (let i = 0; i < 3 && /Antes de concluir/.test(await naFolha(cel)); i++) {
    avisos.push((await naFolha(cel)).replace(/\s+/g, " ").slice(0, 160));
    const seguir = folha(cel).getByRole("button", { name: /^(Continuar|Concluir mesmo assim|Marcar)|Confirmar materiais|Materiais/ });
    if (!(await visivel(seguir))) break;
    await tocar(cel, seguir, 700);
  }
  if (usado) await acrescentarMaterial(cel, usado);
  const previsto = page.locator("[data-lancar-material-padrao]:visible, [data-confirmar-previsto]:visible");
  const nao = page.locator("[data-nao-usei-material]:visible");
  if (await visivel(previsto)) await tocar(cel, previsto, 700);
  else if (!usado && await visivel(nao)) await tocar(cel, nao, 700);
  if (foto) await cel.print(foto);
  await tocar(cel, "[data-confirmar-conclusao]", 900);
  const mesmo = page.locator("[data-concluir-menos]");
  if (await visivel(mesmo)) { avisos.push("Concluir com menos equipamentos?"); await tocar(cel, mesmo, 900); }
  await ate(async () => /Conclu[ií]da às|Confirmação do cliente/.test(await cel.texto()), 6000);
  return avisos;
}
export async function acrescentarMaterial(cel, quantos = 1, procurar = "capacitor") {
  const { page } = cel;
  await tocar(cel, page.locator("[data-buscar-material]:visible, [data-acrescentar-material] button:visible"), 900);
  const lista = page.locator("[data-resultados-material] [data-produto]:visible");
  if (!(await visivel(lista))) { await page.keyboard.type(procurar); await cel.esperar(300); } // sem contagem do veículo, a lista começa vazia: digita
  await tocar(cel, lista, 700);
  for (let i = 1; i < quantos; i++) await tocar(cel, page.locator("[data-mais-material]:visible").last(), 120);
}
/** O cliente assina no celular do técnico */
export async function assinar(cel, { estrelas = 5 } = {}) {
  const { page } = cel;
  await tocar(cel, "[data-aceite-assinar]", 900);
  const usar = page.locator("[data-usar-sugestao-nome]");
  if (await visivel(usar)) await tocar(cel, usar, 250);
  else if (!(await page.getByLabel("Nome de quem recebeu o serviço").inputValue())) { await tocar(cel, page.getByLabel("Nome de quem recebeu o serviço"), 50); await page.keyboard.type("Teresa Lima"); }
  const q = page.getByLabel("Quadro de assinatura"); await q.scrollIntoViewIfNeeded(); const c = await q.boundingBox();
  await page.mouse.move(c.x + 40, c.y + c.height / 2); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(c.x + 40 + i * 16, c.y + c.height / 2 + (i % 2 ? -22 : 22));
  await page.mouse.up(); await cel.esperar(250);
  if (estrelas) { const e = folha(cel).getByRole("radio").or(folha(cel).getByRole("button", { name: new RegExp(`^${estrelas} (de 5|estrelas)`) })); if (await e.count() >= 1) await tocar(cel, (await e.count()) >= estrelas ? e.nth(estrelas - 1) : e, 200).catch(() => {}); }
  await tocar(cel, "[data-confirmar-aceite]", 1500);
  return ate(async () => !(await page.locator("[data-assinatura-cliente]").count()), 5000);
}
export async function pausar(cel, motivo, observacao = "") {
  const { page } = cel;
  await voltarAOs(cel);
  await tocar(cel, botao(cel, /^(Mais|Mais opções.*)$/), 600);
  await tocar(cel, page.locator("[data-pausar]"), 600);
  await escolherMotivo(cel, motivo, observacao);
}
async function escolherMotivo(cel, motivo, observacao) {
  await tocar(cel, cel.page.locator(`[data-motivo-pausa="${motivo}"]`), 250);
  if (observacao) { await tocar(cel, "[data-observacao-pausar]", 50); await cel.page.keyboard.type(observacao); }
  await tocar(cel, folha(cel).getByRole("button", { name: /^Pausar/ }), 1200);
}
/** O cliente não quer assinar: o que o app oferece para registrar isso */
export async function recusarAssinatura(cel, motivo) {
  const b = cel.page.locator("[data-aceite-recusou]:visible");
  if (!(await visivel(b))) throw new Error("o app não tem como registrar que o cliente recusou a assinatura");
  await tocar(cel, b, 600);
  await tocar(cel, folha(cel).locator("textarea"), 50); await cel.page.keyboard.type(motivo);
  await tocar(cel, "[data-confirmar-recusa]", 1200);
}
export async function retomar(cel) { const b = botao(cel, "Retomar"); if (await visivel(b)) await tocar(cel, b, 1000); }
export async function encerrarSemConcluir(cel, recado = "") {
  await tocar(cel, "[data-encerrar-nao-concluida]", 700);
  if (recado) { await tocar(cel, folha(cel).locator("textarea"), 50); await cel.page.keyboard.type(recado); }
  await tocar(cel, "[data-confirmar-encerrar]", 1200);
}
/** Lançar despesa da OS com a foto do cupom */
export async function despesa(cel, valor, categoria = 0) {
  const { page } = cel;
  await voltarAOs(cel);
  const lancar = page.locator("[data-lancar-despesa]:visible");
  if (!(await visivel(lancar))) await tocar(cel, botao(cel, /^(Mais|Mais opções.*)$/), 600);
  await tocar(cel, lancar, 900);
  await tocar(cel, page.locator("[data-modal-despesa] [data-categoria]").nth(categoria), 200);
  await tocar(cel, page.locator("[data-valor-despesa-campo] input, input[data-valor-despesa-campo]"), 50); await page.keyboard.type(valor);
  const forma = page.locator("[data-modal-despesa] [data-pagamento]"); if (await visivel(forma)) await tocar(cel, forma, 200);
  await fotografar(cel, page.locator("[data-modal-despesa]").getByRole("button", { name: /foto|câmera|cupom/i }), { semFechar: false });
  await tocar(cel, "[data-salvar-despesa]", 1200);
}
/** Abre o equipamento n da OS pela lista */
export async function abrirEquipamento(cel, id) { await voltarAOs(cel); await tocar(cel, `[data-equip-linha="${id}"]`, 900); }
export async function proximo(cel) { const p = botao(cel, /^(Próximo equipamento|Equipamento seguinte)/); if (!(await visivel(p))) return false; await tocar(cel, p.last(), 1100); return true; }
/** O que o app pede antes do 1º serviço: o checklist do veículo e o primeiro acesso (já feitos, não aparecem) */
export async function abrirODia(cel) {
  const { page } = cel, main = page.locator("main");
  await ate(async () => /Enviar checklist|Primeiro acesso/.test(await cel.texto()), 3500); // o guia chega um instante depois da lista
  if (await visivel(botao(cel, "Enviar checklist"))) {
    for (let i = 0, ok = botao(cel, /^OK$/); i < await ok.count(); i++) await tocar(cel, ok.nth(i), 80);
    await tocar(cel, botao(cel, "Enviar checklist"), 1500);
  }
  for (let i = 0; i < 25 && /Primeiro acesso/.test(await cel.texto()); i++) {
    const caixa = main.locator("input[type=checkbox]"), assinar = botao(cel, "Salvar assinatura");
    if (await visivel(assinar)) { const q = await page.locator("canvas").first().boundingBox(); await page.mouse.move(q.x + 40, q.y + q.height / 2); await page.mouse.down(); for (let k = 1; k <= 12; k++) await page.mouse.move(q.x + 40 + k * 14, q.y + q.height / 2 + (k % 2 ? -18 : 18)); await page.mouse.up(); await tocar(cel, assinar, 1000); continue; }
    if (await caixa.count() && await visivel(botao(cel, "Confirmar"))) { await caixa.first().click(); await tocar(cel, botao(cel, "Confirmar"), 1000); continue; }
    let andou = false;
    for (const nome of ["Está tudo certo", /^Fazer quando tiver sinal/, "Agora não", /^(Continuar|Avançar|Concluir|Permitir|Ativar|Confirmar|Começar)/]) if (await visivel(botao(cel, nome))) { await tocar(cel, botao(cel, nome), 800); andou = true; break; }
    if (!andou) await cel.esperar(700); // a etapa ainda carregando
  }
}
