/**
 * Frivo IA, Fase 6, sem banco: os NÍVEIS DE AUTONOMIA e as regras de SUA SEMANA.
 *  - dinheiro, nota, boleto e mensagem ao cliente param no nível 2, na leitura, na gravação e na conferência;
 *  - só gerar as OS do PMOC chega ao 3 (é o único com rotina); o padrão é 2; tipo desconhecido é ignorado;
 *  - os cartões: dias úteis da agenda, técnicos livres, equipamento com Atenção repetida, o que já pode ir para a fatura;
 *  - o registro da leitura leva os números; textos sem cara de IA.
 */
import { describe, expect, it } from "vitest";
import {
  AUTONOMIA, AUTONOMIA_DA_ACAO, MAPA_PADRAO, NIVEL_PADRAO, ROTULO_NIVEL, TIPOS_AUTONOMIA, mapaDeLinhas, motivoDoTeto, nivelEfetivo,
  tetoDoTipo, textoMudanca, validarMudanca,
} from "@/lib/ia/autonomia";
import { TIPOS_ACAO } from "@/lib/ia/acoes-token";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import {
  CARTOES, IDS_CARTAO, SEM_ACAO, cabecaDoItem, detalheLivre, diasUteis, equipamentosRepetidos, rotuloDia, selecaoProntaDoCliente,
  tecnicosLivres, textoRegistro,
} from "@/lib/ia/semana";
import { abrirValido } from "@/lib/ia/proposta";
import { propostasDosResultados, semSelo } from "@/lib/ia/proposta";

describe("níveis de autonomia: o teto", () => {
  it("dinheiro, nota, boleto e mensagem ao cliente: no máximo 2", () => {
    for (const t of TIPOS_AUTONOMIA) {
      const n = AUTONOMIA[t].natureza;
      if (n.some((x) => x === "dinheiro" || x === "nota" || x === "boleto" || x === "mensagem")) expect(tetoDoTipo(t), t).toBe(2);
    }
    expect(tetoDoTipo("faturar_mes")).toBe(2);
    expect(tetoDoTipo("lembrete_cobranca")).toBe(2);
    expect(tetoDoTipo("criar_cobranca")).toBe(2);
    expect(tetoDoTipo("renovar_contrato")).toBe(2);
  });

  it("só gerar as OS do PMOC chega ao 3; o resto para no 2 por falta de rotina", () => {
    expect(TIPOS_AUTONOMIA.filter((t) => tetoDoTipo(t) === 3)).toEqual(["gerar_os_pmoc"]);
    expect(motivoDoTeto("gerar_os_pmoc")).toBeNull();
    expect(motivoDoTeto("abrir_os")).toMatch(/Sem rotina automática/);
    expect(motivoDoTeto("faturar_mes")).toMatch(/dinheiro/);
    expect(motivoDoTeto("lembrete_cobranca")).toMatch(/Mensagem ao cliente/);
  });

  it("o padrão é 2 e o gravado acima do teto vale o teto (dado antigo ou mexido no banco)", () => {
    expect(NIVEL_PADRAO).toBe(2);
    expect(Object.values(MAPA_PADRAO).every((n) => n === 2)).toBe(true);
    expect(nivelEfetivo("faturar_mes", 3)).toBe(2);
    expect(nivelEfetivo("gerar_os_pmoc", 3)).toBe(3);
    expect(nivelEfetivo("abrir_os", 0)).toBe(0);
    expect(nivelEfetivo("abrir_os", 7)).toBe(2);
    expect(nivelEfetivo("abrir_os", "3")).toBe(2);
    const m = mapaDeLinhas([{ tipo: "faturar_mes", nivel: 3 }, { tipo: "abrir_os", nivel: 1 }, { tipo: "apagar_tudo", nivel: 3 }]);
    expect(m.faturar_mes).toBe(2);
    expect(m.abrir_os).toBe(1);
    expect(Object.keys(m)).toEqual([...TIPOS_AUTONOMIA]);
  });

  it("a mudança pedida é conferida: tipo, nível e teto", () => {
    expect(validarMudanca("faturar_mes", 3)).toEqual({ ok: false, erro: expect.stringMatching(/dinheiro/) });
    expect(validarMudanca("lembrete_cobranca", 3)).toMatchObject({ ok: false });
    expect(validarMudanca("gerar_os_pmoc", 3)).toEqual({ ok: true, tipo: "gerar_os_pmoc", nivel: 3 });
    expect(validarMudanca("abrir_os", 0)).toEqual({ ok: true, tipo: "abrir_os", nivel: 0 });
    expect(validarMudanca("x", 1)).toMatchObject({ ok: false });
    expect(validarMudanca("abrir_os", 1.5)).toMatchObject({ ok: false });
    expect(validarMudanca("abrir_os", -1)).toMatchObject({ ok: false });
    expect(textoMudanca("gerar_os_pmoc", 2, 3)).toBe("Autonomia: Gerar as OS do PMOC de Preparar e confirmar para Fazer e avisar");
  });

  it("toda ação assinada tem tipo de autonomia e permissão de gravar", () => {
    for (const t of TIPOS_ACAO) {
      expect(AUTONOMIA_DA_ACAO[t], t).toBeDefined();
      expect(REQUISITOS_ACAO[t], t).toBeDefined();
      const { exige, exigeUma = [] } = REQUISITOS_ACAO[t];
      expect(exige.length + exigeUma.length, t).toBeGreaterThan(0);
    }
    // o que mexe com dinheiro ou fala com o cliente esconde do técnico
    for (const t of ["criar_cobranca", "faturar_mes", "lembrete_cobranca", "renovar_contrato"] as const) expect(REQUISITOS_ACAO[t].mostraValores, t).toBe(true);
  });

  it("todo cartão tem tipo de autonomia conhecido", () => {
    for (const id of IDS_CARTAO) expect(TIPOS_AUTONOMIA).toContain(CARTOES[id].autonomia);
  });
});

describe("Sua semana: agenda vazia", () => {
  it("dias úteis dos próximos 7 dias, a partir de hoje", () => {
    // 23/12/2026 é quarta
    expect(diasUteis("2026-12-23")).toEqual(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29"]);
    expect(diasUteis("2026-12-26")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(rotuloDia("2026-12-28")).toBe("seg 28/12");
  });

  it("técnicos com dia útil sem visita: quem tem mais dias livres primeiro", () => {
    const uteis = diasUteis("2026-12-23");
    const ocupados = new Map([["t1", new Set(uteis)], ["t2", new Set(["2026-12-23"])]]);
    const r = tecnicosLivres([{ id: "t1", nome: "Ana" }, { id: "t2", nome: "Bruno" }, { id: "t3", nome: "Carla" }], ocupados, uteis);
    expect(r.map((x) => x.nome)).toEqual(["Carla", "Bruno"]);
    expect(detalheLivre(r[0], uteis.length)).toBe("Sem nenhuma visita na semana");
    expect(detalheLivre(r[1], uteis.length)).toBe("Sem visita: qui 24/12, sex 25/12, seg 28/12, ter 29/12");
  });
});

describe("Sua semana: problema repetido", () => {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  it("Atenção em 2 visitas diferentes conta; 2 itens na mesma visita não", () => {
    const r = equipamentosRepetidos([
      { equipamentoId: "e1", atividadeId: "a1", textoItem: "Dreno e bandeja: limpeza", em: d("2026-10-01") },
      { equipamentoId: "e1", atividadeId: "a2", textoItem: "Dreno e bandeja: limpeza", em: d("2026-12-01") },
      { equipamentoId: "e1", atividadeId: "a2", textoItem: "Filtro (lavar)", em: d("2026-12-01") },
      { equipamentoId: "e2", atividadeId: "a3", textoItem: "Dreno", em: d("2026-12-02") },
      { equipamentoId: "e2", atividadeId: "a3", textoItem: "Filtro", em: d("2026-12-02") },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ equipamentoId: "e1", visitas: 2, itens: ["Dreno e bandeja", "Filtro"], ultimaAtividadeId: "a2" });
    expect(cabecaDoItem("Filtro (lavar)")).toBe("Filtro");
  });

  it("mais visitas primeiro; empate, a mais recente", () => {
    const r = equipamentosRepetidos([
      ...["a1", "a2"].map((a, i) => ({ equipamentoId: "e1", atividadeId: a, textoItem: "Dreno", em: d(`2026-11-0${i + 1}`) })),
      ...["b1", "b2"].map((a, i) => ({ equipamentoId: "e2", atividadeId: a, textoItem: "Dreno", em: d(`2026-12-0${i + 1}`) })),
      ...["c1", "c2", "c3"].map((a, i) => ({ equipamentoId: "e3", atividadeId: a, textoItem: "Dreno", em: d(`2026-09-0${i + 1}`) })),
    ]);
    expect(r.map((x) => x.equipamentoId)).toEqual(["e3", "e2", "e1"]);
  });
});

describe("Sua semana: faturamento do mês", () => {
  it("só o que não tem bloqueio; a OS de contrato consolidado só vai junto do contrato", () => {
    expect(selecaoProntaDoCliente([
      { chave: "contrato:c1", valor: 1000, bloqueio: null },
      { chave: "os:o1", valor: 150.1, bloqueio: null, dentroDe: "contrato:c1" },
      { chave: "os:o2", valor: 300, bloqueio: "Sem relatório" },
      { chave: "os:o3", valor: 80.2, bloqueio: null },
    ])).toEqual({ chaves: ["contrato:c1", "os:o1", "os:o3"], valor: 1230.3 });
    expect(selecaoProntaDoCliente([
      { chave: "contrato:c1", valor: 1000, bloqueio: "Contrato sem valor" },
      { chave: "os:o1", valor: 150, bloqueio: null, dentroDe: "contrato:c1" },
    ])).toEqual({ chaves: [], valor: 0 });
    // Mês anterior à entrada do contrato: o cartão não propõe
    expect(selecaoProntaDoCliente([{ chave: "contrato:c1", valor: 1000, bloqueio: null, conferir: true }])).toEqual({ chaves: [], valor: 0 });
  });
});

describe("Sua semana: registro e textos", () => {
  it("o registro leva o número de cada cartão", () => {
    expect(textoRegistro([{ id: "pmoc", numero: 3 }, { id: "devendo", numero: 0, erro: true }])).toBe("Sua semana: PMOC 3 · devendo erro");
    expect(textoRegistro([])).toBe("Sua semana: nenhum cartão");
  });

  it("sem cara de IA nos textos dos cartões e dos níveis", () => {
    const textos = [
      ...IDS_CARTAO.flatMap((id) => [CARTOES[id].titulo, CARTOES[id].vazio]), ...Object.values(SEM_ACAO),
      ...TIPOS_AUTONOMIA.flatMap((t) => [AUTONOMIA[t].rotulo, AUTONOMIA[t].onde, motivoDoTeto(t) ?? ""]), ...Object.values(ROTULO_NIVEL),
    ];
    for (const t of textos) {
      expect(t, t).not.toMatch(/\b(você|pra|Vamos|Olá|Clique aqui)\b|!/);
      expect(t.length, t).toBeLessThan(110);
    }
  });
});

describe("Sua semana: as propostas e o link externo", () => {
  it("o chat aceita a lista `propostas` e tira o selo antes de mandar ao modelo", () => {
    const p = (tipo: string) => ({ tipo, titulo: "T", linhas: ["a"], avisos: [], token: `selo-${tipo}` });
    expect(propostasDosResultados([{ propostas: [p("gerar_os_pmoc"), p("renovar_contrato")] }]).map((x) => x.tipo)).toEqual(["gerar_os_pmoc", "renovar_contrato"]);
    const s = semSelo({ cartoes: [], propostas: [p("faturar_mes")] }) as { propostas: Record<string, unknown>[] };
    expect(s.propostas[0].token).toBeUndefined();
    expect(s.propostas[0].situacao).toBe("aguardando confirmação na tela");
  });

  it("o botão de abrir a mensagem só aceita WhatsApp e e-mail", () => {
    expect(abrirValido("https://wa.me/5511999998888?text=Ol%C3%A1")).toBe(true);
    expect(abrirValido("mailto:cliente@exemplo.com?subject=a&body=b")).toBe(true);
    expect(abrirValido("https://evil.example/wa.me/55")).toBe(false);
    expect(abrirValido("javascript:alert(1)")).toBe(false);
    expect(abrirValido("https://wa.me/abc?text=x")).toBe(false);
  });
});
