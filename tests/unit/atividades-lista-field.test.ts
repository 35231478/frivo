/**
 * OPERACIONAL › ATIVIDADES igual ao Field (op01, op02): a regra pura da lista (filtros, ordem, linha, data do
 * agendamento), o Otimizador de rotas e a estrutura das rotas (o Editar abre a OS por cima da lista).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { whereChegouSemIniciar } from "@/lib/os/comecou";
import {
  condAtividadeAtrasada, filtrosLigados, linhaAtividade, orderByAtividades, ordemAtividades, textoAgendamento, whereAtividades,
  type AtividadeDoBanco,
} from "@/lib/atividades/lista";
import { distanciaKm, kmDaRota, linkMapa, ordenarRota, rotasDoDia } from "@/lib/atividades/otimizador";
import { formatarData } from "@/lib/utils";

const raiz = path.resolve(__dirname, "../..");
const ler = (p: string) => fs.readFileSync(path.join(raiz, p), "utf8");
// 11/12/2026 15:00 em Brasília
const AGORA = new Date("2026-12-11T18:00:00Z");

describe("whereAtividades", () => {
  it("sem filtro: as atividades da empresa (no escopo de quem vê), sem as arquivadas", () => {
    const w = whereAtividades("emp", {}, AGORA, { OR: [{ vendedorId: "u1" }] });
    expect(w).toEqual({ ordemServico: { empresaId: "emp", OR: [{ vendedorId: "u1" }] }, arquivadaEm: null });
  });

  it("Ver hoje: o dia de hoje em Brasília (de 03:00 UTC a 03:00 UTC do dia seguinte), acima do período", () => {
    const w = whereAtividades("emp", { hoje: "1", de: "2026-01-01" }, AGORA);
    expect(w.dataAgendada).toEqual({ gte: new Date("2026-12-11T03:00:00Z"), lt: new Date("2026-12-12T03:00:00Z") });
  });

  // 18/12 ("Precisa da sua atenção" do Painel operacional): o número das atrasadas abre esta lista com atrasadas=1
  it("atrasadas=1: por começar com o prazo vencido (ou, sem prazo, o dia agendado passado), sem OS cancelada nem solicitação pendente", () => {
    const w = whereAtividades("emp", { atrasadas: "1" }, AGORA);
    expect(w.AND).toEqual([condAtividadeAtrasada(AGORA)]);
    expect(condAtividadeAtrasada(AGORA)).toEqual({
      status: "AGENDADA",
      AND: [{ OR: [{ dataAgendada: null }, { NOT: whereChegouSemIniciar(AGORA) }] }],
      OR: [{ prazo: { lt: new Date("2026-12-11T00:00:00Z") } }, { prazo: null, dataAgendada: { lt: new Date("2026-12-11T03:00:00Z") } }],
    });
    expect(w.ordemServico).toMatchObject({ empresaId: "emp", status: { not: "CANCELADA" }, NOT: { origem: { in: ["PORTAL_CLIENTE", "WHATSAPP"] } } });
    expect(w.arquivadaEm).toBeNull();
    expect(whereAtividades("emp", {}, AGORA).AND).toBeUndefined();
  });

  it("de/até: os dias de Brasília inteiros (o até inclui o dia)", () => {
    const w = whereAtividades("emp", { de: "2026-12-01", ate: "2026-12-31" }, AGORA);
    expect(w.dataAgendada).toEqual({ gte: new Date("2026-12-01T03:00:00Z"), lt: new Date("2027-01-01T03:00:00Z") });
    expect(whereAtividades("emp", { de: "31/12/2026" }, AGORA).dataAgendada).toBeUndefined();
  });

  it("número, cliente, colaborador, situação e arquivadas", () => {
    const w = whereAtividades("emp", { numero: "12", clienteId: "c1", tecnicoId: "t1", situacao: "EM_ANDAMENTO", arquivadas: "1" }, AGORA);
    expect(w).toEqual({
      // VO-37: o número do chamado também (é o que a coluna mostra quando a OS veio de um chamado)
      ordemServico: { empresaId: "emp", AND: [{ OR: [{ numero: { contains: "12", mode: "insensitive" } }, { chamadoNumero: { contains: "12", mode: "insensitive" } }] }], clienteId: "c1" },
      status: "EM_ANDAMENTO",
      // Lote 9: o colaborador responsável ou um dos outros técnicos da visita
      AND: [
        { OR: [{ tecnicoId: "t1" }, { tecnicosEquipe: { some: { tecnicoId: "t1" } } }] },
        { ordemServico: { status: { not: "CANCELADA" } } },
      ],
    });
    // a visita da OS cancelada entra em Cancelada, e só nela
    expect(whereAtividades("emp", { situacao: "CANCELADA" }, AGORA)).toMatchObject({ AND: [{ OR: [{ status: "CANCELADA" }, { ordemServico: { status: "CANCELADA" } }] }] });
    // situação que não existe não filtra
    expect(whereAtividades("emp", { situacao: "QUALQUER" }, AGORA).status).toBeUndefined();
  });

  it("o número no botão Filtrar conta o período uma vez só", () => {
    expect(filtrosLigados({})).toBe(0);
    expect(filtrosLigados({ de: "2026-12-01", ate: "2026-12-31", clienteId: "c1" })).toBe(2);
  });
});

describe("a ordem", () => {
  it("padrão: o agendamento mais novo em cima (como no Field), sem agendamento no fim, desempate estável", () => {
    expect(ordemAtividades({})).toEqual({ sort: "agendamento", dir: "desc" });
    expect(orderByAtividades({})).toEqual([{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }, { id: "asc" }]);
  });
  it("identificador e cliente sobem por padrão; campo desconhecido volta ao padrão", () => {
    expect(orderByAtividades({ sort: "identificador" })[0]).toEqual({ ordemServico: { numero: "asc" } });
    expect(orderByAtividades({ sort: "cliente", dir: "desc" })[0]).toEqual({ ordemServico: { cliente: { nome: "desc" } } });
    expect(ordemAtividades({ sort: "x" }).sort).toBe("agendamento");
  });
});

describe("a linha", () => {
  const base: AtividadeDoBanco = {
    id: "a1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2026-12-11T13:00:00Z"), semHorario: false, arquivadaEm: null,
    tecnico: { nome: "Rafael Moura", avatar: null }, tipoOs: { nome: "Preventiva" },
    ordemServico: {
      id: "os1", numero: "OS-1272", status: "AGENDADA", chamadoNumero: null, cliente: { nome: "Colégio NH Ltda", nomeFantasia: "Colégio Novo Horizonte" },
      unidade: { nome: "Matriz", logradouro: "Rua das Flores", numero: "100", cidade: "Curitiba", estado: "PR" },
    },
  };
  it("Identificador, cliente (nome fantasia), localização (a unidade) e o endereço dela", () => {
    const l = linhaAtividade(base);
    expect(l).toMatchObject({ id: "a1", osId: "os1", identificador: "OS-1272", cliente: "Colégio Novo Horizonte", localizacao: "Matriz", endereco: "Rua das Flores, 100 — Curitiba/PR", colaborador: "Rafael Moura", arquivada: false });
    expect(linhaAtividade({ ...base, ordemServico: { ...base.ordemServico, chamadoNumero: "CH-9", unidade: null } })).toMatchObject({ identificador: "CH-9", localizacao: null, endereco: null });
  });
  it("a visita da OS cancelada aparece como Cancelada, mesmo gravada como Agendada", () => {
    expect(linhaAtividade(base).situacao).toBe("AGENDADA");
    expect(linhaAtividade({ ...base, ordemServico: { ...base.ordemServico, status: "CANCELADA" } }).situacao).toBe("CANCELADA");
  });
  it("Data do agendamento no relógio de Brasília; sem horário mostra só o dia; sem data diz isso", () => {
    expect(textoAgendamento("2026-12-11T13:00:00.000Z", false, formatarData)).toBe("11/12/2026 10:00");
    expect(textoAgendamento("2026-12-11T15:00:00.000Z", true, formatarData)).toBe("11/12/2026 (sem horário)");
    expect(textoAgendamento(null, false, formatarData)).toBe("Sem agendamento");
  });
});

describe("Otimizador de rotas", () => {
  const p = (id: string, lat: number | null, lng: number | null, hora: string, colab = "t1") => ({
    id, osId: `os-${id}`, identificador: id, cliente: "C", localizacao: null, agendada: `2026-12-11T${hora}:00.000Z`, lat, lng,
    colaboradorId: colab, colaborador: colab === "t1" ? "Rafael" : "Ana",
  });

  it("distância em linha reta (haversine)", () => {
    expect(distanciaKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
    expect(kmDaRota([{ lat: 0, lng: 0 }])).toBe(0);
  });

  it("a primeira visita fica; as outras vão na ordem que anda menos", () => {
    // em linha: 0 → 3 → 1 → 2 (ida e volta) vira 0 → 1 → 2 → 3
    const pontos = [{ id: "a", lat: 0, lng: 0 }, { id: "d", lat: 0, lng: 0.3 }, { id: "b", lat: 0, lng: 0.1 }, { id: "c", lat: 0, lng: 0.2 }];
    const r = ordenarRota(pontos);
    expect(r.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
    expect(kmDaRota(r)).toBeLessThan(kmDaRota(pontos));
  });

  it("uma rota por colaborador; sem posição fica fora da conta e aparece à parte; o link do Maps na ordem sugerida", () => {
    const rotas = rotasDoDia([
      p("A", 0, 0, "10:00"), p("C", 0, 0.2, "11:00"), p("B", 0, 0.1, "12:00"), p("X", null, null, "13:00"),
      p("Z", 1, 1, "09:00", "t2"),
    ]);
    expect(rotas.map((r) => r.colaborador)).toEqual(["Ana", "Rafael"]);
    const rafael = rotas[1];
    expect(rafael.atual.map((x) => x.id)).toEqual(["A", "C", "B", "X"]);
    expect(rafael.sugerida.map((x) => x.id)).toEqual(["A", "B", "C"]);
    expect(rafael.semPosicao.map((x) => x.id)).toEqual(["X"]);
    expect(rafael.kmSugerida).toBeLessThan(rafael.kmAtual);
    expect(rafael.mapa).toContain("origin=0%2C0");
    expect(rafael.mapa).toContain("waypoints=0%2C0.1");
    expect(rafael.mapa).toContain("destination=0%2C0.2");
    expect(rotas[0].mapa).toBeNull(); // uma visita só: não há rota
    expect(linkMapa([])).toBeNull();
  });
});

describe("a tela e as rotas", () => {
  it("o menu Operações tem Atividades (OS › Visualizar), logo depois de Ordens de serviço", () => {
    const menu = ler("components/layout/sidebar.tsx");
    const os = menu.indexOf('href: "/ordens", icone');
    const atv = menu.indexOf('href: "/atividades"');
    expect(os).toBeGreaterThan(0);
    expect(atv).toBeGreaterThan(os);
    expect(menu.slice(atv, atv + 140)).toContain('modulo: "ordens", acao: "visualizar"');
  });

  it("a página confere OS › Visualizar e o Editar abre a OS por cima da lista (a mesma rota interceptada da lista de OS)", () => {
    expect(ler("app/(dashboard)/atividades/page.tsx")).toContain('pode(u.permissoes, "ordens", "visualizar", u.role)');
    expect(ler("app/(dashboard)/atividades/layout.tsx")).toContain("data-lista-sob-painel");
    expect(ler("app/(dashboard)/atividades/@camada/(..)ordens/[id]/page.tsx")).toContain('from "../../../../ordens/@camada/(.)[id]/page"');
    expect(fs.existsSync(path.join(raiz, "app/(dashboard)/atividades/@camada/default.tsx"))).toBe(true);
  });

  it("o alto da lista no cabeçalho padrão (Ver hoje na faixa, Exportar e Otimizador no Mais opções); clicar na linha abre a OS (17/12, OP M4)", () => {
    const tela = ler("components/atividades/atividades-lista-client.tsx");
    for (const b of ["<CabecalhoLista", "<BotaoFiltros", "<FiltrosAplicados", "data-ver-hoje", "data-exportar-atividades", "<OtimizadorRotas", "data-otimizador", 'href="/ordens/nova"']) expect(tela).toContain(b);
    expect(tela).not.toContain("data-atualizar-atividades"); // a lista se atualiza sozinha (useAtualizarSozinha)
    // antes a linha só marcava e nada mais fazia (OP M4): agora abre a OS, como o lápis
    expect(tela).not.toContain("setMarcada");
    expect(tela).toContain("href: hrefOs(a),");
    for (const c of ['"identificador"', '"agendamento"', '"cliente"', '"localizacao"', '"editar"']) expect(tela).toContain(`id: ${c}`);
  });

  it("Exportar e Otimizador conferem OS › Visualizar", () => {
    for (const r of ["app/api/atividades/export/route.ts", "app/api/atividades/otimizador/route.ts"]) {
      expect(ler(r)).toContain('exigirPermissao("ordens", "visualizar")');
    }
    // o "Ver só os próprios" de OS vale na lista, na planilha e no Otimizador
    expect(ler("lib/atividades/lista-server.ts").match(/filtroOrdens\(quem\)/g)).toHaveLength(1);
    expect(ler("lib/atividades/lista-server.ts").match(/await whereDaLista\(empresaId, sp, agora, quem\)/g)).toHaveLength(2); // a lista e a planilha pelo mesmo filtro
    expect(ler("app/api/atividades/otimizador/route.ts")).toContain("filtroOrdens(session.user)");
  });
});

describe("VO-37: buscar pelo número não derruba o escopo \"Ver só os próprios\"", () => {
  it("o OR do escopo fica e a busca entra num AND", () => {
    const escopo = { OR: [{ vendedorId: "u1" }, { criadoPorId: "u1" }] };
    const w = whereAtividades("emp", { numero: "CH-5" }, AGORA, escopo) as any;
    expect(w.ordemServico.OR).toEqual(escopo.OR);
    expect(w.ordemServico.AND).toEqual([{ OR: [{ numero: { contains: "CH-5", mode: "insensitive" } }, { chamadoNumero: { contains: "CH-5", mode: "insensitive" } }] }]);
  });
});
