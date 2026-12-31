/**
 * ROBÔ: A SEMANA DE QUEM DESPACHA (docs/varredura/despacho-semana.md): 4 equipes de campo, 15 contratos e 10 visitas de limpeza
 * por dia, de segunda a sexta, com a preventiva de dois dias, o chamado urgente do portal e as visitas que a chuva deixou para trás.
 *
 * Roda depois do seed da demonstração, no mesmo banco local de QA, na empresa Polar. As OS e as equipes da demonstração saem do
 * caminho (OS concluídas há um ano, equipes e colaboradores inativos): a semana fica só com o que está aqui.
 *
 * Tudo fictício, com a senha de demonstração. Pode rodar de novo: apaga o que criou. SEMANA_DIA=AAAA-MM-DD é a segunda-feira;
 * "hoje" é a terça. O servidor sobe com o relógio nela (ROBO_RELOGIO). Recusa banco que não seja local.
 *
 *   SEMANA_DIA=2027-01-04 DATABASE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-semana.ts
 */
import bcrypt from "bcryptjs";
import { Prisma, type StatusAtividade, type StatusOS } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PRESETS } from "@/lib/permissoes";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA, SENHA_DEMO, cpfFicticio } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const EMAIL = (p: string) => `semana.${p.normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase()}@polarclima.exemplo`;
const EQUIPES = [
  { nome: "Equipe Norte", cor: "#0E7490", membros: ["Adriano Lima", "Bruna Rocha"] },
  { nome: "Equipe Sul", cor: "#B45309", membros: ["Célio Prado", "Dalva Nunes"] },
  { nome: "Equipe Leste", cor: "#4D7C0F", membros: ["Edson Faria", "Flávia Teles"] },
  { nome: "Equipe Oeste", cor: "#7E22CE", membros: ["Gilson Braga", "Heloísa Matos"] },
] as const;
/** 15 contratos: nome, quantos equipamentos, posição em Goiânia (graus) */
const CLIENTES: [string, number, number, number][] = [
  ["Condomínio Araras", 8, -16.665, -49.262], ["Clínica Boa Vista", 6, -16.672, -49.255], ["Escola Cedro", 12, -16.659, -49.271], ["Hotel Dourado", 30, -16.684, -49.258],
  ["Mercado Esteio", 5, -16.701, -49.269], ["Farmácia Fonte", 3, -16.708, -49.262], ["Academia Girassol", 6, -16.714, -49.275], ["Banco Horizonte", 4, -16.699, -49.281],
  ["Laboratório Ipê", 7, -16.690, -49.232], ["Oficina Jatobá", 2, -16.682, -49.226], ["Livraria Lavanda", 3, -16.695, -49.241], ["Restaurante Mangueira", 4, -16.678, -49.238],
  ["Escritório Nogueira", 5, -16.688, -49.301], ["Padaria Oliveira", 3, -16.695, -49.311], ["Igreja Palmeiras", 6, -16.679, -49.309],
];
/** As 10 limpezas de um dia, por equipe: [equipe, hora, minutos, duração] */
const DIA: [number, number, number, number][] = [
  [0, 8, 0, 90], [0, 10, 0, 90], [0, 14, 0, 120], [1, 8, 0, 90], [1, 10, 30, 90], [1, 14, 0, 90],
  [2, 8, 0, 120], [2, 14, 0, 120], [3, 8, 0, 90], [3, 13, 30, 120],
];

const [Y, M, D] = (process.env.SEMANA_DIA ?? "2027-01-04").split("-").map(Number);
const quando = (dias: number, h: number, min = 0) => new Date(Date.UTC(Y, M - 1, D + dias, h + 3, min));
const dia = (dias = 0) => new Date(Date.UTC(Y, M - 1, D + dias));
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

async function main() {
  exigirBancoLocal(); exigirBancoDeTeste(process.env.DATABASE_URL);
  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!gestora?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const empresaId = gestora.empresaId;

  /* ── o que é deste roteiro, de uma volta anterior ── */
  const meus = { id: { startsWith: "sem-" } };
  await prisma.ordemServico.deleteMany({ where: { empresaId, clienteId: { startsWith: "sem-" } } });
  await prisma.contrato.deleteMany({ where: meus });
  await prisma.equipamento.deleteMany({ where: meus });
  await prisma.unidade.deleteMany({ where: { clienteId: { startsWith: "sem-" } } });
  await prisma.cliente.deleteMany({ where: meus });
  await prisma.tecnico.updateMany({ where: meus, data: { veiculoId: null } });
  await prisma.veiculo.deleteMany({ where: meus });
  await prisma.equipe.deleteMany({ where: meus });
  await prisma.usuario.deleteMany({ where: { email: { startsWith: "semana." } } });
  await prisma.tecnico.deleteMany({ where: meus });

  /* ── a demonstração sai do caminho ── */
  await prisma.$executeRaw`update atividades_os set status = 'CONCLUIDA', data_agendada = data_agendada - interval '400 days', prazo = null, concluida_em = coalesce(concluida_em, criado_em) - interval '400 days' where empresa_id = ${empresaId} and data_agendada > now() - interval '300 days'`;
  await prisma.ordemServico.updateMany({ where: { empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, data: { status: "CONCLUIDA", previsaoConclusao: null, prazoExecucao: null } });
  await prisma.tecnico.updateMany({ where: { empresaId }, data: { ativo: false } });
  await prisma.equipe.updateMany({ where: { empresaId }, data: { status: "INATIVA" } });
  await prisma.contrato.updateMany({ where: { empresaId }, data: { status: "ENCERRADO" } });

  const tipos = new Map((await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } })).map((t) => [t.nome, t.id]));
  const perfil = await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo: "TECNICO", padraoSistema: true }, select: { id: true } })
    ?? await prisma.perfilAcesso.create({ data: { empresaId, nome: "Técnico", tipo: "TECNICO", permissoes: PRESETS.TECNICO as unknown as Prisma.InputJsonValue }, select: { id: true } });
  const split = await prisma.tipoEquipamentoCustom.findFirstOrThrow({ where: { empresaId, chaveEnum: "AR_CONDICIONADO_SPLIT" }, select: { id: true } });
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  /* ── equipes, pessoas e veículos ── */
  const equipes: { id: string; pessoas: string[]; veiculoId: string }[] = [];
  for (const [i, e] of EQUIPES.entries()) {
    const pessoas: string[] = [];
    for (const [j, nome] of e.membros.entries()) {
      const id = `sem-t${i}${j}`; pessoas.push(id);
      await prisma.tecnico.create({
        data: { id, empresaId, nome, email: EMAIL(nome), cpf: cpfFicticio(`97${i}5${j}21${i}8`), telefone: `(62) 90000-97${i}${j}`, tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", dataAdmissao: quando(-300, 8),
          jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG", "TER", "QUA", "QUI", "SEX"], competencias: { connect: [...tipos.values()].map((x) => ({ id: x })) } },
      });
      await prisma.usuario.create({ data: { empresaId, nome, email: EMAIL(nome), senha, role: "TECNICO", perfilAcessoId: perfil.id } });
    }
    const equipe = await prisma.equipe.create({ data: { id: `sem-e${i}`, empresaId, nome: e.nome, cor: e.cor, liderId: pessoas[0], membros: { connect: pessoas.map((id) => ({ id })) } } });
    const veiculo = await prisma.veiculo.create({ data: { id: `sem-v${i}`, empresaId, placa: `SEM${i}A00`, modelo: `Furgão ${e.nome.slice(7)}`, marca: "Fiat", tipo: "CARRO", ano: "2024", equipeId: equipe.id, responsavelId: pessoas[0], quilometragemAtual: 10_000 } });
    await prisma.tecnico.updateMany({ where: { id: { in: pessoas } }, data: { veiculoId: veiculo.id } });
    equipes.push({ id: equipe.id, pessoas, veiculoId: veiculo.id });
  }

  /* ── 15 clientes com contrato, local e equipamentos ── */
  for (const [i, [nome, qtd, latitude, longitude]] of CLIENTES.entries()) {
    const id = `sem-c${i}`; const lugar = { cidade: "Goiânia", estado: "GO", bairro: "Setor Teste" };
    await prisma.cliente.create({ data: { id, empresaId, nome, nomeFantasia: nome, cpfCnpj: `00.001.${String(200 + i)}/0001-${String(i).padStart(2, "0")}`, segmento: "COMERCIO", email: i === 5 ? null : `c${i}@semana.exemplo`, telefone: `(62) 90000-98${String(i).padStart(2, "0")}`, contato: `Contato ${nome}`, endereco: "Rua da Semana", numero: String(i + 1), ...lugar, origem: "INDICACAO" } });
    await prisma.unidade.create({ data: { id: `sem-u${i}`, empresaId, clienteId: id, nome: "Principal", principal: true, logradouro: "Rua da Semana", numero: String(i + 1), ...lugar, latitude, longitude } });
    await prisma.equipamento.createMany({ data: Array.from({ length: qtd }, (_, k) => ({ id: `sem-q${i}-${k}`, empresaId, unidadeId: `sem-u${i}`, tipo: "AR_CONDICIONADO_SPLIT" as const, tipoEquipamentoId: split.id, nome: `Split Sala ${String(k + 1).padStart(2, "0")}`, marca: "Elgin", modelo: "M-12K", capacidade: "12.000 BTU/h", localizacao: `Sala ${String(k + 1).padStart(2, "0")}` })) });
    await prisma.contrato.create({ data: { id: `sem-ct${i}`, empresaId, clienteId: id, numero: `CT-${200 + i}`, tipo: "MANUTENCAO_COMPLETA", status: "ATIVO", periodicidade: "MENSAL", valorMensal: dec(300 + qtd * 40), valorTotal: dec((300 + qtd * 40) * 12), dataInicio: dia(-120), dataFim: dia(245), diaVencimento: 10, diaFaturamento: 1, qtdVisitas: 1, periodoVisitas: "MES", unidades: { create: [{ unidadeId: `sem-u${i}` }] }, descricaoServicos: "Limpeza e manutenção preventiva." } });
  }

  /* ── as OS ── */
  let n = 7000;
  const abre = async (o: { cliente: number; titulo: string; tipo: string; status: StatusOS; visitas: { equipe: number | null; em: Date | null; min: number; status: StatusAtividade; fim?: Date }[]; origem?: "PORTAL_CLIENTE"; prioridade?: "URGENTE"; criadoEm?: Date; prazo?: Date; plano?: boolean; contrato?: boolean }) => {
    const id = `sem-os${++n}`; const criadoEm = o.criadoEm ?? quando(-10, 9);
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${n}`, clienteId: `sem-c${o.cliente}`, unidadeId: `sem-u${o.cliente}`, contratoId: o.contrato === false ? null : `sem-ct${o.cliente}`, criadoPorId: gestora.id, responsavelId: gestora.id, tipoOsId: tipos.get(o.tipo)!, descricao: o.titulo, prioridade: o.prioridade ?? "NORMAL", status: o.status, origem: o.origem ?? "MANUAL", previsaoConclusao: o.prazo ?? null, prazoExecucao: o.prazo ?? null, criadoEm } });
    const plano = o.plano ? (await prisma.osPlanoVisitas.create({ data: { empresaId, ordemServicoId: id, porDia: 15, criadoPorId: gestora.id } })).id : null;
    const eqs = Array.from({ length: CLIENTES[o.cliente][1] }, (_, k) => `sem-q${o.cliente}-${k}`);
    for (const [k, v] of o.visitas.entries()) {
      const e = v.equipe === null ? null : equipes[v.equipe];
      const doDia = o.plano ? eqs.slice(k * 15, k * 15 + 15) : eqs;
      await prisma.atividadeOs.create({
        data: { id: `${id}-a${k + 1}`, empresaId, ordemServicoId: id, planoVisitasId: plano, tipoOsId: tipos.get(o.tipo)!, tecnicoId: e?.pessoas[0] ?? null, equipeId: e?.id ?? null, veiculoId: e?.veiculoId ?? null, titulo: o.visitas.length > 1 ? `${o.titulo} (dia ${k + 1} de ${o.visitas.length})` : o.titulo, status: v.status, dataAgendada: v.em, duracaoMin: v.min, criadoEm,
          iniciadaEm: v.status === "EM_ANDAMENTO" || v.status === "CONCLUIDA" ? v.em : null, concluidaEm: v.status === "CONCLUIDA" ? v.fim ?? new Date(v.em!.getTime() + v.min * 60_000) : null,
          tecnicosEquipe: { create: e ? [{ tecnicoId: e.pessoas[1] }] : [] }, equipamentos: { create: doDia.map((equipamentoId) => ({ equipamentoId })) } },
      });
    }
    return id;
  };

  // Segunda (0) a sexta (4) e a segunda-feira seguinte (7). Terça é "hoje", às 9h30: a primeira de cada equipe já começou ou acabou
  for (const d of [0, 1, 2, 3, 4, 7]) for (const [k, [equipe, h, min, dur]] of DIA.entries()) {
    // Na quarta e na quinta, a Equipe Oeste está na preventiva de dois dias: as limpezas dela ficam com as outras
    const quem = (d === 2 || d === 3) && equipe === 3 ? (k === 8 ? 2 : 0) : equipe; const hora = (d === 2 || d === 3) && equipe === 3 ? (k === 8 ? 10 : 16) : h;
    const em = quando(d, hora, hora === h ? min : k === 8 ? 30 : 15);
    // Ontem à tarde choveu: três visitas não saíram
    const choveu = d === 0 && [2, 5, 9].includes(k);
    const status: StatusAtividade = d === 0 && !choveu ? "CONCLUIDA" : d === 1 && h === 8 ? (equipe === 0 ? "CONCLUIDA" : equipe === 3 ? "AGENDADA" : "EM_ANDAMENTO") : "AGENDADA";
    await abre({ cliente: (d * 10 + k * 4) % 15, titulo: "Limpeza de filtros e serpentinas", tipo: "Higienização", status, visitas: [{ equipe: quem, em, min: dur, status, fim: d === 1 ? quando(1, 9, 20) : undefined }], prazo: dia(d + 3) });
  }
  await abre({ cliente: 3, titulo: "Preventiva semestral", tipo: "Manutenção preventiva", status: "AGENDADA", plano: true, prazo: dia(6), visitas: [{ equipe: 3, em: quando(2, 8), min: 480, status: "AGENDADA" }, { equipe: 3, em: quando(3, 8), min: 480, status: "AGENDADA" }] });
  await abre({ cliente: 8, titulo: "Sala de coleta sem refrigeração", tipo: "Manutenção corretiva", status: "AGUARDANDO_ATENDIMENTO", origem: "PORTAL_CLIENTE", prioridade: "URGENTE", criadoEm: quando(1, 9, 5), visitas: [], contrato: false });
  await abre({ cliente: 13, titulo: "Vazamento de água na copa", tipo: "Manutenção corretiva", status: "ABERTA", criadoEm: quando(0, 16), visitas: [{ equipe: null, em: null, min: 60, status: "AGENDADA" }], contrato: false });
  console.log(`Robô (a semana): ${EQUIPES.length} equipes, ${CLIENTES.length} contratos e ${n - 7000} OS, de OS-7001 a OS-${n}.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
