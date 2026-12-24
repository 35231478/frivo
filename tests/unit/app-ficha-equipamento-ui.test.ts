// @vitest-environment happy-dom
/**
 * Item 7 (2ª rodada, A14+A32) — a FICHA do equipamento no app, num DOM de verdade, com o banco do aparelho de verdade
 * (IndexedDB via fake-indexeddb) e o motor de sincronização real: tudo abre SEM SINAL (o retrato da OS do dia), o
 * histórico respeita a permissão, os valores respeitam "Esconder valores", e as ações só com a OS aberta para gravar.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { partesBR } from "@/lib/fuso";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { dataCurtaFicha, type FichaRetrato } from "@/lib/tecnico/ficha-equipamento";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const imagem = vi.hoisted(() => ({
  reduzir: vi.fn(async (f: File, _lado: number, _q: number) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
}));
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: imagem.reduzir,
  aplicarMarcaDagua: vi.fn(async (d: string) => d),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h } = await import("react");
  return { ScannerQR: ({ titulo }: { titulo?: string }) => h("div", { "data-scanner-falso-caixa": "", "data-titulo": titulo ?? "" }) };
});

/* ───────── dados ───────── */
const ANO = partesBR().ano; // o ano de Brasília, como a tela (das 21h à meia-noite de 31/12 o do servidor já virou)
const item = (id: string, texto: string, extra: Record<string, unknown> = {}) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null, ...extra });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string, extra: Record<string, unknown> = {}) => ({
  id, titulo, descricao: titulo, fabricante: "Marca Fria MF-12", tag: "AC-01", numeroSerie: "SER-A", local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", garantiaAte: null, ...extra,
});
const atendimento = (n: number) => ({
  chave: `at-${n}`, data: `${ANO - 1}-0${n}-10T13:00:00.000Z`, titulo: "Preventiva", tipoServico: "Preventiva mensal", tecnico: "Técnico Exemplo", status: "CONCLUIDA",
  checklist: { ok: 10, atencao: 0, naoSeAplica: 0, itensAtencao: [] }, medicoes: [], observacao: null, resumo: null, adicionais: [], fotos: 0, osNumero: `OS-00${n}`,
});
const FICHA: FichaRetrato = {
  foto: "/api/tecnico/equipamentos/eqA/foto?f=abc",
  tecnicos: { fluido: "R-410A", tensao: "220 V", potencia: null, fase: "Monofásico", corrente: "5", anoFabricacao: "2017", dataFabricacao: null, dataInstalacao: null },
  historico: true,
  pmoc: { nome: "Plano exemplo", ate: `${ANO + 1}-12-31T00:00:00.000Z` },
  pendencias: [{ id: "oc1", tipo: "PARADO", descricao: "Compressor não parte", data: `${ANO}-01-05T13:00:00.000Z`, gravidade: "ALTA" }, { id: "oc2", tipo: null, descricao: "Filtro fora do padrão", data: `${ANO}-01-04T13:00:00.000Z`, gravidade: "MEDIA" }],
  atendimentos: [atendimento(3), atendimento(2), atendimento(1)],
  medicoes: [{ itemId: "iM", texto: "Pressão de sucção", valor: 132.5, unidade: "psi", data: `${ANO}-01-03T13:00:00.000Z` }],
  pecas: [{ chave: "p1", descricao: "Capacitor 35 µF", quantidade: 1, unidade: "un", data: `${ANO}-01-03T13:00:00.000Z`, osNumero: "OS-0002", valor: 85 }],
};
const COND = { ...info("cond1", "Condensadora VRF", { local: "Telhado", ambiente: "Telhado", marca: "Marca Fria", modelo: null, numeroSerie: "CS-9", tag: null, tipoChave: "CONDENSADORA" }), tipoEquipamentoId: "te1", qr: null };

let ajustar: (r: any) => any = (r) => r;
function retrato(atividadeId = "aA"): RetratoAtividade {
  return ajustar({
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 100", rota: null, descricao: "Preventiva mensal", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{
        vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"),
        itens: [item("i1", "Limpeza dos filtros"), item("iM", "Pressão de sucção", { tipoResposta: "MEDICAO", unidade: "psi", ordem: 2 })],
        respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false,
      }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [{ ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-eqA", codigo: "QR-1" } }, COND],
    checklistsPorTipo: { te1: [item("i1", "Limpeza dos filtros")] },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    modulos: { equipamentos: true, qrcodes: true },
    fichas: { eqA: FICHA },
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}
const comEquip = (extra: Record<string, unknown>) => (r: any) => ({ ...r, execucao: { ...r.execucao, equipamentos: r.execucao.equipamentos.map((q: any) => ({ ...q, equipamento: { ...q.equipamento, ...extra } })) } });
const comFicha = (extra: Partial<FichaRetrato>) => (r: any) => ({ ...r, fichas: { eqA: { ...FICHA, ...extra } } });

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
let pedidos: { url: string; metodo: string }[] = [];
let config: ConfigApp = CONFIG_APP_PADRAO;
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  // a 1ª abertura da OS vai como "visualizada" (parte 14; teste próprio em app-tecnico-ui): não é a ficha pedindo nada
  const soVisualizada = url === "/api/tecnico/sync" && JSON.parse(String(init?.body)).operacoes.every((o: any) => o.tipo === "visualizada");
  if (!soVisualizada) pedidos.push({ url, metodo: String(init?.method ?? "GET") });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes.filter((o: any) => o.tipo !== "visualizada")); // a 1ª abertura (parte 14): teste próprio
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; pedidos = []; ajustar = (r) => r; config = CONFIG_APP_PADRAO; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uF");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uF", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", empresaNome: "Empresa Exemplo", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function fotografar(input: Element | null, nome: string) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified: Date.now() })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const linhas = (sel: string) => $$(`${sel} [data-ficha-linha]`).map((l) => [l.getAttribute("data-ficha-linha"), texto(l.querySelector("dd"))]);

/** Abre o equipamento (a OS já baixada com sinal), corta o sinal e abre a ficha pelo nome */
async function abrirFicha(semSinal = true, usuario: Partial<typeof USUARIO> = {}) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  online = true; // a OS baixa com sinal (o retrato de agora)
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: { ...USUARIO, ...usuario }, config, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId: "eqA" }) })); });
  await esperarAte(() => !!$("[data-abrir-ficha]"), "equipamento aberto");
  await esperar();
  if (semSinal) online = false;
  await clicar($("[data-abrir-ficha]"));
  await esperarAte(() => !!$('[data-ficha-leitura="eqA"]'), "ficha aberta");
}

describe("a ficha completa, sem sinal (o retrato da OS do dia)", () => {
  it("foto no topo, a sala em destaque, os selos, as pendências, os 3 últimos atendimentos, as medições e as peças", async () => {
    await abrirFicha();
    expect($<HTMLImageElement>("[data-ficha-foto] img")!.getAttribute("src")).toBe("/api/tecnico/equipamentos/eqA/foto?f=abc");
    expect(texto($("[data-ficha-sala]"))).toBe("Sala 1");
    expect(texto($("[data-ficha-ident]"))).toContain("QR-1");
    expect(texto($('[data-selo="pmoc"]'))).toBe(`PMOC até 31/12/${ANO + 1}`);
    expect(texto($('[data-selo="idade"]'))).toBe(`Idade ${ANO - 2017} anos`);
    expect($$("[data-ficha-pendencia]").map((p) => p.getAttribute("data-ficha-pendencia"))).toEqual(["PARADO", "PMOC"]);
    expect(texto($('[data-ficha-pendencia="PARADO"]'))).toContain("Parado");
    expect($('[data-ficha-pendencia="PARADO"] span')!.className).toContain("text-atrasado-texto"); // vermelho só para o parado
    expect(texto($("[data-ficha-pendencias] [data-contagem]"))).toBe("2");
    expect($$("[data-ficha-atendimentos] [data-atendimento]")).toHaveLength(3);
    expect([...$('[data-ficha-medicao="iM"]')!.querySelectorAll("span span, li > span:first-child")].map((s) => texto(s))).toEqual(["Pressão de sucção", "132,5 psi", dataCurtaFicha(FICHA.medicoes[0].data)]);
    expect(texto($("[data-ficha-peca]"))).toContain("Capacitor 35 µF");
    // nada foi pedido ao servidor com a ficha aberta (sem sinal: só o que está no aparelho)
    expect(pedidos.filter((p) => p.metodo !== "GET")).toEqual([]);
    expect($('[data-ficha-leitura="eqA"]')!.querySelectorAll("input, select, textarea")).toHaveLength(0);
  });

  it("dados técnicos com o vazio como 'falta'; a garantia virou selo", async () => {
    ajustar = comEquip({ garantiaAte: `${ANO + 2}-01-01T00:00:00.000Z` });
    await abrirFicha();
    const l = Object.fromEntries(linhas("[data-ficha-tecnicos]"));
    // g3-33: só as preenchidas e, no fim, UMA linha com o que falta
    expect(l).toMatchObject({ fluido: "R-410A", tensao: "220 V", fase: "Monofásico", corrente: "5 A", fabricacao: "2017", serie: "SER-A", falta: "potência, instalação" });
    expect([l.potencia, l.instalacao]).toEqual([undefined, undefined]);
    expect(linhas("[data-ficha-tecnicos]").at(-1)![0]).toBe("falta");
    expect($('[data-ficha-tecnicos] [data-ficha-linha="falta"]')!.getAttribute("data-faltam")).toBe("potencia instalacao");
    expect(l.garantia).toBeUndefined();
    expect($("[data-ficha-selos] [data-garantia]")).toBeTruthy();
    // a série está preenchida: sem "Ler etiqueta"
    expect($("[data-ficha-ler-etiqueta]")).toBeNull();
  });

  it("série que falta: 'Ler etiqueta' abre o leitor único; com a OS concluída (só leitura), não aparece", async () => {
    ajustar = comEquip({ numeroSerie: null });
    await abrirFicha();
    expect(Object.fromEntries(linhas("[data-ficha-tecnicos]")).serie).toBeUndefined();
    expect(Object.fromEntries(linhas("[data-ficha-tecnicos]")).falta).toMatch(/^nº de série(, |$)/);
    await clicar($("[data-ficha-ler-etiqueta]"));
    expect($("[data-scanner-falso-caixa]")).toBeTruthy();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    ajustar = (r) => comEquip({ numeroSerie: null })({ ...r, execucao: { ...r.execucao, bloqueada: true } });
    await abrirFicha(false);
    expect($("[data-ficha-ler-etiqueta]")).toBeNull();
    expect($("[data-ficha-sem-foto] button")).toBeNull();
  });

  it("o bloco Unidade externa completo e o rodapé 'Unidade externa' abre a ficha da condensadora (o voltar volta)", async () => {
    ajustar = comEquip({ externa: null, ligadaAId: "cond1" });
    await abrirFicha();
    // Item 12 (A31): a capacidade da condensadora ligada também aparece (quando o cadastro tem)
    expect(linhas("[data-ficha-externa]")).toEqual([["ligadaA", "Condensadora VRF, Telhado"], ["ligada-marca", "Marca Fria"], ["ligada-modelo", "falta"], ["ligada-serie", "CS-9"], ["ligada-capacidade", "12.000 BTU/h"]]);
    await clicar($("[data-ficha-abrir-externa]"));
    expect($('[data-ficha-leitura="cond1"]')).toBeTruthy();
    expect(texto($("[data-ficha-sala]"))).toBe("Telhado");
    // g3-32: a condensadora É a unidade externa: a seção mostra as evaporadoras ligadas a ela
    expect(texto($("[data-ficha-externa] h3"))).toBe("Evaporadoras ligadas");
    expect($("[data-ficha-sem-externa]")).toBeNull();
    expect($$("[data-ficha-evaporadora]").map((l) => l.getAttribute("data-ficha-evaporadora"))).toEqual(["eqA"]);
    expect(texto($('[data-ficha-evaporadora="eqA"] p'))).toBe("Sala 1");
    await clicar($("[data-voltar-tela-interna]"));
    expect($('[data-ficha-leitura="eqA"]')).toBeTruthy();
    // sem a condensadora no aparelho: o bloco diz que existe e o botão não aparece
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    ajustar = (r) => comEquip({ externa: { marca: "Marca Fria", modelo: "EXT-1", numeroSerie: null, local: "Fachada" } })({ ...r, equipamentosUnidade: r.equipamentosUnidade.filter((u: any) => u.id !== "cond1") });
    await abrirFicha(false);
    expect(linhas("[data-ficha-externa]")).toEqual([["externa", "Marca Fria EXT-1, Fachada"], ["externa-serie", "falta"]]);
    expect($("[data-ficha-abrir-externa]")).toBeNull();
  });

  it("rodapé: QR grande (desenhado no aparelho, sem sinal) e Corrigir (a mensagem ao escritório, já começada)", async () => {
    await abrirFicha();
    await clicar($('[data-ficha-qr-grande="qr"]'));
    await esperarAte(() => !!$("[data-qr-svg] svg"), "QR desenhado");
    expect(texto($("[data-qr-codigo]"))).toBe("QR-1");
    await clicar($("[data-modal] [aria-label='Fechar']") ?? $("[data-modal] button"));
    await clicar($("[data-ficha-corrigir]"));
    expect($<HTMLTextAreaElement>("[data-novo-comentario]")!.value).toBe("Corrigir o cadastro de Sala 1 (QR-1): ");
  });

  it("sem QR: o rodapé mostra a TAG grande", async () => {
    ajustar = (r) => ({ ...r, equipamentosUnidade: r.equipamentosUnidade.map((u: any) => ({ ...u, qr: null })) });
    await abrirFicha();
    await clicar($('[data-ficha-qr-grande="tag"]'));
    expect(texto($("[data-tag-grande]"))).toBe("TAG AC-01");
  });
});

describe("a última medição ao lado do campo, ao medir de novo", () => {
  it("o item de medição mostra 'Última 132,5 psi em dd/mm'", async () => {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { VistaOs } = await import("@/components/tecnico/execucao");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId: "eqA" }) })); });
    await esperarAte(() => !!$('[data-etapa="checklist"]'), "equipamento aberto");
    await clicar($('[data-etapa="checklist"]'));
    expect(texto($('[data-item="iM"] [data-ultima-medicao]'))).toBe(`Última 132,5 psi em ${dataCurtaFicha(FICHA.medicoes[0].data)}`);
    expect($('[data-item="i1"] [data-ultima-medicao]')).toBeNull();
  });
});

describe("a foto do cadastro: 'Adicionar foto' quando não há", () => {
  it("sem foto: o ícone e 'Adicionar foto'; a foto entra na fila e aparece na hora (sem sinal)", async () => {
    ajustar = comFicha({ foto: null });
    await abrirFicha();
    expect(texto($("[data-ficha-sem-foto]"))).toContain("Sem foto no cadastro");
    await fotografar($("[data-ficha-sem-foto] [data-foto-input]"), "cadastro.jpg");
    await esperarAte(() => !!$('[data-ficha-foto="aparelho"]'), "foto na tela");
    const fila = (await banco.fila()).filter((o: any) => o.tipo === "fotoCadastroEquipamento");
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ atividadeId: "aA", equipamentoId: "eqA", dados: { dataUrl: "data:image/jpeg;base64,/9j/cadastro.jpg" } });
    expect(texto($("[data-foto-no-aparelho]"))).toBe("No celular, sem envio");
  });

  it("P-06: a foto da ficha segue 'Foto somente pela câmera' — desligada (padrão), galeria; ligada, só a câmera", async () => {
    ajustar = comFicha({ foto: null });
    await abrirFicha();
    expect($("[data-ficha-sem-foto] [data-foto-input]")!.getAttribute("capture")).toBeNull();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    config = { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true };
    await abrirFicha();
    expect($("[data-ficha-sem-foto] [data-foto-input]")!.getAttribute("capture")).toBe("environment");
    expect($("[data-ficha-sem-foto] [data-foto-input]")!.getAttribute("data-somente-camera")).toBe("true");
  });

  it("'Permitir cadastrar equipamento em campo' desligado: sem o botão (só a falta da foto)", async () => {
    config = { ...CONFIG_APP_PADRAO, cadastrarEquipamento: false };
    ajustar = comFicha({ foto: null });
    await abrirFicha();
    expect(texto($("[data-ficha-sem-foto]"))).toBe("Sem foto no cadastro");
    expect($("[data-ficha-sem-foto] button")).toBeNull();
  });
});

describe("multiempresa: permissão e configuração", () => {
  it("sem 'Equipamentos › Visualizar' (historico false): só o cadastro, sem histórico", async () => {
    ajustar = comFicha({ historico: false, pendencias: [], atendimentos: [], medicoes: [], pecas: [], pmoc: null });
    await abrirFicha();
    expect($("[data-ficha-pendencias]")).toBeNull();
    expect($("[data-ficha-atendimentos]")).toBeNull();
    expect($("[data-ficha-tecnicos]")).toBeTruthy();
    expect($("[data-ficha-externa]")).toBeTruthy();
  });

  it("'Esconder valores' ligado (padrão de fábrica): a peça sem valor; desligado: com o valor", async () => {
    await abrirFicha();
    expect($("[data-ficha-peca-valor]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    config = { ...CONFIG_APP_PADRAO, esconderValores: false };
    online = true;
    await abrirFicha();
    expect(texto($("[data-ficha-peca-valor]"))).toMatch(/R\$\s?85,00/);
  });

  it("retrato antigo (sem a ficha): abre com o cadastro, como antes", async () => {
    ajustar = (r) => ({ ...r, fichas: undefined });
    await abrirFicha();
    expect(linhas('[data-ficha-leitura="eqA"]')).toEqual([["tipo", "Split"], ["marca", "Marca Fria"], ["modelo", "MF-12"], ["capacidade", "12.000 BTU/h"], ["serie", "SER-A"], ["tag", "AC-01"], ["qr", "QR-1"], ["ambiente", "Sala 1"], ["unidade", "Matriz"]]);
    // sem a ficha do servidor, o aparelho não sabe se o cadastro tem foto: não afirma "sem foto" e não pede foto nova
    expect(texto($("[data-ficha-sem-foto]"))).toBe("Foto não baixada neste celular");
    expect($("[data-ficha-sem-foto]")?.getAttribute("data-ficha-sem-foto")).toBe("nao-baixada");
    expect($("[data-ficha-sem-foto] button")).toBeNull();
  });

  // Cada perfil no seu dia (24/12): "o que o servidor recusa não aparece". O Auxiliar só consulta a OS (OS › Visualizar)
  it("só consulta OS: a ficha sem o Corrigir e a lista de materiais sem o Adicionar; quem grava segue com os dois", async () => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, materiais: [{ id: "m1", clientId: "m1", descricao: "Fita", quantidade: 1, unidade: "un", equipamentoId: null, meu: true, criadoPor: null }] } });
    for (const grava of [true, false]) {
      await abrirFicha(false, { podeGravar: grava });
      expect(!!$("[data-ficha-corrigir]"), `Corrigir, grava ${grava}`).toBe(grava);
      act(() => root.unmount()); caixa.remove();
      const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
      const { MateriaisUsados } = await import("@/components/tecnico/materiais");
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: { ...USUARIO, podeGravar: grava }, config, motorPronto: motor, children: createElement(MateriaisUsados, { x: retrato().execucao as never, registrar: async () => {} }) })); });
      expect(!!$("[data-novo-material]"), `Adicionar material, grava ${grava}`).toBe(grava);
      expect($<HTMLButtonElement>('[data-material="m1"]')!.disabled).toBe(!grava);
      act(() => root.unmount()); caixa.remove();
    }
    root = undefined as unknown as Root;
  });
});
