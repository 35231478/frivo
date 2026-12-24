/**
 * ROBÔ — CADA TIPO DE SERVIÇO (docs/app-tecnico/cada-tipo-de-servico.md): depois do seed-dia, troca as OS da Ana e do
 * Bruno pelos 11 tipos de serviço, com os tipos de OS como nascem numa empresa nova. Só na base local.
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts tests/robo/dia/servicos.ts dia.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Prisma, type TipoEquipamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { TIPOS_OS_PADRAO, chaveNome } from "@/lib/empresa/padroes";
import { materiaisAoConcluirPadrao } from "@/lib/tecnico/materiais-concluir";
import { criarFormulariosPadrao } from "@/lib/empresa/padroes-formularios";
import { maiorUsado } from "@/lib/numeracao-server";
import { registrarCarregado } from "@/lib/estoque/veiculo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "../seguranca.mjs";

/** "Novo tipo" com nome que o sistema não reconhece nasce sem o checklist geral (lib/os/perfil-tipo-os › sugestaoPorNome) */
const SEM_CHECKLIST = ["Desinstalação", "Elétrica e dutos"];
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));
type Eq = { tipo: TipoEquipamento; nome: string; local: string; capacidade: string; marca: string; fluido?: string; ligadaA?: number };
type Servico = { n: number; h: number; tipo: string; cliente: string; titulo: string; servico: string; eqs: Eq[]; dupla?: true; quem?: "Bruno"; valor: number; pecas?: [string, number][]; urgente?: true; garantia?: true; obra?: true };
const split = (nome: string, local: string, capacidade = "12.000 BTU/h", marca = "LG"): Eq => ({ tipo: "AR_CONDICIONADO_SPLIT", nome, local, capacidade, marca });
export const SERVICOS: Servico[] = [
  { n: 201, h: 7, tipo: "Instalação", cliente: "Clínica Sol", titulo: "Instalação de split no consultório 3", servico: "Instalação de split 18.000 BTU/h com start-up", eqs: [], valor: 850, pecas: [["Tubo de cobre 1/4\" (rolo 15 m)", 1], ["Cabo PP 4 x 2,5 mm² (m)", 6]] },
  { n: 202, h: 8, tipo: "Manutenção Corretiva", cliente: "Padaria Central", titulo: "Ar do salão não gela", servico: "Troca de compressor", eqs: [{ tipo: "PISO_TETO", nome: "Piso-teto Salão", local: "Salão", capacidade: "36.000 BTU/h", marca: "Elgin", fluido: "R-22" }], valor: 650 },
  { n: 203, h: 22, tipo: "Manutenção Corretiva", cliente: "Mercado Bom Dia", titulo: "Câmara fria sem refrigeração", servico: "Atendimento de urgência em câmara fria", eqs: [{ tipo: "CAMARA_FRIA", nome: "Câmara de congelados", local: "Depósito", capacidade: "5 HP", marca: "Elgin", fluido: "R-404A" }], valor: 900, urgente: true },
  { n: 204, h: 9, tipo: "Manutenção Preventiva", cliente: "Hotel Serra", titulo: "Preventiva do VRF", servico: "Preventiva de VRF", dupla: true, valor: 3200, eqs: [
    { tipo: "VRF", nome: "Condensadora VRF 1", local: "Cobertura", capacidade: "20 HP", marca: "Daikin" },
    ...Array.from({ length: 24 }, (_, k): Eq => ({ tipo: "VRF", nome: `Evaporadora ${101 + k}`, local: `Quarto ${101 + k}`, capacidade: "1,5 HP", marca: "Daikin", ligadaA: 0 })) ] },
  { n: 205, h: 10, tipo: "Manutenção Preventiva", cliente: "Shopping Vale", titulo: "Preventiva do chiller", servico: "Preventiva de chiller", dupla: true, valor: 2400, eqs: [{ tipo: "CHILLER", nome: "Chiller 1", local: "Central de água gelada", capacidade: "150 TR", marca: "Carrier", fluido: "R-134a" }] },
  { n: 206, h: 11, tipo: "Limpeza química", cliente: "Escola Aurora", titulo: "Limpeza química na oficina", servico: "Limpeza química com retirada", eqs: [split("Split Diretoria", "Diretoria", "24.000 BTU/h", "Midea")], valor: 420 },
  { n: 207, h: 13, tipo: "Orçamento/Vistoria", cliente: "Academia Forte", titulo: "Vistoria para orçamento", servico: "Vistoria", eqs: [], valor: 0 },
  { n: 208, h: 14, tipo: "Desinstalação", cliente: "Loja Bela", titulo: "Desinstalação de split", servico: "Desinstalação de split", eqs: [split("Split Vitrine", "Vitrine", "9.000 BTU/h", "Gree")], valor: 300 },
  { n: 209, h: 15, tipo: "Manutenção Corretiva", cliente: "Consultório Paz", titulo: "Vazamento de água após o serviço", servico: "Retorno em garantia", eqs: [split("Split Recepção", "Recepção")], valor: 0, garantia: true },
  { n: 210, h: 16, tipo: "Elétrica e dutos", cliente: "Igreja Matriz", titulo: "Reparo do duto e troca do disjuntor", servico: "Reparo de duto e elétrica", eqs: [], valor: 540 },
  { n: 211, h: 17, tipo: "Instalação", cliente: "Construtora Norte", titulo: "Infraestrutura do 2º pavimento", servico: "Infraestrutura de tubulação", eqs: [], valor: 0, obra: true, dupla: true },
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

  // Os tipos de OS como na empresa nova; os que ela não ganha (desinstalação, elétrica, limpeza química) como o "Novo tipo" grava
  const daEmpresa = await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } });
  const tipos = new Map(daEmpresa.map((t) => [chaveNome(t.nome), t.id]));
  const deFabrica = TIPOS_OS_PADRAO.map((t) => ({ nome: t.nome, cor: t.cor, exigeEquipamento: t.exigeEquipamento, pedirOrcamento: t.pedirOrcamento, avisarNaoAtendidos: t.avisarNaoAtendidos }));
  const novos = ["Desinstalação", "Limpeza química", "Elétrica e dutos"].map((nome) => ({ nome, cor: "#0E7490", exigeEquipamento: nome !== "Elétrica e dutos", pedirOrcamento: null, avisarNaoAtendidos: null }));
  for (const t of [...deFabrica, ...novos]) {
    const dados = { ...t, etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: !SEM_CHECKLIST.includes(t.nome), materiaisAoConcluir: materiaisAoConcluirPadrao(true), fotosAntesMinimo: 1, fotosDepoisMinimo: 1 };
    const id = tipos.get(chaveNome(t.nome));
    if (id) await prisma.tipoOs.update({ where: { id }, data: { ...dados, nome: undefined } });
    else tipos.set(chaveNome(t.nome), (await prisma.tipoOs.create({ data: { empresaId, ...dados }, select: { id: true } })).id);
  }

  // Os cinco formulários de split com que a empresa nova nasce
  if (!(await prisma.formularioTemplate.count({ where: { empresaId, origemBiblioteca: { startsWith: "split/instalacao" } } }))) await prisma.$transaction((tx) => criarFormulariosPadrao(tx, empresaId), { timeout: 60_000 });

  const tiposEq = new Map((await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, chaveEnum: { not: null } }, select: { id: true, chaveEnum: true } })).map((t) => [t.chaveEnum, t.id]));
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const produto = async (nome: string) => (await prisma.produto.findFirst({ where: { empresaId, nome }, select: { id: true } }))?.id;
  const { Ana, Bruno } = dia.pessoas as Record<"Ana" | "Bruno", { tecnicoId: string; usuarioId: string; equipeId: string; veiculoId: string }>;
  for (const nome of ["Tubo de cobre 1/4\" (rolo 15 m)", "Cabo PP 4 x 2,5 mm² (m)", "Suporte para condensadora 500 mm", "Produto para limpeza química de serpentina (5 L)", "Filtro secador 3/8\""]) {
    const id = await produto(nome);
    if (id) await registrarCarregado(empresaId, Ana.usuarioId, { veiculoId: Ana.veiculoId, produtoId: id, quantidade: 30 });
  }
  let seq = (await maiorUsado(prisma, empresaId, "os")) + 1;
  let qr = Math.max(1500, ...(await prisma.qrcode.findMany({ where: { empresaId }, select: { codigo: true } })).map((q) => Number(q.codigo.replace(/\D/g, "")) || 0)) + 1;
  for (const [i, s] of SERVICOS.entries()) {
    const nome = `Robô Dia ${s.cliente}`;
    const endereco = { cidade: "Goiânia", estado: "GO", bairro: "Setor Teste" };
    const cliente = await prisma.cliente.create({ data: { empresaId, nome, nomeFantasia: nome, cpfCnpj: `00.000.${300 + i}/0001-0${i % 10}`, segmento: "COMERCIO", email: `servico${i}@robo-dia.exemplo`, telefone: `(62) 90000-95${String(i).padStart(2, "0")}`, contato: `Contato ${s.cliente}`, endereco: "Rua dos Serviços", numero: String(i + 1), ...endereco, origem: "INDICACAO" } });
    const lat = -16.82 - i * 0.01, lon = -49.27;
    const unidade = await prisma.unidade.create({ data: { empresaId, clienteId: cliente.id, nome: "Principal", principal: true, logradouro: "Rua dos Serviços", numero: String(i + 1), ...endereco, latitude: lat, longitude: lon } });
    dia.locais[`servico${s.n}`] = { lat, lon, clienteId: cliente.id, unidadeId: unidade.id };
    const eqs: string[] = [];
    for (const [k, e] of s.eqs.entries()) {
      const eq = await prisma.equipamento.create({ data: { empresaId, unidadeId: unidade.id, tipo: e.tipo, tipoEquipamentoId: tiposEq.get(e.tipo), nome: e.nome, marca: e.marca, modelo: `T-${s.n}${k}`, capacidade: e.capacidade, localizacao: e.local, numeroSerie: `RT${s.n}${100 + k}`, fluido: e.fluido ?? "R-410A", tensao: "220 V", ligadaAId: e.ligadaA != null ? eqs[e.ligadaA] : null } });
      await prisma.qrcode.create({ data: { empresaId, codigo: `QR-${qr++}`, equipamentoId: eq.id } });
      eqs.push(eq.id);
    }
    const base = { empresaId, clienteId: cliente.id, unidadeId: unidade.id, criadoPorId: gestora.id, responsavelId: gestora.id, origem: "MANUAL" as const };
    // Garantia: o serviço de dez dias antes, já concluído, de que esta volta
    let garantiaDeOsId: string | null = null;
    if (s.garantia) {
      const antes = await prisma.ordemServico.create({ data: { ...base, numero: `OS-${seq++}`, descricao: "Limpeza e troca da bomba de dreno", status: "CONCLUIDA", equipamentoId: eqs[0], criadoEm: quando(-11, 9), dataConclusao: quando(-10, 11) } });
      await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: antes.id, tipoOsId: tipos.get("limpeza quimica")!, tecnicoId: Bruno.tecnicoId, titulo: "Limpeza e troca da bomba de dreno", status: "CONCLUIDA", dataAgendada: quando(-10, 9), iniciadaEm: quando(-10, 9), concluidaEm: quando(-10, 11), resumo: "Limpeza feita e bomba de dreno trocada.", equipamentos: { create: { equipamentoId: eqs[0], feito: true, feitoEm: quando(-10, 10) } } } });
      garantiaDeOsId = antes.id;
    }
    const obra = s.obra ? await prisma.projeto.create({ data: { empresaId, numero: `OBR-${900 + (seq % 1000)}`, titulo: "Climatização do edifício Norte", clienteId: cliente.id, unidadeId: unidade.id, responsavelId: gestora.id, situacao: "EM_EXECUCAO", dataInicio: data(-20), dataFim: data(60), etapas: { create: [{ empresaId, nome: "Infraestrutura do 2º pavimento", ordem: 0 }] } }, select: { id: true, etapas: { select: { id: true } } } }) : null;
    const os = await prisma.ordemServico.create({ data: { ...base, numero: `OS-${seq++}`, descricao: s.titulo, prioridade: s.urgente ? "URGENTE" : "NORMAL", status: "AGENDADA", equipamentoId: eqs.length === 1 ? eqs[0] : null, quantidadePrevista: eqs.length > 3 ? eqs.length : null, previsaoConclusao: data(2), prazoExecucao: data(2), criadoEm: quando(-1, 9), emGarantia: !!s.garantia, garantiaDeOsId } });
    if (obra) await prisma.projetoOs.create({ data: { empresaId, projetoId: obra.id, etapaId: obra.etapas[0].id, ordemServicoId: os.id, chave: "U" } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: s.servico, quantidade: dec(1), valorUnitario: dec(s.valor), valorTotal: dec(s.valor), tipo: "SERVICO", servicoId: servico.id, ordem: 0 } });
    for (const [j, [peca, q]] of (s.pecas ?? []).entries()) await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: peca, quantidade: dec(q), valorUnitario: dec(20), valorTotal: dec(20 * q), tipo: "PRODUTO", produtoId: (await produto(peca))!, ordem: j + 1 } });
    const a = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os.id, tipoOsId: tipos.get(chaveNome(s.tipo))!, tecnicoId: Ana.tecnicoId, equipeId: s.dupla ? Ana.equipeId : null, veiculoId: Ana.veiculoId, titulo: s.titulo, status: "AGENDADA", dataAgendada: quando(0, s.h), prazo: data(2), duracaoMin: Math.max(60, eqs.length * 15), criadoEm: os.criadoEm, tecnicosEquipe: { create: s.dupla ? [{ tecnicoId: Bruno.tecnicoId }] : [] }, equipamentos: { create: eqs.map((equipamentoId) => ({ equipamentoId })) } } });
    dia.os.push({ n: s.n, os: os.id, numero: os.numero, a: a.id, tipo: s.tipo, cliente: `servico${s.n}`, qtd: eqs.length, quem: "Ana", com: s.dupla ? "Bruno" : null, eqs, dia: 0, valor: s.valor });
  }
  writeFileSync(arquivo, JSON.stringify(dia, null, 1));
  console.log(`Robô (cada tipo de serviço): ${SERVICOS.length} OS da Ana e do Bruno em ${dia.dia}.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
