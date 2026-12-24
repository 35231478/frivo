/**
 * Leva 05/12, PR R2: ENVIO DO RELATÓRIO AO CLIENTE, as regras puras (dados fictícios):
 *  - o código do link curto (12 letras e números, sorteio sem viés, formato conferido antes do banco);
 *  - a prévia do link (título com a empresa, descrição "tipo · local · data", sem partes vazias);
 *  - o modelo da mensagem (campos automáticos, linha de campo vazio some, acabamentos, validação do que a empresa grava);
 *  - a mensagem no corpo do e-mail (escapada, links clicáveis);
 *  - a permissão nova (Ordens de serviço › Enviar relatório ao cliente) e a pendência no catálogo do painel.
 */
import { describe, expect, it } from "vitest";
import {
  ALFABETO_CODIGO, CAMPOS_MENSAGEM, DADOS_EXEMPLO, MENSAGEM_PADRAO, MSG_SEM_LINK, MODO_PADRAO, TAMANHO_CODIGO,
  caminhoCurto, codigoDeBytes, codigoNoFormato, configEnvioSchema, dataDoRelatorio, descricaoPrevia, mensagemParaHtml,
  modeloDaMensagem, modoDe, montarMensagem, textoQuantidade, tituloPrevia, type DadosMensagem,
} from "@/lib/relatorio-envio/regras";
import { ACOES_LABEL, SECOES, permissoesVazias, pode, type Permissoes } from "@/lib/permissoes";
import { PENDENCIAS, itemPendencia, painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";
import { TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS } from "@/lib/email-templates";

const DADOS: DadosMensagem = {
  contato_nome: "Carla Souza", servico: "Limpeza de split", quantidade_equipamentos: "3", localizacao: "Loja Centro",
  numero_os: "1201", link_relatorio: "https://app.exemplo.com/r/Ab12Cd34Ef56", empresa_nome: "Clima Fácil",
};

describe("código do link curto", () => {
  it("12 letras e números; o formato é conferido antes de ir ao banco", () => {
    expect(TAMANHO_CODIGO).toBe(12);
    expect(ALFABETO_CODIGO).toHaveLength(62);
    expect(codigoNoFormato("Ab12Cd34Ef56")).toBe(true);
    for (const ruim of ["Ab12Cd34Ef5", "Ab12Cd34Ef567", "Ab12Cd34Ef5-", "Ab12Cd34Ef5_", "", null, 123, ["Ab12Cd34Ef56"], "Ab12Cd34Ef5 ", "' OR 1=1 --"]) {
      expect(codigoNoFormato(ruim)).toBe(false);
    }
    expect(caminhoCurto("Ab12Cd34Ef56")).toBe("/r/Ab12Cd34Ef56");
  });

  it("sorteio sem viés: byte acima do maior múltiplo de 62 é descartado; sem bytes bons suficientes, null", () => {
    const limite = 256 - (256 % 62); // 248
    expect(codigoDeBytes(new Uint8Array(Array.from({ length: 12 }, (_, i) => i)))).toBe("ABCDEFGHIJKL");
    // 248..255 descartados: o código sai só dos bytes bons
    expect(codigoDeBytes(new Uint8Array([248, 255, 61, 250, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toBe("9ABCDEFGHIJK");
    expect(codigoDeBytes(new Uint8Array(Array.from({ length: 32 }, () => limite)))).toBeNull();
    expect(codigoDeBytes(new Uint8Array(11))).toBeNull();
    // cada letra do alfabeto aparece com a mesma chance nos 248 bytes válidos (4 vezes cada)
    const conta = new Map<string, number>();
    for (let b = 0; b < limite; b++) {
      const c = codigoDeBytes(new Uint8Array([b, ...Array(11).fill(0)]))![0];
      conta.set(c, (conta.get(c) ?? 0) + 1);
    }
    expect(conta.size).toBe(62);
    expect(new Set(conta.values())).toEqual(new Set([4]));
  });
});

describe("prévia do link (Open Graph)", () => {
  it("título com o nome da empresa assinante; descrição tipo · local · data, sem o que está vazio", () => {
    expect(tituloPrevia("Clima Fácil")).toBe("Relatório de serviço · Clima Fácil");
    expect(descricaoPrevia({ tipoOs: "Preventiva", localizacao: "Loja Centro", data: "2026-11-20T15:00:00.000Z" })).toBe("Preventiva · Loja Centro · 20/11/2026");
    expect(descricaoPrevia({ tipoOs: "Preventiva", localizacao: null, data: "2026-11-20T15:00:00.000Z" })).toBe("Preventiva · 20/11/2026");
    expect(descricaoPrevia({ tipoOs: " ", localizacao: "  ", data: null })).toBe("");
    expect(descricaoPrevia({ tipoOs: "Corretiva", localizacao: "Matriz", data: "inválida" })).toBe("Corretiva · Matriz");
  });

  it("a data do relatório: a conclusão; sem ela, a agendada; sem nenhuma, a criação", () => {
    expect(dataDoRelatorio({ concluidaEm: "c", dataAgendada: "a", criadoEm: "k" })).toBe("c");
    expect(dataDoRelatorio({ concluidaEm: null, dataAgendada: "a", criadoEm: "k" })).toBe("a");
    expect(dataDoRelatorio({ criadoEm: "k" })).toBe("k");
    expect(dataDoRelatorio({})).toBeNull();
  });
});

describe("modelo da mensagem", () => {
  it("os campos automáticos pedidos: contato, serviço, equipamentos, localização, OS, link e empresa", () => {
    expect(CAMPOS_MENSAGEM.map((c) => c.campo)).toEqual(["contato_nome", "servico", "quantidade_equipamentos", "localizacao", "numero_os", "link_relatorio", "empresa_nome"]);
    expect(Object.keys(DADOS_EXEMPLO).sort()).toEqual(CAMPOS_MENSAGEM.map((c) => c.campo).sort());
  });

  it("o padrão é curto e sóbrio: sem exclamação, sem emoji, sem travessão, sem \"você\", e com o link", () => {
    expect(MENSAGEM_PADRAO.split("\n").length).toBeLessThanOrEqual(6);
    expect(MENSAGEM_PADRAO).not.toMatch(/[!—]|você|\p{Extended_Pictographic}/iu);
    expect(MENSAGEM_PADRAO).toContain("{{link_relatorio}}");
    expect(montarMensagem(null, DADOS)).toBe([
      "Olá, Carla Souza.",
      "Segue o relatório do serviço de Clima Fácil.",
      "OS 1201 · Limpeza de split",
      "Local: Loja Centro",
      "Equipamentos atendidos: 3",
      "https://app.exemplo.com/r/Ab12Cd34Ef56",
    ].join("\n"));
  });

  it("campo vazio: a linha só de rótulo some; \"Olá, .\" vira \"Olá.\"; o \" · \" solto sai", () => {
    const vazio = { ...DADOS, contato_nome: "", servico: "", localizacao: "", quantidade_equipamentos: textoQuantidade(0) };
    expect(montarMensagem(null, vazio)).toBe([
      "Olá.",
      "Segue o relatório do serviço de Clima Fácil.",
      "OS 1201",
      "https://app.exemplo.com/r/Ab12Cd34Ef56",
    ].join("\n"));
    // linha sem campo nenhum (mesmo terminando em ":") fica
    expect(montarMensagem("Segue o relatório:\n{{link_relatorio}}", vazio)).toBe("Segue o relatório:\nhttps://app.exemplo.com/r/Ab12Cd34Ef56");
    // linha com um campo cheio e outro vazio fica, com o acabamento
    expect(montarMensagem("Serviço ({{servico}}) na OS {{numero_os}}\n{{link_relatorio}}", vazio)).toBe("Serviço na OS 1201\nhttps://app.exemplo.com/r/Ab12Cd34Ef56");
    // linhas em branco repetidas viram uma; CRLF vira LF; campo desconhecido fica vazio
    expect(montarMensagem("A\r\n\r\n\r\n\r\nB {{nao_existe}}\n{{link_relatorio}}", DADOS)).toBe("A\n\nB\nhttps://app.exemplo.com/r/Ab12Cd34Ef56");
    expect(textoQuantidade(5)).toBe("5");
  });

  it("modelo vazio ou só espaços: vale o padrão", () => {
    expect(modeloDaMensagem("")).toBe(MENSAGEM_PADRAO);
    expect(modeloDaMensagem("   ")).toBe(MENSAGEM_PADRAO);
    expect(modeloDaMensagem("Oi {{link_relatorio}}")).toBe("Oi {{link_relatorio}}");
  });

  it("o que a empresa grava: modo válido; mensagem com o link; vazia ou igual ao padrão grava null; nada além", () => {
    expect(MODO_PADRAO).toBe("CONFERIR");
    expect(modoDe("AUTOMATICO")).toBe("AUTOMATICO");
    expect(modoDe("qualquer")).toBe("CONFERIR");
    expect(modoDe(null)).toBe("CONFERIR");
    expect(configEnvioSchema.parse({ modo: "AUTOMATICO", mensagem: "  Relatório: {{ link_relatorio }}  " })).toEqual({ modo: "AUTOMATICO", mensagem: "Relatório: {{ link_relatorio }}" });
    expect(configEnvioSchema.parse({ modo: "CONFERIR", mensagem: "" })).toEqual({ modo: "CONFERIR", mensagem: null });
    expect(configEnvioSchema.parse({ modo: "CONFERIR", mensagem: MENSAGEM_PADRAO })).toEqual({ modo: "CONFERIR", mensagem: null });
    expect(configEnvioSchema.parse({ modo: "CONFERIR", mensagem: null })).toEqual({ modo: "CONFERIR", mensagem: null });
    const semLink = configEnvioSchema.safeParse({ modo: "CONFERIR", mensagem: "Olá {{contato_nome}}" });
    expect(semLink.success).toBe(false);
    expect(semLink.error!.issues[0].message).toBe(MSG_SEM_LINK);
    expect(configEnvioSchema.safeParse({ modo: "SEMPRE", mensagem: null }).success).toBe(false);
    expect(configEnvioSchema.safeParse({ modo: "CONFERIR", mensagem: `${"x".repeat(2000)}{{link_relatorio}}` }).success).toBe(false);
    expect(configEnvioSchema.safeParse({ modo: "CONFERIR", mensagem: null, empresaId: "outra" }).success).toBe(false);
  });
});

describe("a mensagem no e-mail", () => {
  it("texto escapado, link clicável, linha com <br/>, parágrafo com <p>", () => {
    expect(mensagemParaHtml("Olá, <b>Ana</b> & cia.\nVeja: https://app.exemplo.com/r/Ab12Cd34Ef56\n\nAté")).toBe(
      '<p>Olá, &lt;b&gt;Ana&lt;/b&gt; &amp; cia.<br/>Veja: <a href="https://app.exemplo.com/r/Ab12Cd34Ef56">https://app.exemplo.com/r/Ab12Cd34Ef56</a></p><p>Até</p>',
    );
    expect(mensagemParaHtml('"x" javascript:alert(1)')).toBe("<p>&quot;x&quot; javascript:alert(1)</p>");
  });

  it("o modelo de e-mail do relatório: editável em Modelos de e-mail, assunto com a empresa e o botão do link", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "RELATORIO_SERVICO")!;
    expect(t).toMatchObject({ assunto: "Relatório de serviço da OS {{numero_os}} · {{empresa_nome}}", corpo: "{{mensagem_relatorio}}", botaoLabel: "Abrir o relatório", botaoVar: "link_documento" });
    expect(VARIAVEIS_DISPONIVEIS).toContain("mensagem_relatorio");
    expect(TEMPLATES_PADRAO.filter((x) => x.tipo === "RELATORIO_SERVICO")).toHaveLength(1);
  });
});

describe("permissão por perfil", () => {
  const com = (...acoes: string[]): Permissoes => { const p = permissoesVazias(); (p as any).ordens = Object.fromEntries(acoes.map((a) => [a, true])); return p; };

  it("Ordens de serviço › Enviar relatório ao cliente, no sistema de perfis de sempre", () => {
    expect(ACOES_LABEL.enviarRelatorio).toBe("Enviar relatório ao cliente");
    expect(SECOES.flatMap((s) => s.modulos).find((m) => m.id === "ordens")!.acoes).toContain("enviarRelatorio");
    expect(pode(com("visualizar", "editar", "concluir"), "ordens", "enviarRelatorio", "OPERADOR")).toBe(false);
    expect(pode(com("visualizar", "enviarRelatorio"), "ordens", "enviarRelatorio", "OPERADOR")).toBe(true);
    expect(pode(permissoesVazias(), "ordens", "enviarRelatorio", "ADMIN")).toBe(true);
  });

  it("a pendência só aparece para quem envia o relatório, e nunca no escopo do técnico", () => {
    expect(escopoDoSino({ permissoes: com("visualizar"), role: "OPERADOR", restrito: false }).relatorioSemContato).toBe(false);
    expect(escopoDoSino({ permissoes: com("visualizar", "enviarRelatorio"), role: "OPERADOR", restrito: false }).relatorioSemContato).toBe(true);
    expect(escopoDoSino({ permissoes: com("visualizar", "enviarRelatorio"), role: "OPERADOR", restrito: true }).relatorioSemContato).toBe(false);
  });
});

describe("pendência: cliente sem contato para receber relatório", () => {
  const base = { osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null } as unknown as DadosPendencias;
  const fora = (f: Record<string, unknown>) => ({ contasPagarHoje: 0, contasReceberHoje: 0, ...f });

  it("um cliente: o nome dele e o toque abre a aba Comunicação; vários: a lista só com eles; sem dado: zero", () => {
    expect(PENDENCIAS.relatorioSemContato).toMatchObject({ area: "operacao", rotulo: "Cliente sem contato para receber relatório", tom: "atencao", icone: "relatorio" });
    expect(itemPendencia("relatorioSemContato", { ...base, foraDoNumero: fora({ relatoriosSemContato: 1, relatorioSemContatoClienteId: "cli9", relatorioSemContatoCliente: "Padaria Sol" }) }))
      .toMatchObject({ valor: 1, href: "/clientes/cli9/editar?aba=comunicacao", detalhe: "Padaria Sol" });
    expect(itemPendencia("relatorioSemContato", { ...base, foraDoNumero: fora({ relatoriosSemContato: 3, relatorioSemContatoClienteId: "cli1", relatorioSemContatoCliente: null }) }))
      .toMatchObject({ valor: 3, href: "/clientes?relatorio=sem_contato&perfil=todos&inativos=todos", detalhe: null });
    expect(itemPendencia("relatorioSemContato", base)).toMatchObject({ valor: 0 });
  });

  it("entra no painel na área Operação para quem tem o escopo", () => {
    const d = { ...base, foraDoNumero: fora({ relatoriosSemContato: 2, relatorioSemContatoClienteId: "cli1" }) };
    const escopo = escopoDoSino({ permissoes: permissoesVazias(), role: "ADMIN", restrito: false });
    expect(painelDePendencias(d, escopo).find((a) => a.area === "operacao")!.itens.map((i) => i.id)).toContain("relatorioSemContato");
    expect(painelDePendencias(d, { ...escopo, relatorioSemContato: false }).flatMap((a) => a.itens.map((i) => i.id))).not.toContain("relatorioSemContato");
  });
});
