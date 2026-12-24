/**
 * Auditoria de padrão Field, lote 7 (docs/os-field/auditoria/lote7.md): os atalhos do dia a dia do despachante no
 * computador. Abrir a OS com o cliente ao telefone (achar o cliente pelo número), achar o técnico mais perto, avisar o
 * cliente da visita, imprimir a rota e fechar as OS do dia (a lista "OS a conferir" abre a OS já na conferência).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { linkTecnicosMaisPerto, ordenarPorDistancia, textoDistancia } from "@/lib/operacao/mais-perto";
import { filtrarClientes } from "@/components/cadastros/campo-cadastro";
import { telefonesDoCadastro } from "@/lib/clientes/escolha";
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
    // 24/12: quem gerencia a equipe ou tem só a consulta (lib/operacao/mapa-acesso)
    expect(ficha).toContain('PERMISSOES_MAPA.some(([m, a]) => pode(m, a))');
    const pagina = ler("app/(dashboard)/mapa/page.tsx");
    expect(pagina).toMatch(/where: \{ id: osId, empresaId \}/);
    expect(ler("components/mapa/mapa-client.tsx")).toContain("ordenarCandidatos(com, ponto, candidatos, agora)");
  });
});

describe("lote 7: cliente ao telefone na Nova OS", () => {
  const vitta = { nome: "Clínica Vitta Diagnósticos Ltda", nomeFantasia: "Clínica Vitta", cpfCnpj: "88712044000196", telefones: ["(62) 98888-0001", "(62) 90000-1040"] };
  const semFone = { nome: "Sem Fone", nomeFantasia: null, cpfCnpj: null };
  const acha = (busca: string) => filtrarClientes([semFone, vitta], busca).lista.map((c) => c.nome);

  it("o fim do número acha o cliente, no telefone e no celular, com ou sem pontuação", () => {
    for (const b of ["1040", "0001", "98888-0001", "(62) 98888-0001", "+55 62 90000 1040", "62900001040", "vitta 1040"]) expect(acha(b), b).toEqual([vitta.nome]);
    expect(acha("9999")).toEqual([]);
    expect(acha("62")).toEqual([]); // o DDD sozinho acharia a cidade inteira
    expect(acha("sem 1040")).toEqual([]);
  });

  it("celular e telefone do cadastro, sem vazio e sem repetir", () => {
    expect(telefonesDoCadastro({ telefone: "(62) 90000-1040", celular: " (62) 98888-0001 " })).toEqual(["(62) 98888-0001", "(62) 90000-1040"]);
    expect(telefonesDoCadastro({ telefone: "1", celular: "1" })).toEqual(["1"]);
    expect(telefonesDoCadastro({ telefone: null, celular: "" })).toEqual([]);
  });

  it("a Nova OS usa o campo único, no papel cliente", () => {
    expect(ler("app/(dashboard)/ordens/nova/page.tsx")).toContain("<ClienteCombobox");
    expect(ler("components/ui/cliente-combobox.tsx")).toContain('<CampoCadastro papel="cliente"');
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
    atual: [], feitas: [], foraDoMapa: 0, semPosicao: [{ id: "a3", osId: "o3", identificador: "OS-3", cliente: "Sem Mapa", localizacao: null, agendada: "2026-12-22T17:00:00Z", lat: null, lng: null }],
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
