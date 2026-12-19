/**
 * Loja de Módulos — PR 1, as regras puras do catálogo (lib/modulos/catalogo.ts):
 *  - o NÚCLEO nunca desliga, aconteça o que acontecer com o banco;
 *  - AUSÊNCIA DE LINHA = LIGADO (a regra que faz este recurso não mudar nada para quem não mexeu);
 *  - DEPENDÊNCIA respeitada nos dois sentidos: desligar arrasta quem depende, ligar exige quem falta;
 *  - o gate só alcança os módulos JÁ MIGRADOS (`gateAtivo`) — a migração é módulo a módulo;
 *  - a TRAVA: o catálogo é coerente com o resto do sistema (ids únicos, rotas e permissões que existem).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ESTADO_PADRAO, MODULOS_CATALOGO, MODULOS_COM_GATE, MODULOS_NUCLEO, MODULOS_OPCIONAIS, MODULOS_PADRAO_DESLIGADO, MSG_MODULO_DESLIGADO,
  avisoDependencia, dependenciasFaltando, dependentesLigados, desligadosDasLinhas, ehModuloNucleo, empresaTemModulo,
  ligadoSemLinha, moduloCatalogo, moduloDaPermissao, moduloDaRotaModular, rotuloModulo,
} from "@/lib/modulos/catalogo";
import { MODULOS as MODULOS_RBAC } from "@/lib/permissoes";

const desligados = (...ids: string[]) => new Set(ids);

/* ═════════ o núcleo ═════════ */

describe("O núcleo nunca desliga", () => {
  it("é a lista combinada — e é a mesma em `ehModuloNucleo`", () => {
    expect([...MODULOS_NUCLEO].sort()).toEqual(
      ["calendario", "clientes", "configuracoes", "dashboard", "equipes", "ordens", "relatorio-os"].sort());
    for (const id of MODULOS_NUCLEO) expect(ehModuloNucleo(id), id).toBe(true);
  });

  it("nem uma linha no banco derruba o núcleo: desligado na tabela, a resposta continua 'tem'", () => {
    // o pior caso: alguém roda um UPDATE na mão desligando tudo
    const tudoFora = desligados(...MODULOS_CATALOGO.map((m) => m.id));
    for (const id of MODULOS_NUCLEO) expect(empresaTemModulo(tudoFora, id), id).toBe(true);
    // e os opcionais, esses sim, ficam fora
    for (const id of MODULOS_OPCIONAIS) expect(empresaTemModulo(tudoFora, id), id).toBe(false);
  });

  it("núcleo não aparece como desligável nem no catálogo nem no gate", () => {
    for (const id of MODULOS_NUCLEO) {
      expect(MODULOS_OPCIONAIS).not.toContain(id);
      expect(moduloCatalogo(id)!.gateAtivo).toBeUndefined();
    }
  });
});

/* ═════════ ausência = ligado ═════════ */

describe("Ausência de linha = módulo ligado", () => {
  it("sem nada desligado, tudo responde 'tem' — é o estado de quem nunca mexeu", () => {
    for (const m of MODULOS_CATALOGO) expect(empresaTemModulo(new Set(), m.id), m.id).toBe(true);
    expect(empresaTemModulo(null, "veiculos")).toBe(true);
    expect(empresaTemModulo(undefined, "compras")).toBe(true);
  });

  it("a exceção: o Atendimento WhatsApp nasce DESLIGADO (vendido à parte) — sem linha, sem estado lido, fora", () => {
    // QA-06: "Leads do site" também (só serve à empresa que tem a calculadora no site)
    // Licitações, fase 1: "Documentos da empresa" e o quadro de Licitações também (vendidos à parte)
    expect(MODULOS_PADRAO_DESLIGADO).toEqual(["leadsSite", "whatsapp", "documentosEmpresa", "licitacoes", "frivoIa"]);
    // Frivo IA (Fase 1, 19/12): vendido à parte, nasce desligado para todas as empresas
    expect(empresaTemModulo(null, "frivoIa")).toBe(false);
    expect(empresaTemModulo(null, "documentosEmpresa")).toBe(false);
    expect(empresaTemModulo(null, "licitacoes")).toBe(false);
    expect(empresaTemModulo(null, "leadsSite")).toBe(false);
    expect(empresaTemModulo(null, "whatsapp")).toBe(false);
    expect(empresaTemModulo(undefined, "whatsapp")).toBe(false);
    // o estado padrão (tabela vazia, ou o banco fora do ar) é ele fora e todo o resto dentro
    expect([...ESTADO_PADRAO]).toEqual(["leadsSite", "whatsapp", "documentosEmpresa", "licitacoes", "frivoIa"]);
    for (const m of MODULOS_CATALOGO) expect(empresaTemModulo(ESTADO_PADRAO, m.id), m.id).toBe(!["whatsapp", "leadsSite", "documentosEmpresa", "licitacoes", "frivoIa"].includes(m.id));
    expect(desligadosDasLinhas([])).toEqual(new Set(["leadsSite", "whatsapp", "documentosEmpresa", "licitacoes", "frivoIa"]));
    // só uma linha ativo = true liga; a linha desligada mantém fora; os outros seguem a regra de sempre
    expect(desligadosDasLinhas([{ modulo: "whatsapp", ativo: true }, { modulo: "leadsSite", ativo: true }, { modulo: "documentosEmpresa", ativo: true }, { modulo: "licitacoes", ativo: true }, { modulo: "frivoIa", ativo: true }])).toEqual(new Set());
    expect(desligadosDasLinhas([{ modulo: "whatsapp", ativo: true }])).toEqual(new Set(["leadsSite", "documentosEmpresa", "licitacoes", "frivoIa"]));
    expect(desligadosDasLinhas([{ modulo: "whatsapp", ativo: false }, { modulo: "veiculos", ativo: false }])).toEqual(new Set(["leadsSite", "whatsapp", "documentosEmpresa", "licitacoes", "frivoIa", "veiculos"]));
    expect(desligadosDasLinhas([{ modulo: "ordens", ativo: false }, { modulo: "whatsapp", ativo: true }, { modulo: "leadsSite", ativo: true }, { modulo: "documentosEmpresa", ativo: true }, { modulo: "licitacoes", ativo: true }, { modulo: "frivoIa", ativo: true }])).toEqual(new Set());
    expect(ligadoSemLinha("licitacoes")).toBe(false);
    expect(ligadoSemLinha("leadsSite")).toBe(false);
    expect(ligadoSemLinha("whatsapp")).toBe(false);
    expect(ligadoSemLinha("frivoIa")).toBe(false);
    expect(ligadoSemLinha("documentosEmpresa")).toBe(false);
    expect(ligadoSemLinha("veiculos")).toBe(true);
  });

  it("id desconhecido nunca bloqueia: dado velho na tabela não esconde tela que existe", () => {
    expect(empresaTemModulo(desligados("modulo-que-nao-existe"), "modulo-que-nao-existe")).toBe(true);
    expect(empresaTemModulo(desligados("veiculos"), "modulo-que-nao-existe")).toBe(true);
  });

  it("só o módulo desligado some — os outros seguem ligados", () => {
    const d = desligados("veiculos");
    expect(empresaTemModulo(d, "veiculos")).toBe(false);
    expect(empresaTemModulo(d, "compras")).toBe(true);
    expect(empresaTemModulo(d, "estoque")).toBe(true);
  });
});

/* ═════════ dependências ═════════ */

describe("Dependência: Compras não vive sem Estoque", () => {
  it("o catálogo declara a dependência (é dela que sai todo o resto)", () => {
    expect(moduloCatalogo("compras")!.dependeDe).toEqual(["estoque"]);
  });

  it("desligar Estoque ARRASTA Compras — um pedido de compra sem estoque não tem onde dar entrada", () => {
    expect(dependentesLigados(new Set(), "estoque")).toContain("compras");
  });

  it("desligar Compras não arrasta Estoque (a dependência tem um sentido só)", () => {
    expect(dependentesLigados(new Set(), "compras")).toEqual([]);
  });

  it("quem já está desligado não é arrastado de novo", () => {
    expect(dependentesLigados(desligados("compras"), "estoque")).not.toContain("compras");
  });

  it("ligar Compras com Estoque desligado: o que falta é dito pelo nome", () => {
    expect(dependenciasFaltando(desligados("estoque"), "compras")).toEqual(["estoque"]);
    expect(dependenciasFaltando(new Set(), "compras")).toEqual([]);
  });

  it("a cascata vale em cadeia (NFS-e e Custo de pessoal dependem do Financeiro; o Mapa, do App)", () => {
    expect(moduloCatalogo("fiscal")!.dependeDe).toEqual(["financeiro"]);
    expect(dependenciasFaltando(desligados("financeiro"), "fiscal")).toEqual(["financeiro"]);
    // PR 8: os dois têm gate — desligar o Financeiro leva os dois
    expect(dependentesLigados(new Set(), "financeiro")).toEqual(["fiscal", "folha"]);
    // PR 9: o Mapa também tem gate — não liga sem o App, e desligar o App leva o Mapa
    expect(dependenciasFaltando(desligados("app-tecnico"), "mapa")).toEqual(["app-tecnico"]);
    expect(dependentesLigados(new Set(), "app-tecnico")).toEqual(["mapa"]);
  });

  it("o aviso é escrito em português de gente, e diz que nada é apagado", () => {
    expect(avisoDependencia([])).toBe("");
    expect(avisoDependencia(["compras"])).toBe(
      "Compras depende deste módulo e será desligado junto. Nada é apagado: religando, tudo volta como estava.");
    expect(avisoDependencia(["fiscal", "folha"])).toContain("NFS-e e Custo de pessoal dependem");
  });
});

/* ═════════ o gate só alcança o que já foi migrado ═════════ */

describe("A migração é módulo a módulo", () => {
  it("todos os opcionais têm as 3 camadas de gate (a migração terminou no PR 9)", () => {
    // + Desempenho e Relatórios gerenciais (migração dos restantes, PR 3)
    // + Admissão digital, Documentos do colaborador e Documentação ao cliente (PR 4); + PMOC (PR 5); + Orçamentos e Contratos (PR 6)
    // + Financeiro (PR 7); + NFS-e e Custo de pessoal (PR 8); + App do colaborador e Mapa da equipe (PR 9); + Portal do cliente (PR 10)
    // (o Atendimento WhatsApp, os Documentos da empresa e as Licitações nascem com gate, padrão desligado)
    // + Retorno programado (09/12): nasce com gate, ligado por padrão
    expect([...MODULOS_COM_GATE].sort()).toEqual([
      "admissao", "app-tecnico", "compras", "contratos", "desempenho", "documentacao-equipe", "documentos", "documentosEmpresa", "equipamentos", "estoque", "financeiro", "fiscal", "folha", "frivoIa", "leadsSite", "licitacoes", "mapa", "orcamentos", "pmoc", "portal", "projetos", "qrcodes", "relatorios", "retornos", "veiculos", "whatsapp",
    ]);
  });

  it("Estoque entrou com a dependência já fechada: Compras cai junto e não liga sem ele", () => {
    expect(dependentesLigados(new Set(), "estoque")).toEqual(["compras"]);
    expect(dependenciasFaltando(desligados("estoque"), "compras")).toEqual(["estoque"]);
    // os dois lados da cascata estão no gate: a regra virou alcançável pela tela
    expect(MODULOS_COM_GATE).toContain("estoque");
    expect(MODULOS_COM_GATE).toContain("compras");
  });

  it("Equipamentos arrasta QR Codes (o QR é do equipamento) e QR não liga sem Equipamentos", () => {
    expect(dependentesLigados(new Set(), "equipamentos")).toContain("qrcodes");
    expect(dependenciasFaltando(desligados("equipamentos"), "qrcodes")).toEqual(["equipamentos"]);
    expect(MODULOS_COM_GATE).toContain("equipamentos");
    expect(MODULOS_COM_GATE).toContain("qrcodes");
  });

  it("PMOC → Equipamentos (PR 5): desligar Equipamentos arrasta o PMOC, e o PMOC não liga sem Equipamentos", () => {
    expect(moduloCatalogo("pmoc")!.dependeDe).toEqual(["equipamentos"]);
    expect(dependenciasFaltando(desligados("equipamentos"), "pmoc")).toEqual(["equipamentos"]);
    expect(moduloCatalogo("pmoc")!.gateAtivo).toBe(true);
    expect(dependentesLigados(new Set(), "equipamentos")).toContain("pmoc");
    expect(avisoDependencia(dependentesLigados(new Set(), "equipamentos"))).toContain("PMOC");
  });

  it("a permissão de um módulo migrado leva ao módulo; a de um não migrado, a lugar nenhum", () => {
    expect(moduloDaPermissao("veiculos")).toBe("veiculos");
    expect(moduloDaPermissao("veiculos", "checklist")).toBe("veiculos");
    expect(moduloDaPermissao("compras", "gerenciar")).toBe("compras");
    expect(moduloDaPermissao("estoque", "separar")).toBe("estoque");
    expect(moduloDaPermissao("equipamentos", "criar")).toBe("equipamentos");
    expect(moduloDaPermissao("qrcodes", "gerenciar")).toBe("qrcodes");
    expect(moduloDaPermissao("financeiro", "fiscal")).toBe("fiscal");
    expect(moduloDaPermissao("financeiro", "folha")).toBe("folha");
    expect(moduloDaPermissao("pmoc")).toBe("pmoc");
    // núcleo nunca entra no gate
    expect(moduloDaPermissao("ordens")).toBeNull();
    expect(moduloDaPermissao("clientes", "criar")).toBeNull();
  });

  it("a rota de um módulo migrado é reconhecida pelo prefixo mais longo", () => {
    expect(moduloDaRotaModular("/veiculos")).toBe("veiculos");
    expect(moduloDaRotaModular("/veiculos/abc/editar")).toBe("veiculos");
    expect(moduloDaRotaModular("/configuracoes/checklists-veiculo")).toBe("veiculos");
    expect(moduloDaRotaModular("/compras/pedidos/novo")).toBe("compras");
    expect(moduloDaRotaModular("/estoque")).toBe("estoque");
    expect(moduloDaRotaModular("/estoque/notas/abc")).toBe("estoque");
    expect(moduloDaRotaModular("/estoque/separacao")).toBe("estoque");
    expect(moduloDaRotaModular("/equipamentos")).toBe("equipamentos");
    expect(moduloDaRotaModular("/equipamentos/abc/editar")).toBe("equipamentos");
    expect(moduloDaRotaModular("/qrcodes")).toBe("qrcodes");
    expect(moduloDaRotaModular("/qrcodes/imprimir")).toBe("qrcodes");
    // a rota do núcleo e a do módulo não migrado passam direto
    expect(moduloDaRotaModular("/ordens")).toBeNull();
    expect(moduloDaRotaModular("/pmoc")).toBe("pmoc");
    expect(moduloDaRotaModular("/configuracoes")).toBeNull();
  });

  it("/configuracoes só cai no módulo nos caminhos dele (o resto das Configurações é núcleo)", () => {
    expect(moduloDaRotaModular("/configuracoes/usuarios")).toBeNull();
    expect(moduloDaRotaModular("/configuracoes/checklists-veiculo/novo")).toBe("veiculos");
    expect(moduloDaRotaModular("/configuracoes/tipos-equipamento")).toBe("equipamentos");
    expect(moduloDaRotaModular("/configuracoes/qr-code")).toBe("qrcodes");
  });

  it("o link público do QR fica catalogado, mas NÃO é gateado em lugar nenhum", () => {
    const ler = (arq: string) => readFileSync(path.join(path.resolve(__dirname, "../.."), arq), "utf8");
    // documenta a superfície do módulo; a etiqueta já colada continua abrindo para o cliente
    expect(moduloCatalogo("qrcodes")!.rotas).toContain("/qr");
    expect(moduloCatalogo("qrcodes")!.rotas).toContain("/api/qr");
    const publica = ler("app/(publico)/qr/[token]/page.tsx");
    expect(publica).not.toContain("exigirModuloNaPagina");
    expect(publica).not.toContain("exigirModuloNaApi");
    expect(ler("app/api/qr/[token]/chamado/route.ts")).not.toContain("exigirModuloNaApi");
  });
});

/* ═════════ a trava do catálogo ═════════ */

describe("O catálogo é coerente com o resto do sistema", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const ler = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

  it("ids únicos, nome e descrição em todos", () => {
    const ids = MODULOS_CATALOGO.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODULOS_CATALOGO) {
      expect(m.nome.length, m.id).toBeGreaterThan(2);
      expect(m.descricao.length, m.id).toBeGreaterThan(15); // explica o que se perde, não repete o nome
      expect(m.descricao, m.id).toMatch(/\.$/);
    }
  });

  it("toda permissão citada existe de verdade no RBAC (nada de módulo fantasma)", () => {
    const rbac = new Map(MODULOS_RBAC.map((m) => [m.id, m.acoes as readonly string[]]));
    for (const m of MODULOS_CATALOGO) {
      for (const [modulo, acao] of m.permissoes ?? []) {
        expect(rbac.has(modulo), `${m.id} → ${modulo}`).toBe(true);
        if (acao) expect(rbac.get(modulo), `${m.id} → ${modulo}.${acao}`).toContain(acao);
      }
    }
  });

  it("toda dependência aponta para um módulo que existe, e nenhum depende de si mesmo", () => {
    for (const m of MODULOS_CATALOGO) {
      for (const d of m.dependeDe ?? []) {
        expect(moduloCatalogo(d), `${m.id} → ${d}`).not.toBeNull();
        expect(d).not.toBe(m.id);
      }
    }
  });

  it("módulo com gate declara rota E permissão — sem isso o gate não tem como agir", () => {
    // A exceção única, de propósito: o Portal do cliente (PR 10) não reivindica permissão da EQUIPE — o contato tem as
    // dele, e o gate age pelo layout protegido e pela guarda de cada rota de /api/portal (tests/unit/modulos-portal)
    // O gate deles é pela rota: a permissão que usam é do núcleo (a OS, a equipe) ou do contato do cliente
    // Leads do site (QA-06) também: a tela pede "Orçamentos › Ver", par que é do módulo Orçamentos
    // Frivo IA também: sem permissão própria, cada assunto exige a permissão da área que consulta (lib/ia/ferramentas)
    const SEM_PERMISSAO_DA_EQUIPE = ["portal", "app-tecnico", "mapa", "leadsSite", "frivoIa"];
    for (const id of MODULOS_COM_GATE) {
      const m = moduloCatalogo(id)!;
      expect(m.rotas?.length, id).toBeGreaterThan(0);
      if (SEM_PERMISSAO_DA_EQUIPE.includes(id)) expect(m.permissoes, id).toEqual([]);
      else expect(m.permissoes?.length, id).toBeGreaterThan(0);
    }
  });

  it("as páginas dos módulos migrados CHAMAM o portão com o módulo certo (não basta importar)", () => {
    const paginas: [arquivo: string, modulo: string][] = [
      ["app/(dashboard)/veiculos/page.tsx", "veiculos"],
      ["app/(dashboard)/configuracoes/checklists-veiculo/page.tsx", "veiculos"],
      ["app/(dashboard)/compras/pedidos/page.tsx", "compras"],
      ["app/(dashboard)/estoque/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/[produtoId]/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/notas/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/notas/[id]/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/separacao/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/separacao/[osId]/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/devolucao/page.tsx", "estoque"],
      ["app/(dashboard)/estoque/devolucao/[osId]/page.tsx", "estoque"],
      ["app/(dashboard)/equipamentos/page.tsx", "equipamentos"],
      ["app/(dashboard)/equipamentos/novo/page.tsx", "equipamentos"],
      ["app/(dashboard)/equipamentos/novo/foto/page.tsx", "equipamentos"],
      ["app/(dashboard)/equipamentos/[id]/page.tsx", "equipamentos"],
      ["app/(dashboard)/equipamentos/[id]/editar/page.tsx", "equipamentos"],
      ["app/(dashboard)/configuracoes/tipos-equipamento/page.tsx", "equipamentos"],
      ["app/(dashboard)/qrcodes/page.tsx", "qrcodes"],
      ["app/(dashboard)/qrcodes/imprimir/page.tsx", "qrcodes"],
      ["app/(dashboard)/configuracoes/qr-code/page.tsx", "qrcodes"],
    ];
    for (const [arquivo, modulo] of paginas) {
      expect(ler(arquivo), arquivo).toContain(`exigirModuloNaPagina("${modulo}")`);
    }
  });

  it("os CAMPOS-PONTE perguntam à lib dos módulos (o padrão das levas: some o campo do módulo off)", () => {
    // Cada um destes é uma tela do NÚCLEO que mostra um campo de um módulo opcional. O padrão é
    // perguntar `useModulos().tem(...)` e esconder o campo — nunca deixá-lo vazio e órfão.
    const pontes: [arquivo: string, modulo: string][] = [
      ["components/forms/equipe-form.tsx", "veiculos"],
      ["components/forms/colaborador-form.tsx", "veiculos"],
      ["components/os/seletor-execucao.tsx", "veiculos"],
      ["components/compras/compras-secao.tsx", "compras"],
      ["components/os/os-detalhe.tsx", "estoque"],
      ["app/(dashboard)/ordens/nova/page.tsx", "equipamentos"],
      ["components/os/atividade-equipamentos.tsx", "equipamentos"],
      ["components/orcamento/proposta-campos.tsx", "equipamentos"],
      ["components/equipamentos/equipamento-perfil.tsx", "qrcodes"],
      // EQP-01: a edição do equipamento não tem mais a aba QR Code; o QR fica só na ficha (acima).
      ["app/(dashboard)/equipamentos/equipamentos-lista-client.tsx", "qrcodes"],
      ["components/acoes-massa/barra.tsx", "qrcodes"],
    ];
    for (const [arquivo, modulo] of pontes) {
      const src = ler(arquivo);
      expect(src, arquivo).toContain("useModulos");
      expect(src, `${arquivo} → ${modulo}`).toContain(`tem("${modulo}")`);
    }
    // e a central da OS repassa ao painel de material (senão a ponte do Estoque não chega lá)
    expect(ler("components/os/os-detalhe.tsx")).toContain("temEstoque={temEstoque}");
    // a execução da OS pergunta os DOIS (lista = Equipamentos, leitura de etiqueta = QR Codes)
    const exec = ler("components/os/atividade-execucao.tsx");
    expect(exec).toContain('tem("equipamentos")');
    expect(exec).toContain('tem("qrcodes")');
    // o app do técnico não tem o provider: recebe os módulos no RETRATO que o servidor manda
    expect(ler("app/api/tecnico/atividades/[atividadeId]/route.ts")).toContain('temModulo(empresaId, "qrcodes")');
    expect(ler("components/tecnico/execucao.tsx")).toContain("r.modulos?.qrcodes !== false");
  });

  it("quem decide o entitlement é um arquivo só — a tela e a API perguntam, não decidem", () => {
    // `empresaTemModulo` é a única porta; ninguém compara a lista de desligados na mão
    const fontes = ["lib/permissoes-server.ts", "lib/modulos/pagina.ts", "components/providers/modulos-provider.tsx"];
    for (const f of fontes) {
      expect(ler(f), f).not.toMatch(/desligados\.(has|includes)\(/);
    }
    expect(ler("lib/modulos/servidor.ts")).toMatch(/import \{[^}]*empresaTemModulo/);
  });

  it("a mensagem do módulo desligado diz o nome e o caminho da solução", () => {
    const msg = MSG_MODULO_DESLIGADO("veiculos");
    expect(msg).toContain("Frota");
    expect(msg).toContain("Configurações");
    expect(rotuloModulo("compras")).toBe("Compras");
    expect(rotuloModulo("inexistente")).toBe("inexistente"); // nunca quebra
  });
});

describe("dependência efetiva (a base desligada antes de o dependente ter gate)", () => {
  it("comDependencias: o dependente com gate cai junto, em cascata; núcleo e sem gate nunca entram", async () => {
    const { comDependencias, MODULOS_CATALOGO } = await import("@/lib/modulos/catalogo");
    expect([...comDependencias(["equipamentos"])].sort()).toEqual(["equipamentos", "pmoc", "qrcodes"]);
    expect([...comDependencias(["estoque"])].sort()).toEqual(["compras", "estoque"]);
    expect([...comDependencias([])]).toEqual([]);
    for (const id of comDependencias(MODULOS_CATALOGO.filter((m) => m.gateAtivo).map((m) => m.id))) {
      const m = MODULOS_CATALOGO.find((x) => x.id === id)!;
      expect(m.nucleo, id).toBeFalsy();
      expect(m.gateAtivo, id).toBe(true);
    }
  });

  it("cadeiaDoModulo: o módulo e as bases dele (é o filtro das rotinas)", async () => {
    const { cadeiaDoModulo } = await import("@/lib/modulos/catalogo");
    expect(cadeiaDoModulo("pmoc")).toEqual(["pmoc", "equipamentos"]);
    expect(cadeiaDoModulo("compras")).toEqual(["compras", "estoque"]);
    expect(cadeiaDoModulo("veiculos")).toEqual(["veiculos"]);
  });
});

