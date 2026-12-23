/**
 * Auditoria de padrão Field, lote 7 (docs/os-field/auditoria/lote7.md): os atalhos do dia a dia do despachante no
 * computador. Abrir a OS com o cliente ao telefone (achar o cliente pelo número), achar o técnico mais perto, avisar o
 * cliente da visita, imprimir a rota e fechar as OS do dia (a lista "OS a conferir" abre a OS já na conferência).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { linkTecnicosMaisPerto, ordenarPorDistancia, textoDistancia } from "@/lib/operacao/mais-perto";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { mensagemLinkDaOs, textoVisitaAoCliente } from "@/lib/os/ficha/compartilhar";
import { diaPorExtenso, htmlDaRotaImpressa } from "@/lib/atividades/rota-impressa";

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("lote 7: técnicos mais perto da OS", () => {
  const os = { osId: "os1", rotulo: "OS-1256", lat: -16.6869, lng: -49.2648 };
  const t = (nome: string, lat: number, lng: number) => ({ nome, posicao: { lat, lng } });

  it("ordena do mais perto ao mais longe e mostra a distância", () => {
    const lista = [t("Longe", -16.75, -49.3), t("Perto", -16.69, -49.265), t("Meio", -16.70, -49.27)];
    expect(ordenarPorDistancia(lista, os).map((x) => x.nome)).toEqual(["Perto", "Meio", "Longe"]);
    expect(lista[0].nome).toBe("Longe"); // não muda a lista recebida
    expect(textoDistancia(os, { lat: -16.6869, lng: -49.2648 })).toBe("a 0 m da OS-1256");
    expect(textoDistancia(os, { lat: -16.70, lng: -49.27 })).toMatch(/^a 1,\d km da OS-1256$/);
  });

  it("o botão da OS leva ao Mapa e o Mapa só lê a OS da própria empresa", () => {
    expect(linkTecnicosMaisPerto("abc")).toBe("/mapa?perto=abc");
    const ficha = ler("components/os/ficha/geral-field.tsx");
    expect(ficha).toContain('titulo="Técnicos mais perto"');
    expect(ficha).toContain('pode("equipes", "gerenciar")');
    const pagina = ler("app/(dashboard)/mapa/page.tsx");
    expect(pagina).toMatch(/where: \{ id: osId, empresaId \}/);
    expect(ler("components/mapa/mapa-client.tsx")).toContain("ordenarPorDistancia(com, ponto)");
  });
});

describe("lote 7: cliente ao telefone na Nova OS", () => {
  it("o telefone vai ao lado do nome e o fim do número acha o cliente", () => {
    const o = CLIENTE.opcaoComTelefone({ id: "c1", nome: "Clínica Vitta Diagnósticos Ltda", nomeFantasia: "Clínica Vitta", telefone: "(62) 90000-1040", celular: "(62) 98888-0001" });
    expect(o.label).toBe("Clínica Vitta");
    expect(o.descricao).toBe("Clínica Vitta Diagnósticos Ltda · (62) 98888-0001 · (62) 90000-1040");
    // a pesquisa do seletor procura no rótulo e na descrição
    expect(`${o.label} ${o.descricao}`.toLowerCase()).toContain("1040");
    expect(CLIENTE.opcaoComTelefone({ id: "c2", nome: "Sem Fone" }).descricao).toBeUndefined();
    expect(CLIENTE.opcaoComTelefone({ id: "c3", nome: "Mesmo", telefone: "1", celular: "1" }).descricao).toBe("1");
  });

  it("o campo único de cliente, o da Nova OS, acha pelo telefone e mostra o número que bateu", async () => {
    expect(ler("app/(dashboard)/ordens/nova/page.tsx")).toContain("<ClienteCombobox");
    const { filtrarClientes, foneAchado } = await import("@/components/cadastros/campo-cadastro");
    const lista = [{ nome: "Clínica Fictícia", cpfCnpj: "11222333000181", fones: ["(62) 98888-0001", "(62) 90000-1040"] }, { nome: "Hotel 1040", cpfCnpj: null }];
    const nomes = (b: string) => filtrarClientes(lista, b).lista.map((c) => c.nome);
    expect(nomes("1040").sort()).toEqual(["Clínica Fictícia", "Hotel 1040"]);
    expect(nomes("(62) 90000-1040")).toEqual(["Clínica Fictícia"]);
    expect(foneAchado(lista[0], "1040")).toBe("(62) 90000-1040");
    expect(foneAchado(lista[0], "10")).toBeNull(); // número curto demais acharia quase todos
    expect(nomes("clinica 1040")).toEqual([]);
  });
  it("o telefone só vai para quem lê a lista completa de clientes (D16: quem só abre OS recebe a mínima)", () => {
    const rota = ler("app/api/escolha-cadastro/route.ts");
    expect(rota).toContain('LER_PAPEL_CLIENTE.filter(([m]) => m !== "ordens")');
    expect(ler("app/api/clientes/route.ts")).toMatch(/CAMPOS_LISTA = \{[^}]*celular: true/);
  });
});

describe("lote 7: avisar o cliente da visita", () => {
  it("a mensagem do link diz o dia e a hora da próxima visita", () => {
    const visita = textoVisitaAoCliente(new Date("2026-12-31T11:00:00Z"));
    expect(visita).toBe("31/12 às 08:00");
    expect(textoVisitaAoCliente(new Date("2026-12-31T15:00:00Z"), true)).toBe("31/12");
    const m = mensagemLinkDaOs({ contato: "Ana Souza", numeroOs: "OS-1256", empresa: "Polar", url: "https://x/y", tipo: "portal", visita });
    expect(m).toBe("Ana, visita agendada para 31/12 às 08:00. Segue o link para ver o andamento da OS-1256:\nhttps://x/y\n\nPolar");
    expect(mensagemLinkDaOs({ numeroOs: "OS-1", empresa: "P", url: "u", tipo: "portal", visita: "31/12" })).toBe("Visita agendada para 31/12. Segue o link para ver o andamento da OS-1:\nu\n\nP");
    expect(mensagemLinkDaOs({ numeroOs: "OS-1", empresa: "P", url: "u", tipo: "relatorio" })).toBe("Segue o link para ver o relatório da OS-1:\nu\n\nP");
  });

  it("o servidor procura a próxima visita só na própria empresa", () => {
    const s = ler("lib/os/compartilhar-server.ts");
    expect(s).toMatch(/where: \{ empresaId, ordemServicoId: osId, status: "AGENDADA", arquivadaEm: null/);
  });
});

describe("lote 7: imprimir a rota", () => {
  const rota = {
    colaboradorId: "t1", colaborador: "Carla <Teste>", kmAtual: 5, kmSugerida: 3.2, mapa: null,
    atual: [], semPosicao: [{ id: "a3", osId: "o3", identificador: "OS-3", cliente: "Sem Mapa", localizacao: null, agendada: "2026-12-22T17:00:00Z", lat: null, lng: null }],
    sugerida: [
      { id: "a1", osId: "o1", identificador: "OS-1", cliente: "Cliente & Cia", localizacao: "Matriz", agendada: "2026-12-22T11:00:00Z", lat: 1, lng: 1 },
      { id: "a2", osId: "o2", identificador: "OS-2", cliente: "Outro", localizacao: null, agendada: "2026-12-22T13:00:00Z", lat: 2, lng: 2 },
    ],
  };

  it("monta a folha na ordem sugerida, com tudo escapado", () => {
    const html = htmlDaRotaImpressa([rota], "2026-12-22");
    expect(diaPorExtenso("2026-12-22")).toBe("22/12/2026");
    expect(html).toContain("<title>Rotas de 22/12/2026</title>");
    expect(html).toContain("Carla &lt;Teste&gt;");
    expect(html).toContain("Cliente &amp; Cia · Matriz");
    expect(html.indexOf("OS-1")).toBeLessThan(html.indexOf("OS-2"));
    expect(html).toContain("<strong>08:00</strong>");
    expect(html).toContain("Sem posição no cadastro do local: 14:00 OS-3");
    expect(html).toContain("3,2 km em linha reta");
    expect(htmlDaRotaImpressa([{ ...rota, kmSugerida: 0 }], "2026-12-22")).not.toContain("0 km");
    expect(htmlDaRotaImpressa([], "2026-12-22")).toContain("Nenhuma visita por fazer neste dia.");
  });

  it("o Otimizador tem o Imprimir", () => {
    const o = ler("components/atividades/otimizador-rotas.tsx");
    expect(o).toContain("data-imprimir-rotas");
    expect(o).toContain("htmlDaRotaImpressa(rotas, dia)");
  });
});

describe("lote 7: fechar as OS do dia", () => {
  it("da lista \"OS a conferir\" a OS abre já na conferência", () => {
    const l = ler("components/ordens/ordens-lista-client.tsx");
    expect(l).toContain('sp.get("conferencia") === FILTRO_MATERIAIS_A_CONFERIR ? `/ordens/${id}?conferir=1`');
    expect(l).not.toContain("href={`/ordens/${os.id}`}");
  });
});
