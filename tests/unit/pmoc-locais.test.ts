// @vitest-environment happy-dom
/**
 * O SEGUNDO ANO DO PLANO, assunto 6 (cinco locais, cada um com o seu responsável): o cumprido por local, a mensagem de cada
 * responsável e a janela que define e envia. As rotas e o banco estão em pmoc-locais-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { cumpridoPorLocal, envioPorEmail, type LocalDoPlano } from "@/lib/pmoc-locais";
import { comLocal, mensagemEnvio, mensagemRelatorioMensal } from "@/lib/pmoc-avisos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

describe("os locais do plano", () => {
  it("cada local só conta os equipamentos dele; o inativo não entra na contagem de equipamentos", () => {
    const x = (equipamentoId: string, periodo: string, status: string | null) => ({ id: `${equipamentoId}${periodo}`, cronogramaId: "i", equipamentoId, periodo, dataPrevista: `${periodo}-10`,
      os: status && { id: `os${equipamentoId}${periodo}`, numero: "OS-1", status, atividadeId: "a", atividadeStatus: status, dataAgendada: `${periodo}-10T11:00:00Z`, equipamentoIds: [equipamentoId], feitos: status === "CONCLUIDA" ? [equipamentoId] : [] } }) as any;
    const r = cumpridoPorLocal([{ id: "u1", nome: "Centro" }, { id: "u2", nome: "Sul" }], [{ id: "a", unidadeId: "u1", ativo: true }, { id: "b", unidadeId: "u2", ativo: true }, { id: "c", unidadeId: "u2", ativo: false }],
      [x("a", "2026-10", "CONCLUIDA"), x("b", "2026-10", "AGENDADA"), x("a", "2026-12", "AGENDADA"), x("b", "2026-12", "AGENDADA")], { dataInicio: "2026-09-01", dataExpiracao: "2026-12-31" }, "2026-11-12");
    expect(r.map((l) => [l.nome, l.equipamentos, l.realizadas, l.devidas, l.atrasadas, l.percentual, l.proxima])).toEqual([["Centro", 1, 1, 1, 0, 100, "2026-12-10"], ["Sul", 1, 0, 1, 1, 0, "2026-12-10"]]);
  });
  it("a mensagem diz o local; o link leva só ele; sem local, o texto de sempre", () => {
    const d = { contato: "Jorge", nomePmoc: "PMOC 2026", empresa: "Clima", url: "https://x/y", vigencia: "01/01/2026 a 31/12/2026" };
    expect(mensagemEnvio({ ...d, local: "Unidade Leste" })).toContain("Segue o documento do PMOC 2026, Unidade Leste (vigência");
    expect(mensagemRelatorioMensal({ ...d, mes: "2026-10", local: "Unidade Leste" })).toContain("do PMOC 2026, Unidade Leste: as manutenções");
    expect(mensagemEnvio(d)).toContain("Segue o documento do PMOC 2026 (vigência");
    expect([comLocal("/relatorio/pmoc/t", "u1"), comLocal("/relatorio/pmoc/t", null)]).toEqual(["/relatorio/pmoc/t?local=u1", "/relatorio/pmoc/t"]);
  });
});

describe("a janela e a tabela por local", () => {
  let root: Root | null = null, pedidos: { url: string; metodo: string; corpo: any }[] = [], falhar = "";
  const local = (n: number, extra: Partial<LocalDoPlano> = {}): LocalDoPlano => ({ id: `u${n}`, nome: `Unidade ${n}`, equipamentos: 24, responsavel: { id: `k${n}`, nome: `Resp ${n}`, whatsapp: "62", email: `r${n}@x.exemplo` }, devidas: 10, realizadas: 10, atrasadas: 0, naoRealizadas: 0, percentual: 100, proxima: null, ...extra });
  const DADOS = { locais: [local(1), local(2, { responsavel: null, realizadas: 8, atrasadas: 2, percentual: 80, proxima: "2026-12-10" }), local(3)], contatos: [1, 2, 3].map((n) => ({ id: `k${n}`, nome: `Resp ${n}` })), emailDaEmpresa: true };
  beforeEach(() => {
    pedidos = []; falhar = "";
    vi.stubGlobal("fetch", vi.fn(async (u: any, init?: any) => {
      const corpo = init?.body ? JSON.parse(init.body) : undefined; pedidos.push({ url: String(u), metodo: init?.method ?? "GET", corpo });
      if (String(u).endsWith("/enviar")) return corpo.local === falhar ? new Response(JSON.stringify({ erroEmail: "Endereço recusado." })) : new Response(JSON.stringify({ emailEnviado: true, publicUrl: "https://x", whatsappUrl: "https://wa.me/62" }));
      return new Response(JSON.stringify(init?.method === "PUT" ? { ...DADOS, locais: DADOS.locais.map((l) => (l.id === corpo.local ? local(2) : l)) } : DADOS));
    }));
  });
  afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
  const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
  async function abrir(props: object = {}, permissoes = permissoesTotais()) {
    const { DocumentoPorLocal } = await import("@/components/pmoc/documento-por-local");
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(DocumentoPorLocal, { pmocId: "p1", meses: ["2026-10"], bloqueio: null, podeEnviar: true, onFechar: () => {}, ...props }) } as any)));
    await esperar();
  }
  const enviados = () => pedidos.filter((p) => p.url.endsWith("/enviar")).map((p) => p.corpo);

  it("um toque envia a todos os responsáveis com e-mail, um por local; o que falhou aparece com o nome do local", async () => {
    await abrir(); falhar = "u3";
    expect($$("[data-sem-email]")[0].textContent).toBe("1 local sem e-mail do responsável.");
    const b = $$("[data-enviar-a-todos]")[0]; expect(b.textContent).toContain("Enviar a 2 responsáveis");
    await act(async () => b.click()); await esperar();
    expect(enviados()).toEqual([{ canal: "EMAIL", local: "u1" }, { canal: "EMAIL", local: "u3" }]);
    expect($$("[data-erro-envio]")[0].textContent).toBe("Unidade 3: Endereço recusado.");
  });
  it("definir o responsável ali mesmo grava no cadastro do local e libera o e-mail dele", async () => {
    await abrir();
    const linha = () => $$("[data-local='u2']")[0], s = linha().querySelector("[data-responsavel-local]") as HTMLSelectElement;
    expect((linha().querySelector("[data-canal='EMAIL']") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, "k2"); s.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar();
    expect(pedidos.at(-1)).toEqual({ url: "/api/pmocs/p1/locais", metodo: "PUT", corpo: { local: "u2", contatoId: "k2" } });
    expect((linha().querySelector("[data-canal='EMAIL']") as HTMLButtonElement).disabled).toBe(false);
  });
  it("plano em rascunho não envia (diz o motivo) e quem não edita clientes vê o responsável sem trocar", async () => {
    await abrir({ bloqueio: "Publique o plano antes de enviar ao cliente." }, montarPermissoes({ pmoc: ["visualizar", "editar"] }));
    expect($$("[data-envio-bloqueado]")[0].textContent).toContain("Publique o plano"); expect($$("[data-canal], [data-enviar-a-todos]")).toHaveLength(0);
    expect($$("[data-responsavel-local]").map((e) => [e.tagName, e.textContent])).toEqual([["P", "Resp 1"], ["P", "Sem responsável"], ["P", "Resp 3"]]);
  });
  it("Acompanhamento: a tabela por local com o cumprido, o atraso e a próxima visita", async () => {
    const { CumpridoPorLocal } = await import("@/components/pmoc/documento-por-local");
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => root!.render(createElement(CumpridoPorLocal, { pmocId: "p1" }))); await esperar();
    expect([...$$("[data-linha-local='u2'] td")].map((e) => e.textContent)).toEqual(["Unidade 2", "Sem responsável", "8 de 10 (80%)", "2", "0", "10/12/2026"]);
    expect(envioPorEmail(DADOS.locais).semEmail.map((l) => l.id)).toEqual(["u2"]);
  });
});
