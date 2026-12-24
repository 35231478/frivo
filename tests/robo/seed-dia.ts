/**
 * ROBÔ — UM DIA INTEIRO DA EQUIPE (docs/app-tecnico/um-dia-inteiro.md): 5 equipes, 9 técnicos e 30 OS, das 7h às 18h.
 *
 * Roda depois do seed da demonstração e do seed-tecnico, no mesmo banco local de QA, na empresa Polar:
 *  - equipes: Ana e Bruno, Caio e Diego, Elisa e Fábio, Gustavo e Helena, e o Ivo sozinho; um veículo por equipe, com
 *    material carregado; comissão de executor de R$ 15 por equipamento, dividida igual;
 *  - 9 clientes fictícios: a escola (45 equipamentos), a clínica (20), a faculdade (20) e 6 pequenos (3 cada);
 *  - 29 OS agendadas para hoje (a 30ª é a emergência, que o escritório abre no meio do dia): preventiva com 1, 20 e 45
 *    equipamentos, corretiva, instalação e vistoria, cada uma com o serviço e o preço (a cobrança do fim do dia).
 *
 * Tudo fictício, com a senha de demonstração. Pode rodar de novo: apaga o que ele mesmo criou e cria tudo com a data de
 * hoje (ROBO_DIA=AAAA-MM-DD usa outra). Recusa banco que não seja local. Imprime o mapa do dia em JSON (ROBO_SAIDA).
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-dia.ts
 */
import { writeFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PRESETS } from "@/lib/permissoes";
import { maiorUsado } from "@/lib/numeracao-server";
import { registrarCarregado } from "@/lib/estoque/veiculo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA, SENHA_DEMO, cpfFicticio } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const PREFIXO = "Robô Dia";
const PESSOAS = ["Ana", "Bruno", "Caio", "Diego", "Elisa", "Fábio", "Gustavo", "Helena", "Ivo"] as const;
type Pessoa = (typeof PESSOAS)[number];
export const emailDoDia = (p: string) => `dia.${p.normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase()}.robo@polarclima.exemplo`;
const EQUIPES: Pessoa[][] = [["Ana", "Bruno"], ["Caio", "Diego"], ["Elisa", "Fábio"], ["Gustavo", "Helena"], ["Ivo"]];

const [Y, M, D] = (process.env.ROBO_DIA ?? new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)).split("-").map(Number);
const quando = (h: number, min = 0, dias = 0) => new Date(Date.UTC(Y, M - 1, D + dias, h + 3, min));
const dia = (dias = 0) => new Date(Date.UTC(Y, M - 1, D + dias));
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

const CLIENTES = [
  { chave: "escola", nome: "Escola Horizonte", equipamentos: 45, segmento: "EDUCACAO" },
  { chave: "clinica", nome: "Clínica Vida", equipamentos: 20, segmento: "SAUDE" },
  { chave: "faculdade", nome: "Faculdade Central", equipamentos: 20, segmento: "EDUCACAO" },
  { chave: "padaria", nome: "Padaria Trigo", equipamentos: 3, segmento: "COMERCIO" },
  { chave: "farmacia", nome: "Farmácia Bem", equipamentos: 3, segmento: "COMERCIO" },
  { chave: "escritorio", nome: "Escritório Norte", equipamentos: 3, segmento: "CORPORATIVO" },
  { chave: "academia", nome: "Academia Força", equipamentos: 3, segmento: "COMERCIO" },
  { chave: "hotel", nome: "Hotel Lago", equipamentos: 3, segmento: "COMERCIO" },
  { chave: "loja", nome: "Loja Modelo", equipamentos: 3, segmento: "COMERCIO" },
] as const;
type Cliente = (typeof CLIENTES)[number]["chave"];
type Tipo = "Manutenção preventiva" | "Manutenção corretiva" | "Instalação" | "Vistoria";
const PRECO: Record<Tipo, number> = { "Manutenção preventiva": 180, "Manutenção corretiva": 320, "Instalação": 850, Vistoria: 150 };

/** [nº, hora, tipo, cliente, equipamentos (1 = o de número `eq`), responsável, ajudante, material previsto] */
const OS: { n: number; h: number; m?: number; tipo: Tipo; cliente: Cliente; qtd: number; eq?: number; quem: Pessoa; com?: Pessoa; peca?: number; titulo: string }[] = [
  { n: 1, h: 7, m: 30, tipo: "Manutenção preventiva", cliente: "escola", qtd: 45, quem: "Ana", com: "Bruno", titulo: "Preventiva trimestral" },
  { n: 2, h: 14, tipo: "Manutenção corretiva", cliente: "padaria", qtd: 1, eq: 1, quem: "Ana", titulo: "Equipamento não gela" },
  { n: 3, h: 14, tipo: "Vistoria", cliente: "loja", qtd: 1, eq: 1, quem: "Bruno", titulo: "Vistoria do sistema" },
  { n: 4, h: 15, m: 30, tipo: "Manutenção preventiva", cliente: "farmacia", qtd: 1, eq: 1, quem: "Ana", titulo: "Preventiva mensal" },
  { n: 5, h: 16, tipo: "Manutenção preventiva", cliente: "academia", qtd: 1, eq: 1, quem: "Bruno", titulo: "Preventiva mensal" },
  { n: 6, h: 17, tipo: "Manutenção corretiva", cliente: "hotel", qtd: 1, eq: 1, quem: "Ana", titulo: "Sem refrigeração na recepção" },
  { n: 7, h: 8, tipo: "Manutenção preventiva", cliente: "clinica", qtd: 20, quem: "Caio", com: "Diego", titulo: "Preventiva mensal" },
  { n: 8, h: 11, m: 30, tipo: "Manutenção corretiva", cliente: "farmacia", qtd: 1, eq: 2, quem: "Caio", titulo: "Vazamento de água" },
  { n: 9, h: 13, tipo: "Instalação", cliente: "padaria", qtd: 1, eq: 2, quem: "Diego", peca: 1, titulo: "Instalação de split" },
  { n: 10, h: 14, tipo: "Manutenção preventiva", cliente: "escritorio", qtd: 1, eq: 1, quem: "Caio", titulo: "Preventiva mensal" },
  { n: 11, h: 15, tipo: "Vistoria", cliente: "hotel", qtd: 1, eq: 2, quem: "Diego", titulo: "Vistoria do sistema" },
  { n: 12, h: 16, tipo: "Manutenção preventiva", cliente: "loja", qtd: 1, eq: 2, quem: "Caio", titulo: "Preventiva mensal" },
  { n: 13, h: 8, tipo: "Manutenção preventiva", cliente: "faculdade", qtd: 20, quem: "Elisa", com: "Fábio", titulo: "Preventiva mensal" },
  { n: 14, h: 11, tipo: "Manutenção corretiva", cliente: "academia", qtd: 1, eq: 2, quem: "Fábio", titulo: "Ruído na condensadora" },
  { n: 15, h: 13, tipo: "Instalação", cliente: "escritorio", qtd: 1, eq: 2, quem: "Elisa", peca: 1, titulo: "Instalação de split" },
  { n: 16, h: 14, m: 30, tipo: "Manutenção preventiva", cliente: "padaria", qtd: 1, eq: 3, quem: "Fábio", titulo: "Preventiva mensal" },
  { n: 17, h: 15, m: 30, tipo: "Manutenção corretiva", cliente: "loja", qtd: 1, eq: 3, quem: "Elisa", titulo: "Equipamento não liga" },
  { n: 18, h: 16, m: 30, tipo: "Manutenção preventiva", cliente: "hotel", qtd: 1, eq: 3, quem: "Fábio", titulo: "Preventiva mensal" },
  { n: 19, h: 8, tipo: "Manutenção corretiva", cliente: "escritorio", qtd: 1, eq: 3, quem: "Gustavo", titulo: "Equipamento não gela" },
  { n: 20, h: 9, tipo: "Instalação", cliente: "academia", qtd: 1, eq: 3, quem: "Helena", peca: 1, titulo: "Instalação de split" },
  { n: 21, h: 10, m: 30, tipo: "Manutenção preventiva", cliente: "farmacia", qtd: 1, eq: 3, quem: "Gustavo", titulo: "Preventiva mensal" },
  { n: 22, h: 13, tipo: "Vistoria", cliente: "padaria", qtd: 1, eq: 1, quem: "Helena", titulo: "Vistoria do sistema" },
  { n: 23, h: 14, tipo: "Manutenção corretiva", cliente: "hotel", qtd: 1, eq: 1, quem: "Gustavo", titulo: "Controle não responde" },
  { n: 24, h: 16, tipo: "Instalação", cliente: "loja", qtd: 1, eq: 1, quem: "Helena", titulo: "Instalação de split" },
  { n: 25, h: 8, tipo: "Manutenção preventiva", cliente: "hotel", qtd: 1, eq: 2, quem: "Ivo", titulo: "Preventiva mensal" },
  { n: 26, h: 9, m: 30, tipo: "Manutenção corretiva", cliente: "loja", qtd: 1, eq: 2, quem: "Ivo", titulo: "Vazamento de água" },
  // a 27 é a emergência das 11h: aberta pelo escritório, no meio do dia
  { n: 28, h: 13, m: 30, tipo: "Manutenção preventiva", cliente: "academia", qtd: 1, eq: 1, quem: "Ivo", titulo: "Preventiva mensal" },
  { n: 29, h: 15, tipo: "Vistoria", cliente: "farmacia", qtd: 1, eq: 1, quem: "Ivo", titulo: "Vistoria do sistema" },
  { n: 30, h: 16, m: 30, tipo: "Instalação", cliente: "escritorio", qtd: 1, eq: 1, quem: "Ivo", peca: 1, titulo: "Instalação de split" },
];

async function apagar(empresaId: string) {
  const emails = PESSOAS.map(emailDoDia);
  const clientes = (await prisma.cliente.findMany({ where: { empresaId, nome: { startsWith: `${PREFIXO} ` } }, select: { id: true } })).map((c) => c.id);
  const us = (await prisma.usuario.findMany({ where: { empresaId, email: { in: emails } }, select: { id: true } })).map((u) => u.id);
  const ts = (await prisma.tecnico.findMany({ where: { empresaId, email: { in: emails } }, select: { id: true } })).map((t) => t.id);
  const os = (await prisma.ordemServico.findMany({ where: { empresaId, clienteId: { in: clientes } }, select: { id: true } })).map((o) => o.id);
  await prisma.contaReceber.deleteMany({ where: { empresaId, clienteId: { in: clientes } } });
  await prisma.comissao.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: os } }, { tecnicoId: { in: ts } }] } });
  await prisma.comissaoRegra.deleteMany({ where: { empresaId, usuarioId: { in: us } } });
  await prisma.medicao.deleteMany({ where: { empresaId, clienteId: { in: clientes } } });
  await prisma.despesaCampo.deleteMany({ where: { empresaId, tecnicoId: { in: ts } } });
  await prisma.osComentario.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: os } }, { usuarioId: { in: us } }, { paraUsuarioId: { in: us } }] } });
  await prisma.estoqueTransferencia.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: os } }, { criadoPorId: { in: us } }] } });
  await prisma.ordemServico.deleteMany({ where: { id: { in: os } } });
  await prisma.checklistDiario.deleteMany({ where: { empresaId, tecnicoId: { in: ts } } });
  await prisma.qrcode.deleteMany({ where: { empresaId, equipamento: { unidade: { clienteId: { in: clientes } } } } });
  await prisma.equipamento.deleteMany({ where: { empresaId, unidade: { clienteId: { in: clientes } } } });
  await prisma.unidade.deleteMany({ where: { empresaId, clienteId: { in: clientes } } });
  // A obra do servicos.ts é do cliente do robô
  await prisma.projeto.deleteMany({ where: { empresaId, clienteId: { in: clientes } } });
  await prisma.cliente.deleteMany({ where: { id: { in: clientes } } });
  await prisma.tecnico.updateMany({ where: { id: { in: ts } }, data: { veiculoId: null } });
  await prisma.veiculo.updateMany({ where: { empresaId, placa: { startsWith: "RBD" } }, data: { responsavelId: null, equipeId: null } });
  await prisma.veiculo.deleteMany({ where: { empresaId, placa: { startsWith: "RBD" } } });
  await prisma.equipe.deleteMany({ where: { empresaId, nome: { startsWith: `${PREFIXO} ` } } });
  await prisma.usuario.deleteMany({ where: { id: { in: us } } });
  await prisma.tecnico.deleteMany({ where: { id: { in: ts } } });
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!gestora?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const empresaId = gestora.empresaId;
  await apagar(empresaId);
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  // Material obrigatório antes de concluir (regra do Edione), menos na vistoria, que não usa
  await prisma.tipoOs.updateMany({ where: { empresaId, nome: { in: ["Manutenção preventiva", "Manutenção corretiva", "Instalação"] } }, data: { materiaisAoConcluir: "OBRIGATORIO" } });
  const tipos = new Map((await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } })).map((t) => [t.nome, t.id]));
  const perfil = await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo: "TECNICO", padraoSistema: true }, select: { id: true } })
    ?? await prisma.perfilAcesso.create({ data: { empresaId, nome: "Técnico", tipo: "TECNICO", permissoes: PRESETS.TECNICO as unknown as Prisma.InputJsonValue }, select: { id: true } });
  const cargo = (await prisma.cargo.findFirst({ where: { empresaId }, select: { id: true } }))?.id ?? null;
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const produtos = await prisma.produto.findMany({ where: { empresaId, ativo: true, controlaEstoque: true }, orderBy: { codigo: "asc" }, take: 4, select: { id: true, nome: true } });

  /* ── pessoas, equipes, veículos ── */
  const pessoas = new Map<Pessoa, { tecnicoId: string; usuarioId: string; equipeId?: string; veiculoId?: string }>();
  for (const [i, p] of PESSOAS.entries()) {
    const nome = `${p} ${PREFIXO}`;
    const t = await prisma.tecnico.create({
      data: {
        empresaId, nome, email: emailDoDia(p), cpf: cpfFicticio(`96${i}4321${i}8`), telefone: `(62) 90000-96${String(i).padStart(2, "0")}`, tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO",
        cargoId: cargo, dataAdmissao: quando(8, 0, -200), jornadaEntrada: "07:00", jornadaSaida: "18:00", jornadaDias: ["SEG", "TER", "QUA", "QUI", "SEX"],
        competencias: { connect: [...tipos.values()].map((id) => ({ id })) },
      },
    });
    const u = await prisma.usuario.create({ data: { empresaId, nome, email: emailDoDia(p), senha, role: "TECNICO", perfilAcessoId: perfil.id } });
    await prisma.comissaoRegra.create({
      data: { empresaId, quemTipo: "PESSOA", usuarioId: u.id, papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "FIXO_ITEM", valor: dec(15), divisao: "IGUAL", criadoPorId: gestora.id, criadoEm: dia(-1) },
    });
    pessoas.set(p, { tecnicoId: t.id, usuarioId: u.id });
  }
  for (const [i, membros] of EQUIPES.entries()) {
    const ids = membros.map((p) => pessoas.get(p)!);
    const equipe = await prisma.equipe.create({ data: { empresaId, nome: `${PREFIXO} ${i + 1}`, cor: "#0E7490", liderId: ids[0].tecnicoId, membros: { connect: ids.map((x) => ({ id: x.tecnicoId })) } } });
    const veiculo = await prisma.veiculo.create({ data: { empresaId, placa: `RBD${i + 1}A00`, modelo: `Furgão ${i + 1}`, marca: "Fiat", tipo: "CARRO", ano: "2024", equipeId: equipe.id, responsavelId: ids[0].tecnicoId, quilometragemAtual: 10_000 } });
    for (const x of ids) { x.equipeId = equipe.id; x.veiculoId = veiculo.id; }
    await prisma.tecnico.updateMany({ where: { id: { in: ids.map((x) => x.tecnicoId) } }, data: { veiculoId: veiculo.id } });
    for (const p of produtos) await registrarCarregado(empresaId, ids[0].usuarioId, { veiculoId: veiculo.id, produtoId: p.id, quantidade: 20 });
  }

  /* ── clientes e equipamentos ── */
  const split = await prisma.tipoEquipamentoCustom.findFirstOrThrow({ where: { empresaId, chaveEnum: "AR_CONDICIONADO_SPLIT" }, select: { id: true } });
  let qr = Math.max(1500, ...(await prisma.qrcode.findMany({ where: { empresaId }, select: { codigo: true } })).map((q) => Number(q.codigo.replace(/\D/g, "")) || 0)) + 1;
  const locais = new Map<Cliente, { lat: number; lon: number; clienteId: string; unidadeId: string; equipamentos: string[] }>();
  for (const [i, c] of CLIENTES.entries()) {
    const endereco = { cidade: "Goiânia", estado: "GO", bairro: "Setor Teste" };
    const cliente = await prisma.cliente.create({
      data: { empresaId, nome: `${PREFIXO} ${c.nome}`, nomeFantasia: `${PREFIXO} ${c.nome}`, cpfCnpj: `00.000.${String(100 + i)}/0001-0${i}`, segmento: c.segmento, email: `${c.chave}@robo-dia.exemplo`, telefone: `(62) 90000-95${String(i).padStart(2, "0")}`, contato: `Contato ${c.nome}`, endereco: "Rua do Dia", numero: String(i + 1), ...endereco, origem: "INDICACAO" },
    });
    const unidade = await prisma.unidade.create({ data: { empresaId, clienteId: cliente.id, nome: "Principal", principal: true, logradouro: "Rua do Dia", numero: String(i + 1), ...endereco, latitude: -16.6869 + i * 0.01, longitude: -49.2648 } });
    const equipamentos: string[] = [];
    for (let k = 1; k <= c.equipamentos; k++) {
      const bloco = c.equipamentos > 20 ? `Bloco ${"ABC"[Math.floor((k - 1) / 15)]}` : null;
      const e = await prisma.equipamento.create({
        data: { empresaId, unidadeId: unidade.id, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: split.id, nome: `Split Sala ${String(k).padStart(2, "0")}`, marca: ["Elgin", "Gree", "Midea"][k % 3], modelo: `M-${9 + (k % 3) * 3}K`, capacidade: `${9 + (k % 3) * 3}.000 BTU/h`, setor: bloco, localizacao: `Sala ${String(k).padStart(2, "0")}`, numeroSerie: `RD${i}${1000 + k}`, fluido: "R-410A", tensao: "220 V" },
      });
      await prisma.qrcode.create({ data: { empresaId, codigo: `QR-${qr++}`, equipamentoId: e.id } });
      equipamentos.push(e.id);
    }
    locais.set(c.chave, { lat: -16.6869 + i * 0.01, lon: -49.2648, clienteId: cliente.id, unidadeId: unidade.id, equipamentos });
  }

  /* ── as OS do dia ── */
  let seq = (await maiorUsado(prisma, empresaId, "os")) + 1;
  const mapa: Record<string, unknown>[] = [];
  for (const o of OS) {
    const local = locais.get(o.cliente)!;
    const eqs = o.qtd === 1 ? [local.equipamentos[o.eq! - 1]] : local.equipamentos;
    const quem = pessoas.get(o.quem)!;
    const com = o.com ? pessoas.get(o.com)! : null;
    const os = await prisma.ordemServico.create({
      data: { empresaId, numero: `OS-${seq++}`, clienteId: local.clienteId, unidadeId: local.unidadeId, criadoPorId: gestora.id, responsavelId: gestora.id, descricao: o.titulo, prioridade: "NORMAL", status: "AGENDADA", equipamentoId: eqs.length === 1 ? eqs[0] : null, quantidadePrevista: o.tipo === "Manutenção preventiva" && ![4, 5].includes(o.n) ? eqs.length : null, previsaoConclusao: dia(1), prazoExecucao: dia(1), criadoEm: quando(9, 0, -3), origem: "MANUAL" },
    });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: o.tipo, quantidade: dec(eqs.length), valorUnitario: dec(PRECO[o.tipo]), valorTotal: dec(PRECO[o.tipo] * eqs.length), tipo: "SERVICO", servicoId: servico.id, ordem: 0 } });
    if (o.peca && produtos[0]) await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: produtos[0].nome, quantidade: dec(o.peca), valorUnitario: dec(50), valorTotal: dec(50 * o.peca), tipo: "PRODUTO", produtoId: produtos[0].id, ordem: 1 } });
    const a = await prisma.atividadeOs.create({
      data: {
        empresaId, ordemServicoId: os.id, tipoOsId: tipos.get(o.tipo)!, tecnicoId: quem.tecnicoId, equipeId: com ? quem.equipeId : null, veiculoId: quem.veiculoId, titulo: o.titulo, status: "AGENDADA",
        dataAgendada: quando(o.h, o.m ?? 0), prazo: dia(1), duracaoMin: Math.max(60, eqs.length * 15), criadoEm: os.criadoEm,
        tecnicosEquipe: { create: com ? [{ tecnicoId: com.tecnicoId }] : [] }, equipamentos: { create: eqs.map((equipamentoId) => ({ equipamentoId })) },
      },
    });
    mapa.push({ n: o.n, os: os.id, numero: os.numero, a: a.id, tipo: o.tipo, cliente: o.cliente, qtd: eqs.length, quem: o.quem, com: o.com ?? null, eqs, valor: PRECO[o.tipo] * eqs.length + (o.peca ? 50 * o.peca : 0) });
  }
  const saida = { dia: `${Y}-${String(M).padStart(2, "0")}-${String(D).padStart(2, "0")}`, empresaId, os: mapa, pessoas: Object.fromEntries([...pessoas].map(([p, v]) => [p, { ...v, email: emailDoDia(p) }])), locais: Object.fromEntries(locais), tipos: Object.fromEntries(tipos), produtos };
  if (process.env.ROBO_SAIDA) writeFileSync(process.env.ROBO_SAIDA, JSON.stringify(saida, null, 1));
  console.log(`Robô (um dia inteiro): ${PESSOAS.length} técnicos, ${EQUIPES.length} equipes, ${mapa.length} OS (${mapa[0].numero} a ${mapa[mapa.length - 1].numero}) e a emergência a abrir.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
