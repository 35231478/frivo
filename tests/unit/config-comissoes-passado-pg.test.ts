/**
 * Configurações › Comissões e Admissão no PostgreSQL real (dados fictícios):
 *  - inativar a regra do técnico não apaga a comissão prevista ("As comissões já geradas ficam"), e ela libera depois;
 *    a regra que passa o serviço a outra pessoa leva a prevista junto (a soma não passa de 100%);
 *  - a contagem do aviso "serviços já feitos" segue pessoa, cargo, serviço, categoria e a janela, sem ver outra empresa;
 *  - o retorno usa a mesma definição do Desempenho (a ocorrência automática da OS e a reclamação não contam como aviso);
 *  - tipo de OS inativo marcado como retorno aparece; o prazo da experiência fora do limite é recusado.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cfg_comissoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });
const DIA = 86_400_000;
const agora = new Date();
const haDias = (d: number) => new Date(agora.getTime() - d * DIA);

describe.skipIf(!URL_PG)("comissões: a regra nova e o passado (PostgreSQL real)", () => {
  let prisma: any;
  let exe: typeof import("@/lib/comissoes/executor-server");
  let n = 0;
  const logar = (permissoes: Permissoes = permissoesTotais()) => { sessao.atual = { user: { id: "uAdm", name: "Gestora", email: "adm@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };
  async function novaOs(o: { equipamentoId?: string; tecnicos?: string[]; servicoId?: string; feito?: boolean; feitoEm?: Date; empresaId?: string; status?: string } = {}) {
    const id = `os${++n}`, empresaId = o.empresaId ?? "e1", equipamentoId = o.equipamentoId ?? "q1";
    await prisma.ordemServico.create({ data: {
      id, empresaId, numero: `OS-${100 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uAdm" : "uB", descricao: "x", status: o.status ?? "ABERTA", criadoEm: haDias(12),
      itensOrcamento: { create: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, servicoId: o.servicoId ?? "sLimp", tipo: "SERVICO" }] },
    } });
    const [resp, ...equipe] = o.tecnicos ?? ["tCarlos", "tAna"];
    await prisma.atividadeOs.create({ data: { id: `at-${id}`, empresaId, ordemServicoId: id, titulo: "Limpeza", tipoOsId: "toPrev", tecnicoId: resp, status: "EM_ANDAMENTO", tecnicosEquipe: { create: equipe.map((tecnicoId) => ({ tecnicoId })) } } });
    if (empresaId === "e1") await prisma.atividadeEquipamento.create({ data: { atividadeId: `at-${id}`, equipamentoId, feito: o.feito !== false, feitoEm: o.feito === false ? null : o.feitoEm ?? haDias(10), feitoPorId: resp } });
    return id;
  }
  const doOs = async (id: string) => (await prisma.comissao.findMany({ where: { ordemServicoId: id }, orderBy: { beneficiarioNome: "asc" } })).map((c: any) => [c.beneficiarioNome, Number(c.valor)]);
  const liberado = async (id: string) => Number((await prisma.comissaoLancamento.aggregate({ where: { comissao: { ordemServicoId: id } }, _sum: { valor: true } }))._sum.valor ?? 0);
  const sinc = (id: string) => exe.sincronizarExecutor("e1", { osIds: [id] }, agora);
  const concluir = (id: string) => prisma.ordemServico.update({ where: { id }, data: { status: "CONCLUIDA", dataConclusao: haDias(1) } });
  const soRegras = async (...rs: Record<string, unknown>[]) => {
    await prisma.comissaoRegra.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    for (const r of rs) await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, ...r } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    exe = await import("@/lib/comissoes/executor-server");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@ficticio.test" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", comissaoEquipeDesde: null } });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Gestora", email: "adm@ficticio.test", senha: "x" }, { id: "uCarlos", empresaId: "e1", nome: "Carlos", email: "carlos@ficticio.test", senha: "x" },
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@ficticio.test", senha: "x" },
    ] });
    await prisma.cargo.createMany({ data: [{ id: "cgTec", empresaId: "e1", nome: "Técnico" }, { id: "cgAj", empresaId: "e1", nome: "Ajudante" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "tCarlos", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", email: "carlos@ficticio.test", cargoId: "cgTec" }, { id: "tAna", empresaId: "e1", nome: "Ana", cpf: "2", telefone: "1", email: "ana@ficticio.test", cargoId: "cgAj" },
      { id: "tBeto", empresaId: "e2", nome: "Beto", cpf: "3", telefone: "1", email: "beto@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício" }, { id: "c2", empresaId: "e2", nome: "Padaria" }] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.servico.createMany({ data: [{ id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "L1", categoria: "Manutenção" }, { id: "sInst", empresaId: "e1", nome: "Instalação", codigo: "I1", categoria: "Instalação" }] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split" } });
    await prisma.equipamento.createMany({ data: ["q1", "q2", "q3", "q4"].map((id) => ({ id, empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: id, patrimonio: id, tipoEquipamentoId: "te1" })) });
    await prisma.tipoOs.createMany({ data: [{ id: "toPrev", empresaId: "e1", nome: "Preventiva" }, { id: "toCorr", empresaId: "e1", nome: "Corretiva" }, { id: "toVelho", empresaId: "e1", nome: "Chamado antigo", ativo: false }, { id: "toVelho2", empresaId: "e1", nome: "Outro antigo", ativo: false }] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("D4: inativar a regra não apaga a prevista, e a conclusão a libera; relatório ou pessoa fora ainda tira", async () => {
    await soRegras({ id: "r1" });
    const os = await novaOs(), outra = await novaOs();
    await sinc(os); await sinc(outra);
    expect(await doOs(os)).toEqual([["Ana", 15], ["Carlos", 15]]);
    await prisma.comissaoRegra.update({ where: { id: "r1" }, data: { ativo: false } });
    expect((await sinc(os)).removidas).toBe(0);
    expect(await doOs(os)).toEqual([["Ana", 15], ["Carlos", 15]]);
    await concluir(os);
    await sinc(os);
    expect(await liberado(os)).toBe(30);
    // com a regra inativa nada novo nasce
    const nova = await novaOs();
    await sinc(nova);
    expect(await doOs(nova)).toEqual([]);
    // quem saiu do serviço perde a prevista, com regra ou sem
    await prisma.atividadeTecnico.deleteMany({ where: { atividadeId: `at-${outra}` } });
    await sinc(outra);
    expect(await doOs(outra)).toEqual([["Carlos", 15]]);
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: `at-${outra}` }, data: { feito: false } });
    await sinc(outra);
    expect(await doOs(outra)).toEqual([]);
  });

  it("D4: uma de duas regras inativada — a prevista das duas pessoas fica, sem passar de 100%", async () => {
    await soRegras({ id: "rC", quemTipo: "PESSOA", usuarioId: "uCarlos" }, { id: "rA", quemTipo: "PESSOA", usuarioId: "uAna" });
    const os = await novaOs();
    await sinc(os);
    await prisma.comissaoRegra.update({ where: { id: "rA" }, data: { ativo: false } });
    await sinc(os);
    expect(await doOs(os)).toEqual([["Ana", 15], ["Carlos", 15]]);
    // o serviço novo já segue a regra de hoje: só o Carlos
    const nova = await novaOs();
    await sinc(nova);
    expect(await doOs(nova)).toEqual([["Carlos", 30]]);
  });

  it("D4: a regra que passa para outra pessoa leva a prevista (100% da linha), e a já liberada fica", async () => {
    await soRegras({ id: "rT", quemTipo: "PESSOA", usuarioId: "uCarlos" });
    const os = await novaOs();
    await sinc(os);
    expect(await doOs(os)).toEqual([["Carlos", 30]]);
    await prisma.comissaoRegra.update({ where: { id: "rT" }, data: { usuarioId: "uAna" } });
    await sinc(os);
    expect(await doOs(os)).toEqual([["Ana", 30]]);
    // muda só o "Sobre", e nenhuma regra dá o serviço a ninguém: a prevista fica
    await prisma.comissaoRegra.update({ where: { id: "rT" }, data: { sobreTipo: "SERVICO", servicoId: "sInst" } });
    await sinc(os);
    expect(await doOs(os)).toEqual([["Ana", 30]]);
  });

  it("D3: o aviso conta as OS já atendidas da pessoa, do cargo, do serviço e da categoria, na janela e na empresa", async () => {
    await prisma.ordemServico.updateMany({ where: { empresaId: "e1" }, data: { status: "CANCELADA" } });
    await novaOs({ tecnicos: ["tCarlos"] });
    await novaOs({ tecnicos: ["tCarlos", "tAna"], servicoId: "sInst" });
    await novaOs({ tecnicos: ["tAna"], feito: false }); // nada feito: não conta
    const velha = await novaOs({ tecnicos: ["tCarlos"] });
    await prisma.$executeRawUnsafe(`UPDATE ordens_servico SET atualizado_em = now() - interval '200 days' WHERE id = '${velha}'`);
    await novaOs({ empresaId: "e2", tecnicos: ["tBeto"], status: "CONCLUIDA" }).catch(() => null);
    const { POST } = await import("@/app/api/comissoes/regras/alcance/route");
    const contar = async (r: Record<string, unknown>) => {
      const res: Response = await POST(new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify({ quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5, ...r }) }));
      return [res.status, (await res.json()).os];
    };
    logar();
    expect(await contar({})).toEqual([200, 2]);
    expect(await contar({ quemTipo: "PESSOA", usuarioId: "uAna" })).toEqual([200, 1]);
    expect(await contar({ quemTipo: "CARGO", cargoId: "cgTec" })).toEqual([200, 2]);
    expect(await contar({ sobreTipo: "SERVICO", servicoId: "sInst" })).toEqual([200, 1]);
    expect(await contar({ sobreTipo: "CATEGORIA", categoria: "manutencao" })).toEqual([200, 1]);
    expect(await contar({ sobreTipo: "PECAS" })).toEqual([200, 0]);
    expect(await contar({ papel: "VENDEDOR" })).toEqual([200, 0]);
    expect(await contar({ valor: -1 })).toEqual([400, undefined]);
    logar({ ...permissoesTotais(), desempenho: { visualizar: true, gerenciar: false } } as unknown as Permissoes);
    expect((await contar({}))[0]).toBe(403);
  });

  it("D8: a ocorrência automática da OS e a reclamação não livram do retorno; a que o técnico registrou livra", async () => {
    await soRegras({ id: "rR" });
    await prisma.desempenhoTipoRetorno.createMany({ data: [{ empresaId: "e1", tipoOsId: "toCorr" }], skipDuplicates: true });
    const voltar = (id: string, eq: string, eqPreventiva?: string) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero: id, clienteId: "c1", criadoPorId: "uAdm", descricao: "Voltou", status: "ABERTA", criadoEm: haDias(5),
      atividades: { create: [
        { empresaId: "e1", titulo: "Corretiva", tipoOsId: "toCorr", status: "AGENDADA", equipamentos: { create: [{ equipamentoId: eq }] } },
        ...(eqPreventiva ? [{ empresaId: "e1", titulo: "Preventiva", tipoOsId: "toPrev", status: "AGENDADA", equipamentos: { create: [{ equipamentoId: eqPreventiva }] } }] : []),
      ] },
    } });
    const ocorrencia = (os: string, eq: string, d: Record<string, unknown>) => prisma.pmocOcorrencia.create({ data: { empresaId: "e1", data: haDias(10), descricao: "x", gravidade: "MEDIA", clienteId: "c1", unidadeId: "u1", ordemServicoId: os, equipamentoId: eq, ...d } });
    const a = await novaOs({ equipamentoId: "q2" }), b = await novaOs({ equipamentoId: "q3" }), p = await novaOs({ equipamentoId: "q4" });
    await ocorrencia(a, "q2", { origem: "OS" });
    await ocorrencia(a, "q2", { tipo: "RECLAMACAO" });
    await ocorrencia(b, "q3", { tipo: "PARADO" });
    await voltar("RET-A", "q2", "q4");
    await voltar("RET-B", "q3");
    expect((await sinc(a)).revisoes).toBe(2);
    expect((await sinc(b)).revisoes).toBe(0);
    // o equipamento da atividade preventiva da mesma OS não voltou
    expect((await sinc(p)).revisoes).toBe(0);
  });

  it("D12: o tipo inativo marcado como retorno aparece; o inativo sem marca não", async () => {
    await prisma.desempenhoTipoRetorno.create({ data: { empresaId: "e1", tipoOsId: "toVelho" } });
    const t = await (await import("@/lib/comissoes/servidor")).telaDeComissoes("e1");
    expect(t.opcoes.tiposOs.map((x: any) => [x.id, x.ativo])).toEqual([["toVelho", false], ["toCorr", true], ["toPrev", true]]);
  });

  it("D16: a experiência de 0 a 90 grava; fora disso é recusada e nada muda", async () => {
    const { salvarConfig, configDaEmpresa } = await import("@/lib/admissao/admissao-server");
    expect((await salvarConfig("e1", { experienciaDias: 0, experienciaProrrogacaoDias: 90 })).experienciaProrrogacaoDias).toBe(90);
    for (const v of [-1, 91, 45.5]) await expect(salvarConfig("e1", { experienciaDias: v })).rejects.toThrow("Período de experiência: informe de 0 a 90 dias.");
    await expect(salvarConfig("e1", { experienciaProrrogacaoDias: 200 })).rejects.toThrow("0 a 90");
    expect(await configDaEmpresa("e1")).toMatchObject({ experienciaDias: 0, experienciaProrrogacaoDias: 90 });
  });
});
