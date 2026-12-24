/**
 * Regras da OS e cadastros: cada opção age, com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - Faturar o mês respeita "Faturar espera a conferência" e "Exigir prestação de contas" (ligado e desligado), na OS e no
 *    orçamento já executado, na lista e ao gerar;
 *  - o prazo padrão do tipo de OS vale na OS que nasce do orçamento, da pendência, da ocorrência do PMOC e da obra;
 *  - a garantia do serviço gravada muda o fim da garantia da OS concluída; acima do limite, 400 no campo;
 *  - "Formulário avaliado" desligado: a OS não mostra pontos; ligado, mostra;
 *  - o peso do produto preenche a NF-e só quando todos os produtos da nota têm peso.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa_r1 npx vitest run tests/unit/config-regras-os-age-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Regras da OS: cada opção age (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_regras_os_age");
  let prisma: any;
  let n = 0;
  const cfg = (data: Record<string, unknown>) => prisma.configuracao.update({ where: { empresaId: "e1" }, data });
  const hoje = () => hojeDiaCivil(new Date());
  const competencia = () => chaveDiaCivil(hoje()).slice(0, 7);

  async function osConcluida(clienteId: string, dados: Record<string, unknown> = {}) {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-T-${++n}`, clienteId, criadoPorId: "uAdmin", status: "CONCLUIDA", statusManual: true, origem: "MANUAL", descricao: "Limpeza", dataConclusao: new Date(), ...dados } });
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, executado: true, servicoId: "s1" } });
    return { os, item };
  }

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test", inscricaoEstadual: "244555666777", estado: "SP" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", conferenciaDesde: new Date(Date.now() - 86_400_000) } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Fictício", cpf: "11144477735", telefone: "11999990000" } });
    await prisma.cliente.createMany({ data: ["c1", "c2", "c3"].map((id, i) => ({ id, empresaId: "e1", nome: `Cliente Fictício ${i + 1}`, cpfCnpj: `1122233300018${i}`, diaFaturamento: 28 })) });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01" } });
    await prisma.tipoOs.createMany({ data: [{ id: "com", empresaId: "e1", nome: "Com prazo", prazoExecucaoDias: 5 }, { id: "sem", empresaId: "e1", nome: "Sem prazo" }] });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { competencias: { connect: [{ id: "com" }, { id: "sem" }] } } });
    logarComo(sessao);
  }, 180_000);
  afterAll(() => banco.descer());

  describe("Faturar o mês", () => {
    const linhas = async (clienteId: string) => {
      const r = await chamarRota("faturar-mes", "GET", undefined, {}, `?competencia=${competencia()}`);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      return (r.json.clientes.find((c: any) => c.id === clienteId)?.linhas ?? []) as { chave: string; bloqueio: string | null }[];
    };
    const gerar = (clienteId: string, chaves: string[]) => chamarRota("faturar-mes", "POST", { competencia: competencia(), clientes: [{ clienteId, chaves }] });
    const orcamentoComOs = async (clienteId: string) => {
      const orc = await prisma.orcamento.create({ data: { empresaId: "e1", codigo: `ORC-T-${++n}`, nome: "Limpeza geral", clienteId, criadoPorId: "uAdmin", status: "APROVADO", tokenPublico: `tok-${n}`, totalGeral: 300, totalServicos: 300,
        servicos: { create: [{ servicoId: "s1", descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, ordem: 0 }] } } });
      return { orc, ...(await osConcluida(clienteId, { orcamentoOrigemId: orc.id })) };
    };

    it("Faturar espera a conferência: ligado trava a OS e o orçamento, na lista e ao gerar; conferida ou desligado, fatura", async () => {
      const { os } = await osConcluida("c2");
      const { orc, os: osOrc } = await orcamentoComOs("c2");
      await cfg({ faturarEsperaConferencia: true, osExigirPrestacaoMaterial: false });
      const chaves = [`os:${os.id}`, `orcamento:${orc.id}`];
      let l = await linhas("c2");
      expect(l.map((x) => x.chave).sort()).toEqual([...chaves].sort());
      for (const x of l) expect(x.bloqueio, x.chave).toMatch(/^Falta conferir a OS/);
      await gerar("c2", chaves);
      expect(await prisma.medicao.count({ where: { clienteId: "c2" } })).toBe(0);

      await cfg({ faturarEsperaConferencia: false });
      expect((await linhas("c2")).map((x) => x.bloqueio)).toEqual([null, null]);
      await cfg({ faturarEsperaConferencia: true });
      await prisma.ordemServico.updateMany({ where: { id: { in: [os.id, osOrc.id] } }, data: { materiaisConferidosEm: new Date(), materiaisConferidosPorId: "uAdmin" } });
      l = await linhas("c2");
      expect(l.map((x) => x.bloqueio)).toEqual([null, null]);
      const g = await gerar("c2", chaves);
      expect(g.status, JSON.stringify(g.json)).toBeLessThan(300);
      expect(await prisma.medicao.count({ where: { clienteId: "c2" } })).toBe(1);
    });

    it("Exigir prestação de contas: ligado trava a OS com material separado sem consumo; desligado, fatura", async () => {
      const { os, item } = await osConcluida("c3");
      await prisma.produto.create({ data: { id: "tubo", empresaId: "e1", nome: "Tubo de cobre", unidade: "m" } });
      await prisma.osMaterial.create({ data: { ordemServicoId: os.id, osItemId: item.id, produtoId: "tubo", descricao: "Tubo de cobre", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 3, valorVendaUnit: 10, estadoSeparacao: "SEPARADO", quantidadeSeparada: 3 } });
      await cfg({ faturarEsperaConferencia: false, osExigirPrestacaoMaterial: true });
      expect((await linhas("c3"))[0].bloqueio).toMatch(/^Para faturar, falta: informar o consumo de Tubo de cobre 3 m/);
      await gerar("c3", [`os:${os.id}`]);
      expect(await prisma.medicao.count({ where: { clienteId: "c3" } })).toBe(0);
      await cfg({ osExigirPrestacaoMaterial: false });
      expect((await linhas("c3"))[0].bloqueio).toBeNull();
      expect((await gerar("c3", [`os:${os.id}`])).status).toBeLessThan(300);
      expect(await prisma.medicao.count({ where: { clienteId: "c3" } })).toBe(1);
    });
  });

  it("prazo padrão do tipo de OS: vale na OS do orçamento, da pendência, do PMOC e da obra; tipo sem prazo fica vazio", async () => {
    const data = `${chaveDiaCivil(hojeDiaCivil(new Date(), 3))}T12:00:00.000Z`;
    const esperado = chaveDiaCivil(hojeDiaCivil(new Date(), 8));
    const execucao = (tipoOsId: string) => ({ tipoOsId, dataAgendada: data, tecnicoIds: ["t1"], responsavelId: "t1" });
    const { prepararExecucao } = await import("@/lib/os/abertura");
    const { gerarOsDoOrcamento } = await import("@/lib/orcamentos/gerar-os-server");
    const { agendarCorretivas } = await import("@/lib/ocorrencias/lote-server");
    const { gerarOsDaOcorrencia } = await import("@/lib/pmoc-ocorrencias-gerar-server");
    const { gerarOsStartup } = await import("@/lib/projetos/entrega-server");
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.pmoc.create({ data: { id: "pm1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "Plano fictício", dataInicio: hoje(), dataExpiracao: hojeDiaCivil(new Date(), 300) } });
    await prisma.projeto.create({ data: { id: "ob1", empresaId: "e1", numero: "OB-1", titulo: "Obra fictícia", clienteId: "c1" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M1", projetoId: "ob1" } });
    const prazos: Record<string, Record<string, string | null>> = {};
    for (const tipo of ["com", "sem"]) {
      const prep = await prepararExecucao("e1", execucao(tipo));
      if ("erro" in prep) throw new Error(prep.erro);
      const orc = await prisma.orcamento.create({ data: { empresaId: "e1", codigo: `ORC-T-${++n}`, nome: "Troca", clienteId: "c1", criadoPorId: "uAdmin", status: "APROVADO", tokenPublico: `tok-${n}`, servicos: { create: [{ servicoId: "s1", descricao: "Troca", quantidade: 1, valorUnitario: 100, valorTotal: 100, ordem: 0 }] } } });
      const doOrc: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uAdmin", orcamentoId: orc.id, execucao: prep.execucao });
      const oc = (extra: object) => prisma.pmocOcorrencia.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "un1", data: hoje(), descricao: "Ruído no compressor", gravidade: "ALTA", ...extra } });
      const pend = await oc({ tipo: "ATENCAO" }), doPmoc = await oc({ pmocId: "pm1" });
      const [lote] = await agendarCorretivas({ empresaId: "e1", usuarioId: "uAdmin", tipos: [pend.tipo] } as any, [pend.id], execucao(tipo));
      const pmoc = await gerarOsDaOcorrencia("pm1", doPmoc.id, { empresaId: "e1", usuarioId: "uAdmin" }, execucao(tipo));
      const obra = await gerarOsStartup("e1", "ob1", { tipoOsId: tipo, tecnicoId: "t1", dataAgendada: data.slice(0, 10), equipamentoIds: ["eq1"] }, { usuarioId: "uAdmin", usuarioNome: "Admin" } as any);
      prazos[tipo] = {};
      for (const [k, id] of Object.entries({ orcamento: doOrc.os.id, pendencia: lote.id, pmoc: pmoc.id, obra: obra.id })) {
        const os = await prisma.ordemServico.findUnique({ where: { id }, select: { prazoExecucao: true } });
        prazos[tipo][k] = os.prazoExecucao ? chaveDiaCivil(os.prazoExecucao) : null;
      }
    }
    expect(prazos).toEqual({
      com: { orcamento: esperado, pendencia: esperado, pmoc: esperado, obra: esperado },
      sem: { orcamento: null, pendencia: null, pmoc: null, obra: null },
    });
  });

  it("garantia do serviço: a tela grava e a leitura usa; acima do limite, 400 sem gravar", async () => {
    const { garantiaServicoDias } = await import("@/lib/garantia/servidor");
    expect(await garantiaServicoDias("e1")).toBe(90);
    expect((await chamarRota("configuracoes", "PUT", { garantiaServicoDias: 30 })).status).toBe(200);
    expect(await garantiaServicoDias("e1")).toBe(30);
    expect((await chamarRota("configuracoes", "PUT", { garantiaServicoDias: 3651 })).status).toBe(400);
    expect(await garantiaServicoDias("e1")).toBe(30);
  });

  it("Formulário avaliado: desligado, a OS não mostra pontos; ligado, mostra", async () => {
    const { formulariosDaOs } = await import("@/lib/os/formularios-server");
    await prisma.equipamento.create({ data: { id: "eqF", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M2" } });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Vistoria", avaliado: false } });
    await prisma.formularioCampo.create({ data: { id: "k1", formularioId: "f1", label: "Estado do filtro", tipo: "SELECAO_UNICA", opcoes: ["Limpo", "Sujo"], pontos: { Limpo: 10 }, ordem: 0 } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-T-${++n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uAdmin", descricao: "Vistoria" } });
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Vistoria", tipoOsId: "com", dataAgendada: new Date() } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: a.id, equipamentoId: "eqF" } });
    await prisma.respostaFormularioEquipamento.create({ data: { empresaId: "e1", atividadeId: a.id, equipamentoId: "eqF", formularioId: "f1", campoId: "k1", resposta: "Limpo", respondidoEm: new Date() } });
    const cartao = async () => (await formulariosDaOs("e1", os.id)).find((f) => f.chave.startsWith("feq:"))!;
    const des = await cartao();
    expect(des.pontos).toBe(0);
    expect(des.perguntas[0].opcoes!.every((o) => o.pontos === 0)).toBe(true);
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { avaliado: true } });
    expect((await cartao()).pontos).toBe(10);
  });

  it("pesos do produto na NF-e: somam por quantidade; falta o de um produto, o campo fica em branco", async () => {
    const { propostaNfe, montar } = await import("@/lib/nfe/emissao-nfe-server");
    await prisma.produto.createMany({ data: [
      { id: "pA", empresaId: "e1", nome: "Compressor fictício", unidade: "un", ncm: "84143011", pesoLiquidoKg: 9.5, pesoBrutoKg: 10.25 },
      { id: "pB", empresaId: "e1", nome: "Suporte fictício", unidade: "un", ncm: "84143011", pesoLiquidoKg: 1.2 },
    ] });
    await prisma.orcamento.create({ data: { id: "oN", empresaId: "e1", codigo: "ORC-N", nome: "Venda", clienteId: "c1", criadoPorId: "uAdmin", status: "APROVADO", tokenPublico: "tok-n", produtos: { create: [
      { produtoId: "pA", descricao: "Compressor fictício", quantidade: 2, valorUnitario: 100, valorTotal: 200, ordem: 0 },
      { produtoId: "pB", descricao: "Suporte fictício", quantidade: 3, valorUnitario: 10, valorTotal: 30, ordem: 1 },
    ] } } });
    const origem = { tipo: "ORCAMENTO", id: "oN" } as const;
    expect((await propostaNfe("e1", { origem })).pesos).toEqual({ pesoLiquido: 22.6, pesoBruto: null });
    // Sem transporte informado (lote), a nota leva os pesos do cadastro; informado na tela, vale o da tela
    expect((await montar("e1", { origem })).transporte).toMatchObject({ pesoLiquido: 22.6, pesoBruto: null });
    expect((await montar("e1", { origem, transporte: { modalidadeFrete: 9, pesoLiquido: 5 } })).transporte).toEqual({ modalidadeFrete: 9, pesoLiquido: 5 });
    await prisma.produto.update({ where: { id: "pB" }, data: { pesoBrutoKg: 1.5 } });
    expect((await propostaNfe("e1", { origem })).pesos).toEqual({ pesoLiquido: 22.6, pesoBruto: 25 });
  });
});
