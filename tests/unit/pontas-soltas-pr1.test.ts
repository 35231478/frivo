/**
 * PONTAS SOLTAS DO ESCRITÓRIO (auditoria 05/12), PR 1: o que bloqueia. As regras puras e as ligações no código.
 *
 *  N1  trilha do topo: segmento sem página não é link (antes "/compras", "/veiculos/<id>" e
 *      "/ordens/<id>/atividades" davam 404); a lista de páginas confere com os arquivos reais;
 *  N2  cadastro por foto: "Ver QR" abre a aba do QR na edição do equipamento (antes ia para uma rota inexistente);
 *  C1  Configurações › Usuários: o cartão só aparece para quem gerencia (a API dos usuários exige gerenciar);
 *  E1  veículo: a próxima revisão gravada pela manutenção passa ao formulário (o Salvar não desfaz);
 *  E2  pedido de compra: um jeito só de escrever e ler os números ("1.500" é mil e quinhentos, não 1,5).
 *
 * As telas (C2, C3, F2) estão em pontas-soltas-pr1-ui; a conta a pagar recorrente (F1) em pontas-soltas-pr1-pg.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PAGINAS_DO_PAINEL, temPaginaNoPainel } from "@/lib/navegacao/paginas-painel";
import { gerarBreadcrumb, ehIdDeRegistro } from "@/components/layout/header";
import { itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { proximaRevisaoAposManutencao } from "@/lib/veiculos/revisao";
import { lerNumeroCampo, numeroParaCampo } from "@/lib/compras/pedido";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const ID = "cmwxrblvo00107dr38pvjmc4b";

/* ───────────────────────── N1: trilha do topo ───────────────────────── */

describe("N1: a trilha do topo só faz link do que tem página", () => {
  it("a lista de páginas do painel é a dos arquivos reais (página nova sem entrada quebra aqui)", () => {
    const base = path.join(RAIZ, "app/(dashboard)");
    const reais = (readdirSync(base, { recursive: true }) as string[])
      .map((f) => f.split(path.sep).join("/"))
      .filter((f) => /(^|\/)page\.tsx$/.test(f))
      // Como o Next lê o endereço: grupo "(x)" e camada paralela "@x" não entram; a rota interceptada "(.)[id]" é o
      // mesmo endereço "[id]" (a OS por cima da lista, Field parte 1b)
      // "(..)x" sobe um segmento (as Atividades abrem /ordens/[id] por cima delas: atividades/@camada/(..)ordens/[id])
      .map((f) => "/" + f.replace(/(^|\/)page\.tsx$/, "").split("/").filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@"))
        .reduce<string[]>((acc, s) => (s.startsWith("(..)") && !s.startsWith("(...)") ? [...acc.slice(0, -1), s.slice(4)] : [...acc, s]), [])
        .map((s) => s.replace(/^\(\.{1,3}\)/, "")).map((s) => (/^\[.+\]$/.test(s) ? "[id]" : s)).join("/"))
      .map((r) => (r === "/" ? "/" : r.replace(/\/$/, "")));
    expect([...new Set(reais)].sort()).toEqual([...new Set(PAGINAS_DO_PAINEL)].sort());
  });

  it("os segmentos que davam 404 ficam sem link; os que têm página seguem com link", () => {
    const veiculo = gerarBreadcrumb(`/veiculos/${ID}/editar`);
    expect(veiculo.map((i) => [i.href, i.temPagina])).toEqual([
      ["/veiculos", true], [`/veiculos/${ID}`, false], [`/veiculos/${ID}/editar`, true],
    ]);
    expect(gerarBreadcrumb("/compras/pedidos").map((i) => i.temPagina)).toEqual([false, true]);
    expect(gerarBreadcrumb(`/ordens/${ID}/atividades/${ID}/executar`).map((i) => i.temPagina)).toEqual([true, true, false, false, true]);
    expect(gerarBreadcrumb(`/clientes/${ID}/editar`).every((i) => i.temPagina)).toBe(true);
  });

  it("palavra da rota nunca vira id; caminho fora do painel não tem página", () => {
    expect(temPaginaNoPainel("/clientes/novo", ehIdDeRegistro)).toBe(true);
    expect(temPaginaNoPainel("/rota-que-nao-existe", ehIdDeRegistro)).toBe(false);
  });

  it("o cabeçalho desenha o segmento sem página como texto, sem Link", () => {
    const h = fonte("components/layout/header.tsx");
    expect(h).toContain("temPaginaNoPainel(acc, ehIdDeRegistro)");
    expect(h).toContain("data-trilha-sem-pagina");
  });
});

/* ───────────────────────── N2: Ver QR ───────────────────────── */

describe("N2: o cadastro por foto leva ao QR do equipamento salvo", () => {
  it("EQP-01 (09/12): o link é a ficha com o 'QR Code' já aberto; a aba QR da edição saiu", () => {
    expect(fonte("components/equipamentos/cadastro-por-foto.tsx")).toContain("href={urlQrDoEquipamento(salvo.id)}");
    expect(fonte("components/equipamentos/cadastro-por-foto.tsx")).not.toContain("aba=qrcode");
    expect(PAGINAS_DO_PAINEL).toContain("/equipamentos/[id]");
  });
});

/* ───────────────────────── C1: cartão Usuários ───────────────────────── */

describe("C1: Configurações › Usuários só para quem gerencia", () => {
  const usuarios = itemConfig("usuarios")!;
  it("quem só visualiza Configurações não vê o cartão (a API negaria tudo)", () => {
    expect(podeVerItemConfig(usuarios, montarPermissoes({ configuracoes: ["visualizar"] }), "OPERADOR")).toBe(false);
  });
  it("quem gerencia vê; o administrador vê", () => {
    expect(podeVerItemConfig(usuarios, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), "OPERADOR")).toBe(true);
    expect(podeVerItemConfig(usuarios, permissoesTotais(), "ADMIN")).toBe(true);
  });
});

/* ───────────────────────── E1: próxima revisão ───────────────────────── */

describe("E1: a manutenção registrada atualiza a próxima revisão no formulário do veículo", () => {
  const atual = { proximaRevisaoKm: "50000", proximaRevisaoData: "2026-12-01" };
  it("a manutenção com próxima data e km passa os dois ao formulário", () => {
    expect(proximaRevisaoAposManutencao(atual, { proximaKm: "60000", proximaData: "2027-06-01" })).toEqual({ proximaRevisaoKm: "60000", proximaRevisaoData: "2027-06-01" });
  });
  it("vazio mantém o que estava (o mesmo que o servidor faz)", () => {
    expect(proximaRevisaoAposManutencao(atual, { proximaKm: "", proximaData: "" })).toEqual(atual);
    expect(proximaRevisaoAposManutencao(atual, { proximaKm: "61000" })).toEqual({ ...atual, proximaRevisaoKm: "61000" });
  });
  it("o painel de manutenções avisa o formulário depois do registro", () => {
    const f = fonte("components/forms/veiculo-form.tsx");
    expect(f).toContain("onRegistrada={(nova) => setForm((f) => ({ ...f, ...proximaRevisaoAposManutencao(f, nova) }))}");
    expect(f).toContain("onRegistrada({ proximaKm: m.proximaKm, proximaData: m.proximaData })");
  });
});

/* ───────────────────────── E2: números do pedido ───────────────────────── */

describe("E2: pedido de compra, um jeito só de escrever e ler os números", () => {
  it("a sugestão entra sem milhar: 1500 vira \"1500\", 2,5 vira \"2,5\"", () => {
    expect(numeroParaCampo(1500)).toBe("1500");
    expect(numeroParaCampo(2.5)).toBe("2,5");
    expect(numeroParaCampo(0.1 + 0.2)).toBe("0,3");
  });
  it("a leitura entende o jeito brasileiro", () => {
    expect(lerNumeroCampo("1.500")).toBe(1500);
    expect(lerNumeroCampo("1.500,25")).toBe(1500.25);
    expect(lerNumeroCampo("2,5")).toBe(2.5);
    expect(lerNumeroCampo("2.5")).toBe(2.5);
    expect(lerNumeroCampo(" 12 ")).toBe(12);
  });
  it("texto que não é número é null (o salvar recusa com mensagem, nada de NaN no banco)", () => {
    expect(lerNumeroCampo("")).toBeNull();
    expect(lerNumeroCampo("abc")).toBeNull();
    expect(lerNumeroCampo("1,2,3")).toBeNull();
    expect(lerNumeroCampo("10 un")).toBeNull();
  });
  it("o que a tela escreve, a tela lê de volta igual", () => {
    for (const n of [1, 1500, 2.5, 1234.567, 0.125]) expect(lerNumeroCampo(numeroParaCampo(n))).toBe(n);
  });
  it("o editor usa a regra (e não Number(…replace) solto)", () => {
    const f = fonte("components/compras/editor-pedido.tsx");
    expect(f).not.toMatch(/Number\([^)]*\.replace\(",", "\."\)\)/);
    expect(f).toContain("numeroParaCampo(sg.faltam)");
  });
});
