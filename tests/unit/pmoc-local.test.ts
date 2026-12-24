// @vitest-environment happy-dom
/**
 * O SEGUNDO ANO DO PLANO, assunto 5 (o fiscal na porta): o documento e o relatório do mês de UM local do plano que cobre
 * vários, e os caminhos até ele (portal, etiqueta do equipamento e escritório). As rotas e a cerca estão em pmoc-local-pg.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { montarDocumento, type DadosDocumento, type EquipamentoDoDocumento } from "@/lib/pmoc-documento";
import { montarRelatorioMensal } from "@/lib/pmoc-relatorio-mensal";
import { localPedido, recortarPorLocal } from "@/lib/pmoc-local";
import { locaisComEquipamento } from "@/lib/pmoc";
import { loginComDestino, destinoSeguroDoPortal } from "@/lib/portal/senha-provisoria";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-11-12T15:00:00.000Z");
const equip = (id: string, u: number, extra: Partial<EquipamentoDoDocumento> = {}): EquipamentoDoDocumento => ({
  id, ativo: true, patrimonio: id.toUpperCase(), nome: `Split ${id}`, marca: "LG", modelo: "S4", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", tipoNome: "Split",
  capacidade: "12000", setor: null, localizacao: `Sala ${id}`, unidadeId: `u${u}`, unidadeNome: `Unidade ${u}`, ...extra,
});
const OCORRENCIA = { data: "2026-10-08", gravidade: "MEDIA", situacao: "ABERTA", resolvidaEm: null, resolucao: null };
/** Três locais: a1 e a2 na 1; b1 (e o b2, retirado) na 2; na 3 só um inativo. A limpeza semestral é só do a1 */
function dados(extra: Partial<DadosDocumento> = {}): DadosDocumento {
  const equipamentos = [equip("a1", 1), equip("a2", 1), equip("b1", 2), equip("c1", 3, { ativo: false })], retirados = [equip("b2", 2, { ativo: false })];
  const item = (id: string, equipamentoId: string | null) => ({ id, ativo: true, tipoEquipamentoId: null, equipamentoId, tipoOsId: id === "iMes" ? "toMes" : "toLimpeza", dataInicio: "2026-09-01", intervaloMeses: id === "iMes" ? 1 : 6, diaExecucao: 10, fimSemana: "MANTER" as const, criadoEm: "2026-08-01T12:00:00.000Z" });
  const os = (n: string, mes: string) => ({ id: `os${n}`, numero: `OS-${n}`, status: "CONCLUIDA", agendadaPara: `${mes}-10`, iniciada: true, concluidaEm: `${mes}-10`, tecnico: "Rafael", feitos: n === "1" ? ["a1", "a2"] : ["b1", "b2"], naoAtendidos: [] });
  return {
    empresa: { nome: "Clima Total", cnpj: null, telefone: null, email: null, site: null, endereco: null, logo: null }, cliente: { nome: "Rede", nomeFantasia: null, cpfCnpj: null },
    unidade: { nome: "Unidade 1", logradouro: "Rua A", numero: "1", cidade: "Goiânia", estado: "GO" },
    locais: [{ id: "u1", nome: "Unidade 1", logradouro: "Rua A", numero: "1", cidade: "Goiânia", estado: "GO" }, { id: "u2", nome: "Unidade 2", logradouro: "Rua B", numero: "2", cidade: "Goiânia", estado: "GO" }],
    pmoc: { nome: "PMOC 2026", descricao: null, status: "PUBLICADO", ativo: true, dataInicio: "2026-09-01", dataExpiracao: "2026-12-31", rtNome: "Paula", rtCrea: "GO-1", artNumero: "A-1", artArquivo: null },
    equipamentos, retirados, atividades: [], textoPadrao: null, geradoEm: AGORA,
    itens: [{ id: "iMes", tipoOsNome: "Preventiva", tipoEquipamentoNome: null, equipamentoRotulo: null }, { id: "iLimpa", tipoOsNome: "Limpeza", tipoEquipamentoNome: null, equipamentoRotulo: "Split a1" }],
    laudos: [{ local: "Unidade 1", unidadeId: "u1", laudo: null }, { local: "Unidade 2", unidadeId: "u2", laudo: null }],
    ocorrencias: [
      { ...OCORRENCIA, equipamento: { patrimonio: "A1", nome: "Split a1", marca: "LG", modelo: "S4", unidadeId: "u1" }, descricao: "Ruído no a1" },
      { ...OCORRENCIA, equipamento: { patrimonio: "B1", nome: "Split b1", marca: "LG", modelo: "S4", unidadeId: "u2" }, descricao: "Vazamento no b1" },
      { ...OCORRENCIA, equipamento: null, descricao: "Queda de energia" },
    ],
    estado: {
      pmoc: { status: "PUBLICADO", ativo: true, dataInicio: "2026-09-01", dataExpiracao: "2026-12-31" }, itens: [item("iMes", null), item("iLimpa", "a1")], tipos: [{ id: "teSplit", chaveEnum: "AR_CONDICIONADO_SPLIT" }],
      equipamentos: [...equipamentos, ...retirados].map((e) => ({ id: e.id, ativo: e.ativo, unidadeId: e.unidadeId, tipoEquipamentoId: e.tipoEquipamentoId, tipo: e.tipo })),
      execucoes: [["a1", "1"], ["a2", "1"], ["b1", "2"], ["b2", "2"]].map(([equipamentoId, n]) => ({ cronogramaId: "iMes", equipamentoId, periodo: "2026-10", dataPrevista: "2026-10-10", os: os(n, "2026-10") })),
    },
    ...extra,
  } as unknown as DadosDocumento;
}
const campo = (gs: { campos: { rotulo: string; valor: string }[] }[], r: string) => gs.flatMap((g) => g.campos).find((c) => c.rotulo === r)?.valor;

describe("o recorte do plano por local", () => {
  it("o documento da Unidade 2: endereço, equipamentos, cronograma, laudo e ocorrências dela, e a abrangência", () => {
    const d = recortarPorLocal(dados(), "u2")!, m = montarDocumento(d);
    expect(d.equipamentos.map((e) => e.id)).toEqual(["b1"]);
    expect(d.retirados!.map((e) => e.id)).toEqual(["b2"]); // o que saiu continua no histórico do local dele
    expect(d.estado.itens.map((i) => i.id)).toEqual(["iMes"]); // a limpeza é só do a1
    expect([...new Set(d.estado.execucoes.map((x) => x.equipamentoId))]).toEqual(["b1", "b2"]);
    expect([campo(m.identificacao, "Local"), campo(m.identificacao, "Endereço"), campo(m.identificacao, "Abrangência"), campo(m.identificacao, "Equipamentos cobertos")]).toEqual(["Unidade 2", expect.stringContaining("Rua B, 2"), "Unidade 2, 1 dos 2 locais do plano", "1"]);
    expect(d.laudos!.map((l) => l.local)).toEqual(["Unidade 2"]);
    expect(d.ocorrencias!.map((o) => o.descricao)).toEqual(["Vazamento no b1", "Queda de energia"]); // a geral vai em todos
    expect(m.nomeArquivo).toBe("PMOC 2026 - Unidade 2.pdf");
    // O responsável técnico e a ART são os do plano
    expect(JSON.stringify(m.identificacao)).toContain("Paula");
  });
  it("o relatório do mês do local só tem os equipamentos dele", () => {
    const inteiro = JSON.stringify(montarRelatorioMensal(dados(), "2026-10")), so2 = montarRelatorioMensal(recortarPorLocal(dados(), "u2")!, "2026-10"), t = JSON.stringify(so2);
    expect(inteiro).toContain("OS-1"); expect(inteiro).toContain("OS-2");
    expect(t).not.toContain("OS-1"); expect(t).toContain("OS-2"); expect(t).toContain("1 dos 2 locais do plano");
    expect(so2.nomeArquivo).toContain("Unidade 2");
  });
  it("sem equipamento coberto no local = nulo; plano de um local só volta igual; o documento inteiro não muda", () => {
    expect(recortarPorLocal(dados(), "u3")).toBeNull(); // só um inativo
    expect(recortarPorLocal(dados(), "de-outro")).toBeNull();
    const um = dados({ equipamentos: [equip("a1", 1)] });
    expect(recortarPorLocal(um, "u1")).toBe(um);
    const m = montarDocumento(dados());
    expect(campo(m.identificacao, "Abrangência")).toBeUndefined(); expect(m.nomeArquivo).toBe("PMOC 2026.pdf");
  });
  it("vários locais de um responsável: só os dele, com a contagem; todos os do plano = o plano inteiro", () => {
    const tres = dados({ equipamentos: [equip("a1", 1), equip("b1", 2), equip("c1", 3)] }), d = recortarPorLocal(tres, ["u2", "u3"])!;
    expect(d.equipamentos.map((e) => e.id)).toEqual(["b1", "c1"]);
    expect(campo(montarDocumento(d).identificacao, "Abrangência")).toBe("Unidade 2 e Unidade 3, 2 dos 3 locais do plano");
    expect(recortarPorLocal(tres, ["u1", "u2", "u3"])).toBe(tres); expect(recortarPorLocal(tres, [])).toBeNull();
  });
  it("o contato responsável sai na identificação e na assinatura do documento do local; no do plano inteiro, só na identificação, por local", () => {
    const comResp = (ativo = true) => dados({ locais: dados().locais!.map((l) => ({ ...l, contatoResponsavel: { nome: `Resp. ${l.nome}`, cargo: "Gerente", ativo } })) });
    const d = recortarPorLocal(comResp(), "u2")!, m = montarDocumento(d);
    expect([campo(m.identificacao, "Contato responsável"), m.responsavelLocal]).toEqual(["Resp. Unidade 2 · Gerente", "Resp. Unidade 2 · Gerente"]);
    expect(montarRelatorioMensal(d, "2026-10").assinaturas.estabelecimento).toBe("Resp. Unidade 2 · Gerente\nRede");
    const inativo = montarDocumento(recortarPorLocal(comResp(false), "u2")!), plano = montarDocumento(comResp());
    expect([campo(inativo.identificacao, "Contato responsável"), inativo.responsavelLocal]).toEqual([undefined, undefined]);
    expect(campo(plano.identificacao, "Contatos responsáveis")).toContain("Unidade 2: Resp. Unidade 2 · Gerente");
    expect(plano.responsavelLocal).toBeUndefined();
    expect(montarRelatorioMensal(comResp(), "2026-10").assinaturas.estabelecimento).toBe("Rede");
  });
  it("o ?local= vazio é o plano inteiro; o caminho do local volta do login do portal", () => {
    expect([localPedido(null), localPedido("  "), localPedido("u1")]).toEqual([null, null, "u1"]);
    const url = loginComDestino("/portal/documentos/local/u1_4");
    expect(destinoSeguroDoPortal(new URL(url, "http://x").searchParams.get("destino"))).toBe("/portal/documentos/local/u1_4");
    expect(destinoSeguroDoPortal("/portal/../pmoc")).not.toBe("/portal/../pmoc");
    expect(destinoSeguroDoPortal("//fora.exemplo")).not.toBe("//fora.exemplo");
  });
  it("os locais com equipamento coberto: o do plano primeiro, sem o que só tem inativo", () => {
    const e = (unidadeId: string, nome: string, ativo = true) => ({ equipamento: { ativo, unidadeId, unidade: { nome, clienteId: "c1" } } });
    expect(locaisComEquipamento({ clienteId: "c1", unidadeId: "u2", unidade: { nome: "Sul" }, equipamentos: [e("u1", "Centro"), e("u2", "Sul"), e("u2", "Sul"), e("u3", "Norte", false)] })).toEqual([{ id: "u2", nome: "Sul" }, { id: "u1", nome: "Centro" }]);
  });
});

describe("os caminhos até o documento do local", () => {
  let root: Root | null = null;
  afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; });
  const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
  const PLANO = { id: "p1", nome: "PMOC 2026", unidadeId: "u1", unidadeNome: "Unidade 1", dataInicio: "2026-01-01", dataExpiracao: "2026-12-31", situacao: "VIGENTE", rtNome: "Paula", rtCrea: "GO-1", artNumero: "A-1", temArt: true, feitas: null, proximas: null, meses: ["2026-10"], laudos: [],
    locais: [["u1", true], ["u2", true], ["u3", false]].map(([unidadeId, temDocumento]) => ({ unidadeId, unidadeNome: `Unidade ${String(unidadeId)[1]}`, laudos: [], temDocumento })) } as any;
  const cartao = async (props: object) => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [PLANO], ...props } as any));
  };
  const principal = () => { const a = document.querySelector("[data-documento-plano]")!; return [a.textContent!.trim(), a.getAttribute("href")]; };

  it("portal: um botão por local com equipamento; com o filtro ou no acesso de um local, o botão principal é o do local", async () => {
    await cartao({});
    expect(principal()).toEqual(["Documento do plano", "/api/portal/pmocs/p1/documento?inline=1"]);
    expect($$("[data-documento-local]").map((a) => a.getAttribute("href"))).toEqual(["u1", "u2"].map((u) => `/api/portal/pmocs/p1/documento?local=${u}&inline=1`));
    await cartao({ local: "u2" });
    expect(principal()).toEqual(["Documento do local", "/api/portal/pmocs/p1/documento?local=u2&inline=1"]);
    expect($$("[data-documento-local]")).toHaveLength(0);
    expect((document.querySelector("[data-relatorio-mensal-plano] input[name='local']") as HTMLInputElement).value).toBe("u2");
    await cartao({ planos: [{ ...PLANO, unidadeId: "u2", unidadeNome: "Unidade 2", soDocumento: true, parcial: true, locais: [PLANO.locais[1]] }] });
    expect(principal()[1]).toBe("/api/portal/pmocs/p1/documento?local=u2&inline=1");
    expect(document.querySelector("[data-art-sem-arquivo]")).toBeNull();
    await cartao({ planos: [{ ...PLANO, soDocumento: true, temArt: false, artNoDocumento: true }] });
    expect([!!document.querySelector("[data-art-no-documento]"), !!document.querySelector("[data-art-sem-arquivo]"), !!document.querySelector("[data-art-plano]")]).toEqual([true, false, false]);
    await cartao({ local: "u3" }); // local sem equipamento coberto: segue o documento do plano
    expect(principal()[1]).toBe("/api/portal/pmocs/p1/documento?inline=1");
  });
  it("etiqueta: quem já pode ver abre o PDF do local; os outros entram no portal", async () => {
    const { QrPublicoClient } = await import("@/components/public/qr-publico-client");
    const dados = (documento: object | null) => ({ token: "t", empresaNome: "Clima", logo: null, boasVindas: "", cor: "#0EA5E9", equipamento: { nome: "Split", tipo: "Split", marca: "LG", modelo: "S4", numeroSerie: null }, localizacao: null, historico: [], historicoOculto: false, linkEquipe: null, proxima: null,
      botoes: { whatsapp: null, site: null, chamado: null, orcamento: null }, pmoc: { vigenteAte: "31/12/2026", rt: "Paula", ultima: null, proxima: null, documento } }) as any;
    const ver = (d: object | null) => { document.body.innerHTML = renderToStaticMarkup(createElement(QrPublicoClient, { dados: dados(d) })); const a = document.querySelector("[data-qr-pmoc-documento]"); return a && [a.textContent!.trim(), a.getAttribute("href"), a.getAttribute("target")]; };
    expect(ver({ href: "/api/portal/pmocs/p1/documento?local=u2&inline=1", todos: "/portal/documentos/local/u2", entrar: false })).toEqual(["Documento do PMOC deste local", "/api/portal/pmocs/p1/documento?local=u2&inline=1", "_blank"]);
    expect(document.querySelector("[data-qr-pmoc-todos]")!.getAttribute("href")).toBe("/portal/documentos/local/u2");
    expect(ver({ href: "/portal/login?destino=x", todos: null, entrar: true })).toEqual(["Documento do PMOC (entrar)", "/portal/login?destino=x", null]);
    expect(ver(null)).toBeNull();
  });
  it("escritório: a janela 'Documentos por local' abre o do plano ou o relatório do mês de cada um; quem só vê não envia", async () => {
    const LOCAIS = { locais: ["u1", "u2"].map((id) => ({ id, nome: `Unidade ${id[1]}`, equipamentos: 1, responsavel: null, devidas: 0, realizadas: 0, atrasadas: 0, naoRealizadas: 0, percentual: null, proxima: null })), contatos: [], emailDaEmpresa: true };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(LOCAIS), { headers: { "content-type": "application/json" } })));
    const { DocumentoPorLocal } = await import("@/components/pmoc/documento-por-local");
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(DocumentoPorLocal, { pmocId: "p1", meses: ["2026-10"], bloqueio: null, podeEnviar: false, onFechar: () => {} })); await new Promise((r) => setTimeout(r, 10)); });
    const links = () => $$("[data-abrir-local]").map((a) => a.getAttribute("href"));
    expect(links()).toEqual(["/api/pmocs/p1/documento?local=u1&inline=1", "/api/pmocs/p1/documento?local=u2&inline=1"]);
    expect($$("[data-canal], [data-enviar-a-todos]")).toHaveLength(0);
    const s = document.querySelector("[data-documento-do-local]") as HTMLSelectElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, "2026-10"); s.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(links()[1]).toBe("/api/pmocs/p1/relatorio-mensal?mes=2026-10&local=u2&inline=1");
    vi.unstubAllGlobals();
  });
});
