// @vitest-environment happy-dom
/**
 * Auditoria 05/12 (pontas soltas do app do técnico) — o que o aparelho guarda e o que a Sincronização mostra:
 *  - A8: o checklist do veículo (fila própria) entra no indicador do topo, na Sincronização e no "Sair com
 *    gravações" (P-24: a faixa do Perfil não mostra mais o estado); a recusa some no próximo envio que sobe e com o "Entendi";
 *  - A19: a Sincronização lista o que espera para subir (juntando por OS e tipo) com o último erro;
 *  - A20: a faxina tira do aparelho o que já subiu de OS fora do dia e da Agenda (nunca o que ainda não subiu).
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { DIAS_FAXINA, MotorSync, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { FilaDiario, armazemNaMemoria, comChecklistDoVeiculo } from "@/lib/checklist-diario/aparelho";
import { permissoesTotais } from "@/lib/permissoes";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { SEM_OS } from "@/lib/tecnico/despesas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const signOut = vi.fn();
vi.mock("next-auth/react", () => ({ signOut: (...a: unknown[]) => signOut(...a), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const E = (x: Partial<EstadoSync> = {}): EstadoSync => ({ situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null, versao: 0, ...x });

/* ═════════════ A8 — o checklist do veículo conta ═════════════ */

describe("A8: o checklist do veículo no estado do aparelho (puro)", () => {
  it("soma pendentes e a recusa; sincronizado/pendente/erro passam a refletir o checklist; offline, sincronizando e sessão ficam", () => {
    const nada = E();
    expect(comChecklistDoVeiculo(nada, { pendentes: 0, erro: null })).toBe(nada); // nada do checklist: o mesmo objeto
    expect(comChecklistDoVeiculo(E(), { pendentes: 1, erro: null })).toMatchObject({ situacao: "pendente", pendentes: 1, erros: 0 });
    expect(comChecklistDoVeiculo(E({ situacao: "pendente", pendentes: 2 }), { pendentes: 1, erro: null })).toMatchObject({ situacao: "pendente", pendentes: 3 });
    expect(comChecklistDoVeiculo(E(), { pendentes: 0, erro: "Veículo inativo." })).toMatchObject({ situacao: "erro", erros: 1 });
    expect(comChecklistDoVeiculo(E({ situacao: "offline", pendentes: 2 }), { pendentes: 1, erro: "x" })).toMatchObject({ situacao: "offline", pendentes: 3, erros: 1 });
    expect(comChecklistDoVeiculo(E({ situacao: "sincronizando" }), { pendentes: 1, erro: null }).situacao).toBe("sincronizando");
    expect(comChecklistDoVeiculo(E({ situacao: "sessao" }), { pendentes: 1, erro: null }).situacao).toBe("sessao");
  });

  it("a recusa antiga some quando um envio seguinte sobe; 'Entendi' também tira", async () => {
    const respostas = [400, 200];
    const f = vi.fn(async () => { const s = respostas.shift() ?? 200; return json(s === 400 ? { erro: "Veículo inativo." } : {}, s); });
    const fila = new FilaDiario(armazemNaMemoria(), { fetch: f as unknown as typeof fetch });
    const envio = (dia: string, clientId: string) => ({ clientId, dia, feitoEm: "x", veiculoId: "v1", situacao: "FEITO", templateId: "tpl", itens: [] }) as any;
    await fila.registrar(envio("2027-01-01", "a"));
    await fila.enviar();
    expect((await fila.ler()).erro).toBe("Veículo inativo.");
    await fila.registrar(envio("2027-01-02", "b"));
    await fila.enviar();
    expect((await fila.ler()).erro).toBeNull();
    // "Entendi": o aviso sai sem mexer no resto
    const outra = new FilaDiario(armazemNaMemoria(), { fetch: vi.fn(async () => json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, 403)) as unknown as typeof fetch });
    await outra.registrar(envio("2027-01-03", "c"));
    await outra.enviar();
    expect((await outra.ler()).erro).toBe("Sem permissão para esta ação. Fale com o administrador.");
    const g = await outra.dispensarErro();
    expect(g.erro).toBeNull();
    expect(g.registros.map((r) => r.dia)).toEqual(["2027-01-03"]);
    expect((await outra.ler()).erro).toBeNull();
  });
});

/* ═════════════ o Perfil com um motor falso ═════════════ */

let root: Root | undefined; let caixa: HTMLDivElement;
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, "", "/"); });
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 3)); }); };
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const op = (x: Partial<OperacaoFila> & { seq: number; tipo: OperacaoFila["tipo"] }): OperacaoFila =>
  ({ id: `o${x.seq}`, atividadeId: "aA", em: "2026-12-05T12:00:00.000Z", criadoEm: "2026-12-05T12:00:00.000Z", estado: "pendente", tentativas: 0, dados: {}, ...x }) as unknown as OperacaoFila;
const retratoDe = (atividadeId: string, osNumero: string) => ({ atividadeId, salvoEm: 0, retrato: { cartao: { osNumero, cliente: "Padaria Fictícia" } } });

async function abrirPerfil({ url = "/tecnico?ver=perfil", fila = [] as OperacaoFila[], estado = E(), erroChecklist = null as string | null, pendentesChecklist = 0, dispensar = undefined as undefined | (() => void) } = {}) {
  window.history.replaceState(null, "", url);
  vi.stubGlobal("fetch", vi.fn(async () => json({})));
  const motor = {
    assinar: (fn: (e: EstadoSync) => void) => { fn(estado); return () => {}; },
    baixarLista: async () => ({ dados: { despesas: [] } }),
    tentarDeNovo: vi.fn(async () => {}),
    banco: { fila: async () => fila, retratos: async () => [retratoDe("aA", "OS-101"), retratoDe("aB", "OS-102")], ler: async () => null },
  } as any;
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { PerfilTecnico } = await import("@/components/tecnico/perfil");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: permissoesTotais(),
      children: createElement(ProvedorTecnico, {
        usuario: { id: "uT", nome: "Ana Lima", email: "ana@ficticia.test", empresaNome: "Clima Fictícia", podeGravar: true } as any,
        config: { ...CONFIG_APP_PADRAO, exibirDadosCliente: false }, motorPronto: motor,
        children: createElement(PerfilTecnico, { perfilInicial: { nome: "Ana Lima", email: "ana@ficticia.test", avatar: null, cargo: "Técnico" } as any, erroChecklist, pendentesChecklist, dispensarErroChecklist: dispensar }),
      }),
    }));
  });
  await esperar();
}

describe("A8: o Perfil conta o checklist do veículo", () => {
  it("P-24: a faixa não mostra o estado (fica no ícone do topo); o 'Sair' avisa contando o checklist; a Sincronização diz '1 a enviar'", async () => {
    const avisos = await import("@/components/ui/avisos");
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValue(false);
    await abrirPerfil({ pendentesChecklist: 1 });
    expect($("[data-estado-aparelho]")).toBeNull();
    expect(texto($("[data-faixa-perfil]"))).not.toMatch(/Sincronizado|a enviar/);
    await clicar($("[data-sair]"));
    expect(conf).toHaveBeenCalledTimes(1);
    expect((conf.mock.calls[0][0] as any).mensagem).toContain("Há 1 gravação no aparelho");
    expect(signOut).not.toHaveBeenCalled();
    await clicar($("[data-linha-perfil='sincronizacao']"));
    expect($("[data-estado-sync-painel]")!.getAttribute("data-estado-sync-painel")).toBe("pendente");
    expect(texto($("[data-estado-sync-painel]"))).toBe("1 a enviar");
  });

  it("P-24: o ícone do topo conta o checklist no aparelho (é o único lugar do estado fora da Sincronização)", async () => {
    const { IndicadorSync } = await import("@/components/tecnico/indicador-sync");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(IndicadorSync, { estado: comChecklistDoVeiculo(E(), { pendentes: 1, erro: null }) })); });
    expect($("[data-sync]")!.getAttribute("data-sync")).toBe("pendente");
    expect($("[data-sync]")!.getAttribute("aria-label")).toBe("1 a enviar. Envia sozinho em instantes.");
    expect(texto($("[data-sync]"))).toBe("1");
    // O topo e a barra das telas internas recebem o estado JÁ com o checklist (estadoApp)
    const { readFileSync } = await import("node:fs");
    const app = readFileSync("components/tecnico/app-tecnico.tsx", "utf8");
    expect(app).toContain("const estadoApp = comChecklistDoVeiculo(estado, checklist);");
    expect(app).toContain("<IndicadorSync estado={estadoApp} onClick={abrirSincronizacao} compacto />");
    expect(app).toContain("estado: estadoApp, onSync: abrirSincronizacao");
  });

  it("recusado: na Sincronização, o motivo, o 'Entendi' e o checklist na lista do que espera", async () => {
    const dispensar = vi.fn();
    await abrirPerfil({ url: "/tecnico?ver=perfil&sec=sincronizacao", erroChecklist: "Veículo inativo.", pendentesChecklist: 1, dispensar });
    expect(texto($("[data-erro-envio-checklist]"))).toBe("Checklist do veículo: Veículo inativo.");
    expect(texto($("[data-a-enviar-item=checklistVeiculo]"))).toBe("Checklist do veículo");
    expect(texto($("[data-total-a-enviar]"))).toBe("1 gravação a enviar."); // g4-32: o plural certo
    await clicar($("[data-dispensar-erro-checklist]"));
    expect(dispensar).toHaveBeenCalledTimes(1);
  });
});

/* ═════════════ A19 — o que espera, com o último erro ═════════════ */

describe("A19: a Sincronização lista o que espera para subir, com o último erro", () => {
  it("junta por OS e tipo (na ordem em que entrou) e mostra a última tentativa que deu erro; recusadas ficam na seção delas", async () => {
    await abrirPerfil({
      url: "/tecnico?ver=perfil&sec=sincronizacao",
      estado: E({ situacao: "pendente", pendentes: 4 }),
      fila: [
        op({ seq: 1, tipo: "foto", erro: null }),
        op({ seq: 2, tipo: "foto", erro: "Servidor indisponível (503)." , status: 503 } as any),
        op({ seq: 3, tipo: "resposta", atividadeId: "aB" }),
        op({ seq: 4, tipo: "despesa", atividadeId: SEM_OS }),
        op({ seq: 5, tipo: "material", estado: "erro", erro: "Produto inativo." } as any),
        op({ seq: 6, tipo: "foto", estado: "enviada" } as any),
      ],
    });
    const itens = $$("[data-a-enviar] > li");
    expect(itens.map((li) => li.getAttribute("data-a-enviar-item"))).toEqual(["foto", "resposta", "despesa"]);
    expect(texto(itens[0].querySelector("p"))).toBe("Foto — OS-101 (2)");
    expect(texto(itens[0].querySelector("[data-ultimo-erro]"))).toBe("Última tentativa: Servidor indisponível (503).");
    expect(texto(itens[1].querySelector("p"))).toBe("Resposta do checklist — OS-102");
    expect(itens[1].querySelector("[data-ultimo-erro]")).toBeNull();
    expect(texto(itens[2].querySelector("p"))).toBe("Despesa de campo — sem OS"); // C8: o que não é de OS diz isso
    expect(texto($("[data-recusada=material]"))).toContain("Produto inativo.");
  });

  it("nada esperando: sem lista", async () => {
    await abrirPerfil({ url: "/tecnico?ver=perfil&sec=sincronizacao" });
    expect($("[data-a-enviar]")).toBeNull();
    // g4-32: nada esperando = nenhuma linha a mais (o estado no alto já diz "Sincronizado")
    expect($("[data-total-a-enviar]")).toBeNull();
    expect(texto($("[data-painel-sync]"))).not.toContain("Nada esperando");
  });
});

/* ═════════════ A20 — a faxina do aparelho ═════════════ */

describe("A20: a faxina tira o que já subiu de OS fora do dia e da Agenda", () => {
  let banco: BancoTecnico;
  beforeEach(async () => { (globalThis as any).indexedDB = new IDBFactory(); banco = await BancoTecnico.abrir("uFaxina"); });
  afterEach(() => banco.fechar());

  const DIA = 86_400_000;
  const retrato = (id: string) => ({ cartao: { atividadeId: id, osNumero: id }, execucao: { atividade: { id } } }) as unknown as RetratoAtividade;
  const enfileirar = (x: Partial<OperacaoFila> & { tipo: OperacaoFila["tipo"]; atividadeId: string }) =>
    banco.enfileirar({ id: `${x.atividadeId}-${x.tipo}-${Math.random()}`, em: "x", criadoEm: "x", estado: "pendente", tentativas: 0, dados: { foto: "data:image/jpeg;base64,AAAA" }, ...x } as unknown as OperacaoFila);

  it("com mais de DIAS_FAXINA dias: sai o enviado e a cópia da OS que saiu do dia; fica o do dia/Agenda, o que ainda não subiu e o recente", async () => {
    const agora = Date.now() + (DIAS_FAXINA + 1) * DIA;
    for (const id of ["velha", "doDia", "comPendente", "comRecusada"]) await banco.guardarRetrato(retrato(id), 0);
    const antigo = agora - (DIAS_FAXINA + 1) * DIA;
    await enfileirar({ tipo: "foto", atividadeId: "velha", estado: "enviada", enviadaEm: antigo } as any);
    await enfileirar({ tipo: "foto", atividadeId: "velha", estado: "enviada", enviadaEm: agora - DIA } as any); // recente, mas a OS saiu: vai junto com a cópia
    await enfileirar({ tipo: "foto", atividadeId: "doDia", estado: "enviada", enviadaEm: antigo } as any);
    await enfileirar({ tipo: "foto", atividadeId: "comPendente", estado: "enviada", enviadaEm: antigo } as any);
    await enfileirar({ tipo: "foto", atividadeId: "comPendente", estado: "pendente" } as any);
    await enfileirar({ tipo: "material", atividadeId: "comRecusada", estado: "erro", erro: "x" } as any);
    await enfileirar({ tipo: "despesa", atividadeId: SEM_OS, estado: "enviada", enviadaEm: antigo } as any);
    const motor = new MotorSync(banco, { fetch: vi.fn() as unknown as typeof fetch, online: () => false, agora: () => agora });
    const r = await motor.faxina(["doDia"]);
    expect(r).toEqual({ gravacoes: 1, copias: 1 });
    expect((await banco.retratos()).map((x) => x.atividadeId).sort()).toEqual(["comPendente", "comRecusada", "doDia"]);
    const fila = await banco.fila();
    expect(fila.filter((o) => o.atividadeId === "velha")).toEqual([]);
    expect(fila.map((o) => [o.atividadeId, o.estado]).sort()).toEqual([
      ["comPendente", "enviada"], ["comPendente", "pendente"], ["comRecusada", "erro"], ["doDia", "enviada"], [SEM_OS, "enviada"],
    ].sort());
  });

  it("cópia recente de OS fora do dia (aberta há pouco, ex.: pelo QR) fica", async () => {
    await banco.guardarRetrato(retrato("aberta"), 0);
    const motor = new MotorSync(banco, { fetch: vi.fn() as unknown as typeof fetch, online: () => false, agora: () => Date.now() + DIA });
    expect(await motor.faxina([])).toEqual({ gravacoes: 0, copias: 0 });
    expect((await banco.retratos()).map((x) => x.atividadeId)).toEqual(["aberta"]);
  });

  it("o Meu dia chama a faxina com o dia e a Agenda guardada", async () => {
    const { faxinaDoAparelho } = await import("@/components/tecnico/meu-dia");
    await banco.gravar("agenda", { dados: { tecnico: null, dias: [{ dia: "2026-12-06", atividades: [{ atividadeId: "daAgenda" }] }] }, baixadoEm: 0 });
    const motor = new MotorSync(banco, { fetch: vi.fn() as unknown as typeof fetch, online: () => false });
    const faxina = vi.spyOn(motor, "faxina").mockResolvedValue({ gravacoes: 0, copias: 0 });
    await faxinaDoAparelho(motor, ["doDia"]);
    expect(faxina).toHaveBeenCalledWith(["doDia", "daAgenda"]);
  });
});

/* ═════════════ PR 1315 — o que é da própria pessoa sai primeiro ═════════════ */

describe("PR 1315: só consulta com fila de OS maior que um envio", () => {
  it("a ciência da LGPD e a assinatura sobem mesmo gravadas depois; as gravações de OS continuam no aparelho", async () => {
    const banco = await BancoTecnico.abrir("uConsulta", new IDBFactory());
    // O servidor de quem só consulta: a da pessoa grava, a de OS é recusada; envio só de OS volta 403 por inteiro
    const servidor = vi.fn(async (url: string, init?: RequestInit) => {
      if (!String(url).includes("/sync")) return json({});
      const ops = JSON.parse(String(init!.body)).operacoes as { id: string; tipo: string }[];
      const pessoa = (o: { tipo: string }) => o.tipo === "primeiroAcesso" || o.tipo === "minhaAssinatura";
      if (!ops.some(pessoa)) return json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, 403);
      return json({ resultados: ops.map((o) => (pessoa(o) ? { id: o.id, ok: true, status: 201 } : { id: o.id, ok: false, status: 403, erro: "Sem permissão para esta ação. Fale com o administrador." })) });
    });
    let ligado = false;
    const motor = new MotorSync(banco, { fetch: servidor as unknown as typeof fetch, online: () => ligado });
    const deOs = Array.from({ length: 45 }, (_, i) => ({ tipo: "visualizada", atividadeId: `a${i}`, dados: {} }));
    await motor.registrar([
      ...deOs,
      { tipo: "primeiroAcesso", atividadeId: SEM_OS, dados: { clientId: "pa", item: "LGPD", resultado: "CIENTE" } },
      { tipo: "minhaAssinatura", atividadeId: SEM_OS, dados: { assinatura: "data:image/png;base64,AAAA" } },
    ] as any);
    await motor.aguardar();
    ligado = true;
    await motor.sincronizar();
    await motor.aguardar();
    const fila = await banco.fila();
    const faltam = fila.filter((o) => o.estado !== "enviada");
    expect(faltam.filter((o) => o.tipo !== "visualizada")).toEqual([]);
    expect(faltam).toHaveLength(45);
  });
});
