import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { ehIdDeCliente, PAGINAS_FIXAS_CLIENTES } from "@/lib/clientes/painel";
import { destinoDoX } from "@/components/listagem/painel-sobre-lista";
import { instanteDoAtendimento, porDia, separarAtividades } from "@/lib/clientes/atendimentos";

const fonte = (p: string) => readFileSync(p, "utf8");
const D = "app/(dashboard)/clientes";

describe("cliente por cima da lista (como no Field)", () => {
  it("Novo cliente é página fixa: aparece no lugar da lista, sem painel", () => {
    expect(PAGINAS_FIXAS_CLIENTES).toContain("novo");
    expect(ehIdDeCliente("novo")).toBe(false);
    expect(ehIdDeCliente("ckx123")).toBe(true);
    expect(ehIdDeCliente("")).toBe(false);
    expect(fonte(`${D}/@camada/(.)[id]/page.tsx`)).toMatch(/PaginaFixaNoLugarDaLista><NovoClientePage searchParams=\{props\.searchParams\} \/>/);
  });

  it("as rotas da camada: interceptada (ficha e edição), lista por baixo no link direto, vazia no resto", () => {
    for (const f of ["layout.tsx", "@camada/default.tsx", "@camada/page.tsx", "@camada/[...resto]/page.tsx", "@camada/[id]/page.tsx", "@camada/(.)[id]/page.tsx", "@camada/(.)[id]/editar/page.tsx", "@camada/(.)[id]/loading.tsx"]) {
      expect(existsSync(`${D}/${f}`), f).toBe(true);
    }
    expect(fonte(`${D}/layout.tsx`)).toMatch(/data-lista-sob-painel/);
    expect(fonte(`${D}/@camada/[id]/page.tsx`)).toMatch(/<div inert aria-hidden className="print:hidden" data-lista-sob-cliente>/);
    // a ficha sempre no painel (aberta pela lista ou por link); o X volta à lista de clientes
    expect(fonte(`${D}/[id]/page.tsx`)).toMatch(/<PainelSobreLista titulo=\{[^}]+\} rotaLista=\{ROTA_LISTA_CLIENTES\}><ClienteForm consulta/);
  });

  it("o X volta à lista como estava (com os filtros), ou à lista sem filtros", () => {
    expect(destinoDoX("/clientes", "/clientes?segmento=CONDOMINIO&pagina=2")).toBe("/clientes?segmento=CONDOMINIO&pagina=2");
    expect(destinoDoX("/clientes", "/clientes")).toBe("/clientes");
    expect(destinoDoX("/clientes", null)).toBe("/clientes");
    // um endereço que não é o da lista (a edição, outra tela) não serve
    expect(destinoDoX("/clientes", "/clientes/abc/editar")).toBe("/clientes");
    expect(destinoDoX("/clientes", "/ordens")).toBe("/clientes");
  });

  // Tela única (22/12): Imprimir e Inativar foram para "Mais opções" do cadastro aberto (com Orçar, Vender e Excluir)
  it("topo: Atualizado, Mais opções (Imprimir, Inativar sem apagar) e o X dentro do painel", () => {
    const cab = fonte("components/clientes/cabecalho-cliente.tsx");
    expect(cab).toMatch(/Atualizado \{formatarData\(atualizadoEm, "dd\/MM\/yyyy HH:mm"\)\}/);
    // um X só à vista: ao lado do nome no celular, no fim das ações no computador
    expect(cab.match(/<BotaoFechar fechar=\{painel\.fechar\}/g)).toHaveLength(2);
    expect(cab).toMatch(/onClick=\{fechar\}[^>]*data-fechar-cliente/);
    const mais = fonte("components/clientes/mais-acoes-cliente.tsx");
    // IN-17: a ficha imprime ("Exportar" na lista baixa xlsx)
    expect(mais).toContain("href={`/clientes/${id}/ficha`}");
    expect(mais).toMatch(/Imprimir/);
    // IN-20 (decisão do Edione, 17/12): o cliente se inativa, como os locais e os contatos (rótulos padrão do botão)
    expect(mais).not.toMatch(/rotuloInativar=|rotuloReativar=|rquivad/);
    expect(mais).toMatch(/textoInativar=\{TEXTO_INATIVAR_CLIENTE\}/);
    expect(fonte("components/forms/cliente-form.tsx")).toMatch(/<MaisAcoesCliente /);
    expect(fonte("lib/clientes/cabecalho.ts")).toMatch(/TEXTO_INATIVAR_CLIENTE = "O cadastro sai da lista e fica na situação Inativo\. Nada é apagado/);
  });

  it("abas na consulta: Geral, Anexos e Histórico (com o antigo Atendimento, IN-20); depois Portal e Comunicação", () => {
    const form = fonte("components/forms/cliente-form.tsx");
    const bloco = form.slice(form.indexOf("const ABAS = ["), form.indexOf("];", form.indexOf("const ABAS = [")));
    const ids = [...bloco.matchAll(/id: "(\w+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["geral", "documentos", "historico", "portal", "comunicacao"]);
    // o link antigo ?aba=atendimento abre o Histórico
    expect(form).toMatch(/ABA_ANTIGA: Record<string, string> = \{ relacionamento: "historico", atendimento: "historico" \}/);
    expect(bloco).toMatch(/label: "Geral"/);
    // o link antigo ?aba=enderecos abre a Geral (os locais estão nela)
    expect(form).toMatch(/consulta && abaPedida0 === "enderecos" \? "geral"/);
  });

  it("Geral: Dados do cliente e Dados da localização à esquerda; Contatos à direita; os dados do Frivo depois", () => {
    const form = fonte("components/forms/cliente-form.tsx");
    const geral = form.slice(form.indexOf("data-geral-field"), form.indexOf("<FichaCliente cliente={initialData!} layoutField />"));
    expect(geral.indexOf("<DadosDoClienteField")).toBeGreaterThan(0);
    expect(geral.indexOf("Dados da localização")).toBeGreaterThan(geral.indexOf("<DadosDoClienteField"));
    expect(geral.indexOf("<UnidadesManager")).toBeGreaterThan(geral.indexOf("Dados da localização"));
    expect(geral.indexOf("data-contatos-cliente")).toBeGreaterThan(geral.indexOf("<UnidadesManager"));
    expect(geral).toMatch(/<ContatosManager/);
    expect(geral.indexOf("<ProximaManutencao")).toBeGreaterThan(geral.indexOf("<ContatosManager"));
  });

  it("Geral: a imagem e os marcadores na mesma linha; Próxima manutenção na coluna dos contatos", () => {
    const dados = fonte("components/clientes/dados-cliente-field.tsx");
    const linha = dados.slice(dados.indexOf("data-imagem-e-marcadores"), dados.indexOf("<CamposDaGeral cliente"));
    expect(linha).toContain("<LogoUpload aoLado");
    expect(linha).toContain("<MarcadoresOs");
    const form = fonte("components/forms/cliente-form.tsx");
    expect(form.indexOf("data-manutencao-cliente")).toBeGreaterThan(form.indexOf("data-contatos-cliente"));
    expect(form.indexOf("data-manutencao-cliente")).toBeLessThan(form.indexOf("data-outros-dados-cliente"));
  });
});

describe("aba Atendimento: a linha do tempo", () => {
  const d = (s: string) => new Date(s);
  it("o instante do cartão: a conclusão (concluída), o agendado ou, sem os dois, quando foi criada", () => {
    const criadoEm = d("2026-11-01T10:00:00Z");
    expect(instanteDoAtendimento({ status: "CONCLUIDA", concluidaEm: d("2026-12-04T17:10:00Z"), dataAgendada: d("2026-12-04T12:00:00Z"), criadoEm })).toEqual(d("2026-12-04T17:10:00Z"));
    expect(instanteDoAtendimento({ status: "CONCLUIDA", concluidaEm: null, dataAgendada: d("2026-12-03T12:00:00Z"), criadoEm })).toEqual(d("2026-12-03T12:00:00Z"));
    expect(instanteDoAtendimento({ status: "AGENDADA", concluidaEm: null, dataAgendada: d("2026-12-20T12:00:00Z"), criadoEm })).toEqual(d("2026-12-20T12:00:00Z"));
    expect(instanteDoAtendimento({ status: "AGENDADA", concluidaEm: null, dataAgendada: null, criadoEm })).toEqual(criadoEm);
  });
  it("agrupa por dia na ordem que veio", () => {
    const itens = [{ quando: "2026-12-04T17:00:00Z" }, { quando: "2026-12-04T14:00:00Z" }, { quando: "2026-12-02T10:00:00Z" }];
    const g = porDia(itens, (iso) => iso.slice(0, 10));
    expect(g.map((x) => [x.dia, x.itens.length])).toEqual([["2026-12-04", 2], ["2026-12-02", 1]]);
  });
  it("separa as próximas (a mais perto primeiro, sem data no fim), as feitas (a mais nova primeiro) e as canceladas", () => {
    const a = (id: string, status: string, quando: string, semData = false) => ({ id, status: status as "AGENDADA", quando, semData });
    const r = separarAtividades([a("marco", "AGENDADA", "2027-03-10"), a("nova", "CONCLUIDA", "2026-12-10"), a("semdata", "AGENDADA", "2026-11-01", true), a("velha", "CONCLUIDA", "2026-10-20"),
      a("agora", "EM_ANDAMENTO", "2026-12-24"), a("janeiro", "AGENDADA", "2027-01-11"), a("caiu", "CANCELADA", "2026-12-01")]);
    expect(Object.values(r).map((g) => g.map((x) => x.id))).toEqual([["agora", "janeiro", "marco", "semdata"], ["nova", "velha"], ["caiu"]]);
  });
  it("a rota é só leitura, confere o cliente da empresa e o escopo das OS", () => {
    const rota = fonte("app/api/clientes/[id]/atendimentos/route.ts");
    expect(rota).toMatch(/export async function GET/);
    expect(rota).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(rota).toMatch(/exigirPermissao\("clientes", "visualizar"\)/);
    expect(rota).toMatch(/pode\(u\.permissoes, "ordens", "visualizar", u\.role\)/);
    expect(rota).toMatch(/daOs = \{ empresaId: u\.empresaId, clienteId: id, \.\.\.filtroOrdens\(u\)/);
  });
});
