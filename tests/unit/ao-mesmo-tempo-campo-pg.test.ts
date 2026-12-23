/**
 * Ao mesmo tempo, OS, app do técnico e plano de manutenção (PostgreSQL real e rotas reais): 2, 5 e 20 pedidos
 * juntos. O resultado é um só; quem chega depois recebe a frase, nunca erro interno.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-campo-pg
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { chamar, juntos, JUNTOS, prepararBanco, soUmValeu, type Resposta } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_campo_${process.pid}`;
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("Ao mesmo tempo: OS, app e plano de manutenção (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const HOJE = chaveHojeBR();
  const produto = async (saldo = 100) => prisma.produto.create({ data: { empresaId: "e1", nome: `Filtro ${++n}`, unidade: "un", controlaEstoque: true, saldo } });
  const semErroInterno = (rs: Resposta[]) => expect(rs.filter((r) => r.status >= 500).map((r) => r.json), "nenhum erro interno").toEqual([]);
  const visita = async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-T-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "Ar pingando" } });
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    return { os, at };
  };
  const subir = (ops: unknown[]) => chamar("tecnico/sync", "POST", {}, { operacoes: ops, agora: new Date().toISOString() });
  const como = (quem: "u1" | "uT") => {
    sessao.atual = { user: { id: quem, name: quem === "u1" ? "Ana Souza" : "João Lima", email: `${quem}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: quem === "uT" ? "t1" : null } };
  };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", controlarEstoqueVeiculo: true, comissaoQuando: "APROVACAO" } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "u1@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Lima", email: "uT@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Lima", cpf: "1", telefone: "1", email: "uT@x.com", salario: 3000 } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "u1", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças Sul" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("concluir a OS, o mesmo envio repetido: conclui uma vez", async () => {
      como("uT"); const { os, at } = await visita();
      const op = { id: randomUUID(), tipo: "concluir", atividadeId: at.id, em: new Date().toISOString(), dados: { resumo: "Feito", semEquipamentoMotivo: "Visita sem equipamento" } };
      const rs = await juntos(N, () => subir([op]));
      semErroInterno(rs);
      expect(rs.flatMap((r) => r.json.resultados).filter((x: any) => !x.ok)).toEqual([]);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "Status da atividade alterado" } })).toBe(1);
    });
    it("o app envia e o escritório conclui juntos: conclui uma vez", async () => {
      como("uT"); const { os, at } = await visita();
      const rs = await juntos(N, () => subir([{ id: randomUUID(), tipo: "concluir", atividadeId: at.id, em: new Date().toISOString(), dados: { resumo: "Feito", semEquipamentoMotivo: "Visita sem equipamento" } }]));
      semErroInterno(rs);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "Status da atividade alterado" } })).toBe(1);
    });
    it("material, comentário e despesa do app, o mesmo envio repetido: um de cada", async () => {
      como("uT"); const { os, at } = await visita(); const p = await produto();
      const em = new Date().toISOString();
      const ops = [
        { id: randomUUID(), tipo: "material", atividadeId: at.id, em, dados: { clientId: randomUUID(), produtoId: p.id, quantidade: 2 } },
        { id: randomUUID(), tipo: "comentario", atividadeId: at.id, em, dados: { clientId: randomUUID(), texto: "Peça trocada" } },
        { id: randomUUID(), tipo: "despesa", atividadeId: at.id, em, dados: { clientId: randomUUID(), categoria: "PEDAGIO", valor: 12.5, data: HOJE, pagamento: "PROPRIO", foto: FOTO } },
        { id: randomUUID(), tipo: "adicional", atividadeId: at.id, em, dados: { clientId: randomUUID(), descricao: "Troca de capacitor" } },
      ];
      const rs = await juntos(N, () => subir(ops));
      semErroInterno(rs);
      expect(rs.flatMap((r) => r.json.resultados).filter((x: any) => !x.ok).map((x: any) => x.erro)).toEqual([]);
      expect([await prisma.atividadeMaterial.count({ where: { ordemServicoId: os.id } }), await prisma.osComentario.count({ where: { ordemServicoId: os.id } }), await prisma.despesaCampo.count({ where: { ordemServicoId: os.id } })]).toEqual([1, 1, 1]);
    });
    it("pausar e retomar, o mesmo envio repetido: uma pausa", async () => {
      como("uT"); const { at } = await visita();
      const rs = await juntos(N, () => subir([{ id: randomUUID(), tipo: "pausar", atividadeId: at.id, em: new Date().toISOString(), dados: { clientId: randomUUID(), motivoId: null, motivo: "Almoço", impedimento: false } }]));
      semErroInterno(rs);
      expect(await prisma.atividadePausa.count({ where: { atividadeId: at.id } }), JSON.stringify(rs[0].json)).toBe(1);
    });
    it("cancelar a visita pelo escritório: uma mudança no histórico", async () => {
      como("u1"); const { os, at } = await visita();
      // Quem lê a visita já cancelada recebe o resultado (nada a mudar); quem cruza com a outra gravação, a frase
      const rs = await juntos(N, () => chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: os.id, atividadeId: at.id }, { status: "CANCELADA" }));
      semErroInterno(rs);
      expect(rs.some((r) => r.status === 200)).toBe(true);
      for (const r of rs.filter((x) => x.status !== 200)) expect([r.status, r.json.erro.length > 10]).toEqual([409, true]);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "Status da atividade alterado" } })).toBe(1);
    });
    it("PMOC, o mesmo item do cronograma: entra uma vez", async () => {
      como("u1");
      const p = await prisma.pmoc.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: `Plano ${++n}`, status: "RASCUNHO", dataInicio: new Date("2028-01-01"), dataExpiracao: new Date("2028-12-31"), equipamentos: { create: [{ equipamentoId: "eq1" }] } } });
      soUmValeu(await juntos(N, () => chamar("pmocs/[id]/cronograma", "POST", { id: p.id }, { tipoOsId: "to1", dataInicio: "2028-01-01", intervaloMeses: 3, diaExecucao: 10 })));
      expect(await prisma.pmocCronograma.count({ where: { pmocId: p.id } })).toBe(1);
    });
    it("PMOC, criar os planos do contrato: um plano por local", async () => {
      como("u1");
      const k = await prisma.contrato.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CT-${++n}`, tipo: "MANUTENCAO_PREVENTIVA", periodicidade: "MENSAL", dataInicio: new Date("2027-03-01"), unidades: { create: [{ unidadeId: "un1" }] }, recorrenciasLocais: { create: [{ empresaId: "e1", unidadeId: "un1", ativa: true, frequencia: "MENSAL", tipoOsId: "to1", dataPrimeiraOs: new Date("2027-03-10") }] } } });
      semErroInterno(await juntos(N, () => chamar("pmocs/do-contrato", "POST", {}, { contratoId: k.id })));
      expect(await prisma.pmoc.count({ where: { contratoId: k.id } })).toBe(1);
    });
  });

  it("o banco recusa a reserva de um envio: só ele volta com falha, e a mensagem seguinte do lote é gravada", async () => {
    como("uT"); const { os, at } = await visita(); const outra = await visita();
    const em = new Date().toISOString(), falha = randomUUID();
    const op = (id: string, atividadeId: string) => ({ id, tipo: "comentario", atividadeId, em, dados: { clientId: randomUUID(), texto: "Peça trocada" } });
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".sync_operacoes ADD CONSTRAINT recusa_teste CHECK (id <> '${falha}')`);
    const r = await subir([op(falha, at.id), op(randomUUID(), outra.at.id)]);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".sync_operacoes DROP CONSTRAINT recusa_teste`);
    expect([r.status, r.json.resultados.map((x: any) => x.ok)]).toEqual([200, [false, true]]);
    expect([await prisma.osComentario.count({ where: { ordemServicoId: os.id } }), await prisma.osComentario.count({ where: { ordemServicoId: outra.os.id } })]).toEqual([0, 1]);
  });
});
