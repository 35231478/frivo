/**
 * SEGURANÇA ANTES DE VENDER (24/12), sigilo dentro da empresa: a resposta do cadastro do colaborador leva só o que a ficha
 * mostra (pagamento, admissão e posição têm tela e permissão próprias), e a foto do serviço adicional segue "Ver só os
 * próprios" como a foto do atendimento.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FORA_DA_FICHA } from "@/lib/colaborador/ficha";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const a = (m: string) => daEmpresa("a", m);
const banco = bancoComDuasEmpresas("teste_seg_sigilo");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe.skipIf(!URL_PG)("segurança: sigilo nas respostas", () => {
  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => entrar(sessao, "a", "administrador"));

  it("cadastro do colaborador: nenhuma resposta leva pagamento, admissão nem posição; o salário só com Custo de pessoal", async () => {
    const id = a("Tecnico");
    await banco.prisma.tecnico.update({ where: { id }, data: { salario: 7391.57, pixChave: "pix-ficticio", titularDocumento: "39053344705" } });
    const fora = FORA_DA_FICHA.filter((c) => c !== "salario");
    const conferir = (json: any, salario: boolean) => {
      for (const campo of fora) expect(json, campo).not.toHaveProperty(campo);
      expect("salario" in json).toBe(salario);
    };
    for (const [perfil, salario] of [["administrador", true], ["supervisor", false]] as const) {
      entrar(sessao, "a", perfil);
      const lido = await pedir("tecnicos/[id]", "GET", { params: { id } });
      expect(lido.status, lido.texto).toBe(200);
      expect(lido.json.nome).toContain("CANARIO_A");
      conferir(lido.json, salario);
      const salvo = await pedir("tecnicos/[id]", "PATCH", { params: { id }, corpo: { nome: "CANARIO_A Pessoa", telefone: "(62) 90000-0000" } });
      expect(salvo.status, salvo.texto).toBe(200);
      for (const campo of FORA_DA_FICHA.filter((c) => c !== "salario")) expect(salvo.json, campo).not.toHaveProperty(campo);
    }
    // Nada mudou no banco: só a resposta
    expect((await banco.prisma.tecnico.findUnique({ where: { id } })).pixChave).toBe("pix-ficticio");
  }, 60_000);

  it("foto do serviço adicional: com 'Ver só os próprios', só a da OS da própria pessoa", async () => {
    const id = a("ServicoAdicionalFoto");
    await banco.prisma.servicoAdicionalFoto.update({ where: { id }, data: { url: PNG, chaveArquivo: null, chaveMiniatura: null } });
    await banco.prisma.ordemServico.update({ where: { id: a("OrdemServico") }, data: { vendedorId: null, criadoPorId: a("Usuario") } });
    const abrir = async (muda = {}) => { entrar(sessao, "a", "supervisor", { ordens: muda }); return (await pedir("servicos-adicionais/fotos/[id]", "GET", { params: { id } })).status; };
    expect(await abrir()).toBe(200);
    expect(await abrir({ verSoProprios: true })).toBe(404);
    await banco.prisma.ordemServico.update({ where: { id: a("OrdemServico") }, data: { criadoPorId: sessao.atual.user.id } });
    expect(await abrir({ verSoProprios: true })).toBe(200);
    entrar(sessao, "b", "administrador");
    expect((await pedir("servicos-adicionais/fotos/[id]", "GET", { params: { id } })).status).toBe(404);
  }, 60_000);
});
