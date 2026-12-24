/**
 * ROBÔ — UMA SEMANA DE RUA (docs/app-tecnico/uma-semana.md): depois do seed-dia, troca as OS da Ana e do Bruno por uma
 * semana de serviços diferentes, da segunda (o dia do seed-dia) à madrugada do sábado. Só na base local.
 *  - 101 seg: corretiva de VRF (condensadora e 2 internas ligadas a ela), que vai precisar da placa;
 *  - 102 ter: preventiva de 2 chillers, em dupla;
 *  - 103 qua: instalação, com material previsto menor que o usado;
 *  - 104 qui: higienização de 20 splits, em dupla;
 *  - 105 sex 22h: câmara fria parada, que vira o dia.
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts tests/robo/dia/semana.ts dia.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Prisma, type TipoEquipamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { maiorUsado } from "@/lib/numeracao-server";
import { registrarCarregado } from "@/lib/estoque/veiculo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "../seguranca.mjs";

const PLACA = "Placa inversora de VRF (robô)";
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));
type Eq = { tipo: TipoEquipamento; nome: string; local: string; capacidade: string; marca: string; ligadaA?: number };
type Quem = "Ana" | "Bruno";
const splits: Eq[] = Array.from({ length: 20 }, (_, k) => ({ tipo: "AR_CONDICIONADO_SPLIT", nome: `Split Quarto ${101 + k}`, local: `Quarto ${101 + k}`, capacidade: "12.000 BTU/h", marca: ["Elgin", "Gree", "Midea"][k % 3] }));
const SEMANA: { n: number; dia: number; h: number; tipo: string; cliente: string; titulo: string; eqs: Eq[]; quem: Quem; com?: Quem; valor: number; pecas?: [string, number][] }[] = [
  { n: 101, dia: 0, h: 8, tipo: "Manutenção corretiva", cliente: "Hospital Serra", titulo: "VRF parado com erro na placa", quem: "Ana", valor: 1200, eqs: [
    { tipo: "VRF", nome: "Condensadora VRF 1", local: "Cobertura", capacidade: "20 HP", marca: "Daikin" },
    { tipo: "VRF", nome: "Interna Recepção", local: "Recepção", capacidade: "2 HP", marca: "Daikin", ligadaA: 0 },
    { tipo: "VRF", nome: "Interna Farmácia", local: "Farmácia", capacidade: "1,5 HP", marca: "Daikin", ligadaA: 0 },
  ] },
  { n: 102, dia: 1, h: 7, tipo: "Manutenção preventiva", cliente: "Shopping Vale", titulo: "Preventiva dos chillers", quem: "Ana", com: "Bruno", valor: 2400, eqs: [
    { tipo: "CHILLER", nome: "Chiller 1", local: "Central de água gelada", capacidade: "150 TR", marca: "Carrier" },
    { tipo: "CHILLER", nome: "Chiller 2", local: "Central de água gelada", capacidade: "150 TR", marca: "Trane" },
  ] },
  { n: 103, dia: 2, h: 9, tipo: "Instalação", cliente: "Clínica Sol", titulo: "Instalação de split no consultório 3", quem: "Ana", valor: 850, pecas: [["Tubo de cobre 1/4\" (rolo 15 m)", 1], ["Cabo PP 4 x 2,5 mm² (m)", 6]],
    eqs: [{ tipo: "AR_CONDICIONADO_SPLIT", nome: "Split Consultório 3", local: "Consultório 3", capacidade: "18.000 BTU/h", marca: "LG" }] },
  { n: 104, dia: 3, h: 8, tipo: "Higienização", cliente: "Pousada Rio", titulo: "Higienização dos quartos", quem: "Ana", com: "Bruno", valor: 3600, eqs: splits },
  { n: 105, dia: 4, h: 22, tipo: "Manutenção corretiva", cliente: "Mercado Bom Dia", titulo: "Câmara fria sem refrigeração", quem: "Ana", valor: 900, eqs: [{ tipo: "CAMARA_FRIA", nome: "Câmara de congelados", local: "Depósito", capacidade: "5 HP", marca: "Elgin" }] },
];

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const arquivo = process.argv.at(-1)!;
  const dia = JSON.parse(readFileSync(arquivo, "utf8"));
  const { empresaId } = dia as { empresaId: string };
  const [Y, M, D] = String(dia.dia).split("-").map(Number);
  const quando = (d: number, h: number) => new Date(Date.UTC(Y, M - 1, D + d, h + 3));
  const data = (d: number) => new Date(Date.UTC(Y, M - 1, D + d));
  const gestora = await prisma.usuario.findFirstOrThrow({ where: { email: LOGIN_GESTORA.email }, select: { id: true } });
  await prisma.ordemServico.deleteMany({ where: { empresaId, id: { in: dia.os.filter((o: { quem: string }) => ["Ana", "Bruno"].includes(o.quem)).map((o: { os: string }) => o.os) } } });
  dia.os = dia.os.filter((o: { quem: string }) => !["Ana", "Bruno"].includes(o.quem));
  const tipos = new Map((await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } })).map((t) => [t.nome, t.id]));
  const tiposEq = new Map((await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, chaveEnum: { not: null } }, select: { id: true, chaveEnum: true } })).map((t) => [t.chaveEnum, t.id]));
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const produto = async (nome: string) => (await prisma.produto.findFirst({ where: { empresaId, nome }, select: { id: true } }))?.id;
  const placa = (await produto(PLACA)) ?? (await prisma.produto.create({ data: { empresaId, nome: PLACA, valorPadrao: dec(2800), controlaEstoque: true }, select: { id: true } })).id;
  const { Ana, Bruno } = dia.pessoas as Record<Quem, { tecnicoId: string; usuarioId: string; equipeId: string; veiculoId: string }>;
  // O veículo leva o que a instalação usa (a placa entra só quando chega)
  for (const nome of ["Tubo de cobre 1/4\" (rolo 15 m)", "Cabo PP 4 x 2,5 mm² (m)", "Suporte para condensadora 500 mm", "Produto para limpeza química de serpentina (5 L)", "Filtro secador 3/8\""]) {
    const id = await produto(nome);
    if (id) await registrarCarregado(empresaId, Ana.usuarioId, { veiculoId: Ana.veiculoId, produtoId: id, quantidade: 30 });
  }
  let seq = (await maiorUsado(prisma, empresaId, "os")) + 1;
  let qr = Math.max(1500, ...(await prisma.qrcode.findMany({ where: { empresaId }, select: { codigo: true } })).map((q) => Number(q.codigo.replace(/\D/g, "")) || 0)) + 1;
  for (const [i, s] of SEMANA.entries()) {
    const nome = `Robô Dia ${s.cliente}`;
    const endereco = { cidade: "Goiânia", estado: "GO", bairro: "Setor Teste" };
    const cliente = await prisma.cliente.create({ data: { empresaId, nome, nomeFantasia: nome, cpfCnpj: `00.000.${200 + i}/0001-0${i}`, segmento: "COMERCIO", email: `semana${i}@robo-dia.exemplo`, telefone: `(62) 90000-94${String(i).padStart(2, "0")}`, contato: `Contato ${s.cliente}`, endereco: "Rua da Semana", numero: String(i + 1), ...endereco, origem: "INDICACAO" } });
    const lat = -16.72 - i * 0.01, lon = -49.27;
    const unidade = await prisma.unidade.create({ data: { empresaId, clienteId: cliente.id, nome: "Principal", principal: true, logradouro: "Rua da Semana", numero: String(i + 1), ...endereco, latitude: lat, longitude: lon } });
    dia.locais[`semana${s.n}`] = { lat, lon, clienteId: cliente.id, unidadeId: unidade.id };
    const eqs: string[] = [];
    for (const [k, e] of s.eqs.entries()) {
      const eq = await prisma.equipamento.create({ data: { empresaId, unidadeId: unidade.id, tipo: e.tipo, tipoEquipamentoId: tiposEq.get(e.tipo), nome: e.nome, marca: e.marca, modelo: `S-${s.n}${k}`, capacidade: e.capacidade, localizacao: e.local, numeroSerie: `RS${s.n}${100 + k}`, fluido: "R-410A", tensao: "220 V", ligadaAId: e.ligadaA != null ? eqs[e.ligadaA] : null } });
      await prisma.qrcode.create({ data: { empresaId, codigo: `QR-${qr++}`, equipamentoId: eq.id } });
      eqs.push(eq.id);
    }
    const os = await prisma.ordemServico.create({ data: { empresaId, numero: `OS-${seq++}`, clienteId: cliente.id, unidadeId: unidade.id, criadoPorId: gestora.id, responsavelId: gestora.id, descricao: s.titulo, prioridade: s.n === 105 ? "URGENTE" : "NORMAL", status: "AGENDADA", equipamentoId: eqs.length === 1 ? eqs[0] : null, quantidadePrevista: eqs.length > 3 ? eqs.length : null, previsaoConclusao: data(s.dia + 1), prazoExecucao: data(s.dia + 1), criadoEm: quando(-1, 9), origem: "MANUAL" } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: s.tipo, quantidade: dec(1), valorUnitario: dec(s.valor), valorTotal: dec(s.valor), tipo: "SERVICO", servicoId: servico.id, ordem: 0 } });
    for (const [j, [peca, q]] of (s.pecas ?? []).entries()) await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: peca, quantidade: dec(q), valorUnitario: dec(20), valorTotal: dec(20 * q), tipo: "PRODUTO", produtoId: (await produto(peca))!, ordem: j + 1 } });
    const quem = s.quem === "Ana" ? Ana : Bruno, com = s.com === "Bruno" ? Bruno : null;
    const a = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os.id, tipoOsId: tipos.get(s.tipo)!, tecnicoId: quem.tecnicoId, equipeId: com ? quem.equipeId : null, veiculoId: quem.veiculoId, titulo: s.titulo, status: "AGENDADA", dataAgendada: quando(s.dia, s.h), prazo: data(s.dia + 1), duracaoMin: Math.max(120, eqs.length * 20), criadoEm: os.criadoEm, tecnicosEquipe: { create: com ? [{ tecnicoId: com.tecnicoId }] : [] }, equipamentos: { create: eqs.map((equipamentoId) => ({ equipamentoId })) } } });
    dia.os.push({ n: s.n, os: os.id, numero: os.numero, a: a.id, tipo: s.tipo, cliente: `semana${s.n}`, qtd: eqs.length, quem: s.quem, com: s.com ?? null, eqs, dia: s.dia, valor: s.valor });
  }
  dia.placa = placa;
  writeFileSync(arquivo, JSON.stringify(dia, null, 1));
  console.log(`Robô (uma semana): ${SEMANA.length} OS da Ana e do Bruno, de ${dia.dia} em diante.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
