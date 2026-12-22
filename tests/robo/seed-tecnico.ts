/**
 * ROBÔ — os técnicos de teste do app (/tecnico) e as OS deles (docs/varredura/app-tecnico-mapa.md).
 *
 * Roda DEPOIS do seed da demonstração e do seed do robô, no mesmo banco local de QA, e acrescenta à empresa Polar:
 *  - Carla Completa: perfil com TODAS as permissões (menos a restritiva "Ver só os próprios"), na equipe "Equipe Robô"
 *    com o Paulo Parceiro, veículo padrão com estoque carregado, checklist diário do veículo (só ela é obrigada),
 *    regra de comissão de executor (R$ 15 por equipamento), documentos, despesas (pendente, aprovada, recusada) e
 *    conversas (com OS e sem OS);
 *  - Paulo Parceiro: o segundo da equipe (perfil Técnico), para "dois técnicos na mesma OS";
 *  - Marcos Mínimo: só "OS › Visualizar" (o mínimo que abre o app), para comparar;
 *  - o cliente fictício "Robô Colégio Teste" com 45 equipamentos em 3 blocos e os tipos de OS PMOC, Higienização,
 *    Vistoria e Cadastro de equipamentos (preventiva, corretiva e instalação já vêm da demonstração);
 *  - OS de todos os tipos, sem equipamento, com 1, com 20 e com 45; agendada, atrasada, em andamento, pausada e
 *    concluída.
 *
 * ROBO_CENARIO=dia (segunda rodada da varredura): no lugar das OS de hoje da Carla, o DIA INTEIRO de trabalho — 6 OS
 * ainda por começar, das 7h às 17h (higienização de 45 com o Paulo, corretiva urgente, preventiva de 20 com material
 * previsto, PMOC de 20, instalação com material previsto e o cadastro do bloco novo), para o "dia simulado" do robô.
 *
 * Tudo fictício (nomes "(robô)", telefones 90000, e-mails .exemplo) e a senha de demonstração (SENHA_DEMO). Pode rodar
 * de novo: apaga o que ele mesmo criou antes e cria tudo com as datas de hoje. Recusa qualquer banco que não seja local.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-tecnico.ts
 */
import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CORES_PERFIL, PRESETS, SECOES, ehRestritiva, montarPermissoes, type Acao } from "@/lib/permissoes";
import { sugestaoPorNome } from "@/lib/os/perfil-tipo-os";
import { maiorUsado } from "@/lib/numeracao-server";
import { registrarCarregado } from "@/lib/estoque/veiculo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA, SENHA_DEMO, cpfFicticio } from "@/scripts/vendas/demo-dados";
import { fotoEquipamento } from "@/scripts/vendas/demo-imagens";
import { ROBO_TECNICO_COMPLETO, ROBO_TECNICO_MINIMO, ROBO_TECNICO_PARCEIRO, exigirBancoDeTeste } from "./seguranca.mjs";

export const ROBO_CLIENTE_APP = "Robô Colégio Teste";
export const ROBO_EQUIPE_APP = "Equipe Robô";
export const ROBO_PLACA_APP = "RBO1A23";
export const ROBO_PERFIL_COMPLETO = "Técnico completo (robô)";
export const ROBO_PERFIL_MINIMO = "Técnico mínimo (robô)";
export const ROBO_CHECKLIST_VEICULO = "Checklist do veículo (robô)";

const BR = -3;
const agora = new Date();
const hojeBR = new Date(agora.getTime() + BR * 3600_000);
const [Y, M, D] = [hojeBR.getUTCFullYear(), hojeBR.getUTCMonth(), hojeBR.getUTCDate()];
/** Instante em Brasília: hoje + dias, na hora e minuto dados */
const quando = (dias: number, hora = 8, min = 0) => new Date(Date.UTC(Y, M, D + dias, hora - BR, min));
/** Dia civil (campo @db.Date) */
const dia = (dias: number) => new Date(Date.UTC(Y, M, D + dias));
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

/** Todas as permissões do catálogo, menos as que restringem (o "Selecionar tudo" do editor de perfil) */
function todasAsPermissoes() {
  const parcial: Record<string, Acao[]> = {};
  for (const s of SECOES) for (const m of s.modulos) parcial[m.id] = m.acoes.filter((a) => !ehRestritiva(a));
  return montarPermissoes(parcial);
}

async function apagarAnterior(empresaId: string) {
  const emails = [ROBO_TECNICO_COMPLETO.email, ROBO_TECNICO_PARCEIRO.email, ROBO_TECNICO_MINIMO.email];
  const cliente = await prisma.cliente.findFirst({ where: { empresaId, nome: ROBO_CLIENTE_APP }, select: { id: true } });
  const usuarios = await prisma.usuario.findMany({ where: { empresaId, email: { in: emails } }, select: { id: true } });
  const tecnicos = await prisma.tecnico.findMany({ where: { empresaId, email: { in: emails } }, select: { id: true } });
  const uIds = usuarios.map((u) => u.id);
  const tIds = tecnicos.map((t) => t.id);
  // As OS do robô: as do cliente dele e as dos técnicos dele em outros clientes
  const os = await prisma.ordemServico.findMany({
    where: { empresaId, OR: [...(cliente ? [{ clienteId: cliente.id }] : []), { atividades: { some: { tecnicoId: { in: tIds } } } }] },
    select: { id: true },
  });
  const osIds = os.map((o) => o.id);
  await prisma.comissao.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: osIds } }, { tecnicoId: { in: tIds } }] } });
  await prisma.comissaoRegra.deleteMany({ where: { empresaId, usuarioId: { in: uIds } } });
  await prisma.despesaCampo.deleteMany({ where: { empresaId, tecnicoId: { in: tIds } } });
  await prisma.osComentario.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: osIds } }, { usuarioId: { in: uIds } }, { paraUsuarioId: { in: uIds } }] } });
  await prisma.estoqueTransferencia.deleteMany({ where: { empresaId, OR: [{ ordemServicoId: { in: osIds } }, { criadoPorId: { in: uIds } }] } });
  await prisma.ordemServico.deleteMany({ where: { id: { in: osIds } } });
  await prisma.checklistDiario.deleteMany({ where: { empresaId, tecnicoId: { in: tIds } } });
  await prisma.colaboradorDocumento.deleteMany({ where: { colaboradorId: { in: tIds } } });
  await prisma.desempenhoParticipante.deleteMany({ where: { empresaId, tecnicoId: { in: tIds } } });
  if (cliente) {
    await prisma.qrcode.deleteMany({ where: { empresaId, equipamento: { unidade: { clienteId: cliente.id } } } });
    await prisma.equipamento.deleteMany({ where: { empresaId, unidade: { clienteId: cliente.id } } });
    await prisma.unidade.deleteMany({ where: { empresaId, clienteId: cliente.id } });
    await prisma.cliente.delete({ where: { id: cliente.id } });
  }
  await prisma.veiculo.updateMany({ where: { empresaId, placa: ROBO_PLACA_APP }, data: { responsavelId: null, equipeId: null } });
  await prisma.tecnico.updateMany({ where: { id: { in: tIds } }, data: { veiculoId: null } });
  await prisma.veiculo.deleteMany({ where: { empresaId, placa: ROBO_PLACA_APP } });
  await prisma.equipe.deleteMany({ where: { empresaId, nome: ROBO_EQUIPE_APP } });
  await prisma.usuario.deleteMany({ where: { id: { in: uIds } } });
  await prisma.tecnico.deleteMany({ where: { id: { in: tIds } } });
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);

  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, nome: true, empresaId: true } });
  if (!gestora?.empresaId) throw new Error(`A demonstração não está no banco (falta ${LOGIN_GESTORA.email}). Rode antes scripts/vendas/seed-demo.ts.`);
  const empresaId = gestora.empresaId;
  const gestoraId = gestora.id;
  const gestoraNome = gestora.nome;
  await apagarAnterior(empresaId);
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  /* ── perfis de acesso ── */
  const perfilPor = async (nome: string, permissoes: unknown) => {
    const existente = await prisma.perfilAcesso.findFirst({ where: { empresaId, nome }, select: { id: true } });
    const dados = { permissoes: permissoes as Prisma.InputJsonValue, cor: CORES_PERFIL.TECNICO };
    return existente
      ? prisma.perfilAcesso.update({ where: { id: existente.id }, data: dados, select: { id: true } })
      : prisma.perfilAcesso.create({ data: { empresaId, nome, tipo: "TECNICO", ...dados }, select: { id: true } });
  };
  const perfilCompleto = await perfilPor(ROBO_PERFIL_COMPLETO, todasAsPermissoes());
  const perfilMinimo = await perfilPor(ROBO_PERFIL_MINIMO, montarPermissoes({ ordens: ["visualizar"] }));
  const perfilTecnico = (await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo: "TECNICO", padraoSistema: true }, select: { id: true } }))
    ?? await perfilPor("Técnico", PRESETS.TECNICO);

  /* ── colaboradores e logins ── */
  const cargo = (await prisma.cargo.findFirst({ where: { empresaId }, select: { id: true } }))?.id ?? null;
  const tiposOsDemo = await prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } });
  async function pessoa(def: { nome: string; email: string }, n: number, perfilId: string) {
    const t = await prisma.tecnico.create({
      data: {
        empresaId, nome: def.nome, email: def.email, cpf: cpfFicticio(`97${n}1234${n}5`), telefone: `(62) 90000-97${String(n).padStart(2, "0")}`,
        tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", cargoId: cargo, dataAdmissao: quando(-200), jornadaEntrada: "08:00", jornadaSaida: "18:00",
        jornadaDias: ["SEG", "TER", "QUA", "QUI", "SEX"], especialidades: ["Split", "Higienização"],
        pixTipo: "EMAIL", pixChave: def.email, banco: "Banco Exemplo", agencia: "0001", conta: `9${n}000-1`,
      },
    });
    const u = await prisma.usuario.create({ data: { empresaId, nome: def.nome, email: def.email, senha, role: "TECNICO", perfilAcessoId: perfilId } });
    return { tecnicoId: t.id, usuarioId: u.id, nome: def.nome };
  }
  const carla = await pessoa(ROBO_TECNICO_COMPLETO, 1, perfilCompleto.id);
  const paulo = await pessoa(ROBO_TECNICO_PARCEIRO, 2, perfilTecnico.id);
  const marcos = await pessoa(ROBO_TECNICO_MINIMO, 3, perfilMinimo.id);
  // Competências: executam todos os tipos (sem isso a Nova OS do escritório recusa o técnico)
  const competencias = async (tecnicoId: string, ids: string[]) =>
    prisma.tecnico.update({ where: { id: tecnicoId }, data: { competencias: { connect: ids.map((id) => ({ id })) } } });

  /* ── equipe, veículo e estoque no veículo ── */
  const equipe = await prisma.equipe.create({
    data: { empresaId, nome: ROBO_EQUIPE_APP, cor: "#0E7490", liderId: carla.tecnicoId, membros: { connect: [{ id: carla.tecnicoId }, { id: paulo.tecnicoId }] } },
  });
  const veiculo = await prisma.veiculo.create({
    data: { empresaId, placa: ROBO_PLACA_APP, modelo: "Fiorino Robô", marca: "Fiat", tipo: "CARRO", ano: "2024", equipeId: equipe.id, responsavelId: carla.tecnicoId, quilometragemAtual: 12_500 },
  });
  await prisma.tecnico.updateMany({ where: { id: { in: [carla.tecnicoId, paulo.tecnicoId] } }, data: { veiculoId: veiculo.id } });

  // Estoque do veículo ligado e os produtos da demonstração carregados no veículo da equipe (razão com local = veículo)
  await prisma.configuracao.update({ where: { empresaId }, data: { controlarEstoqueVeiculo: true } });
  const produtos = await prisma.produto.findMany({ where: { empresaId, ativo: true, controlaEstoque: true }, orderBy: { codigo: "asc" }, take: 4, select: { id: true } });
  for (const [i, p] of produtos.entries()) {
    await registrarCarregado(empresaId, carla.usuarioId, { veiculoId: veiculo.id, produtoId: p.id, quantidade: [10, 6, 20, 4][i] ?? 2 });
  }

  /* ── checklist diário do veículo: só a Carla é obrigada (a demonstração e o robô não travam) ── */
  const modelo = (await prisma.checklistTemplate.findFirst({ where: { empresaId, nome: ROBO_CHECKLIST_VEICULO }, select: { id: true } }))
    ?? await prisma.checklistTemplate.create({
      data: {
        empresaId, nome: ROBO_CHECKLIST_VEICULO, frequencia: "DIARIO",
        itens: {
          create: [
            { categoria: "Pneus", descricao: "Pneus calibrados e sem desgaste", ordem: 0 },
            { categoria: "Motor", descricao: "Nível do óleo", ordem: 1 },
            { categoria: "Segurança", descricao: "Extintor dentro da validade", ordem: 2 },
            { categoria: "Segurança", descricao: "Escada presa no rack", ordem: 3 },
          ],
        },
      },
      select: { id: true },
    });
  await prisma.configuracao.update({
    where: { empresaId },
    data: {
      checklistDiarioAtivo: true, checklistDiarioTemplateId: modelo.id, checklistDiarioTodos: false, checklistDiarioTecnicos: [carla.tecnicoId],
      checklistDiarioDias: [0, 1, 2, 3, 4, 5, 6], checklistDiarioDesde: dia(-1),
    },
  });

  /* ── desempenho (a aba aparece para quem participa) ── */
  const perfilDesempenho = await prisma.desempenhoPerfil.findFirst({ where: { empresaId, tipo: "TECNICO" }, select: { id: true } });
  if (perfilDesempenho) {
    for (const t of [carla, paulo]) await prisma.desempenhoParticipante.create({ data: { empresaId, tecnicoId: t.tecnicoId, perfilId: perfilDesempenho.id } });
  }

  /* ── comissão de executor: R$ 15 por equipamento atendido, dividida igual ── */
  await prisma.comissaoRegra.create({
    data: { empresaId, quemTipo: "PESSOA", usuarioId: carla.usuarioId, papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "FIXO_ITEM", valor: new Prisma.Decimal(15), divisao: "IGUAL", criadoPorId: gestora.id },
  });
  const servico = await prisma.servico.findFirst({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true, nome: true } });

  /* ── documentos da Carla (vencido, a vencer e em dia) ── */
  for (const [tipo, nome, venc] of [["ASO", "ASO periódico", 25], ["NR-35", "Certificado NR-35 (trabalho em altura)", -3], ["NR-10", "Certificado NR-10", 300]] as const) {
    await prisma.colaboradorDocumento.create({
      data: { colaboradorId: carla.tecnicoId, tipo, categoria: "SEGURANCA", nome, dataVencimento: dia(venc), origem: "MANUAL", criadoPorId: gestora.id },
    });
  }

  /* ── tipos de OS que faltam na demonstração ── */
  const tipos = new Map<string, string>();
  for (const t of tiposOsDemo) tipos.set(t.nome, t.id);
  const novosTipos: { nome: string; cor: string; exigeEquipamento: boolean; extra?: { abaMateriais?: boolean; fotosAntesMinimo?: number; fotosDepoisMinimo?: number } }[] = [
    { nome: "PMOC", cor: "#1D4ED8", exigeEquipamento: true },
    { nome: "Higienização", cor: "#0F766E", exigeEquipamento: true },
    { nome: "Vistoria", cor: "#7C3AED", exigeEquipamento: true },
    { nome: "Cadastro de equipamentos", cor: "#475569", exigeEquipamento: false, extra: { abaMateriais: false, fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } },
  ];
  for (const t of novosTipos) {
    if (tipos.has(t.nome)) continue;
    const perfil = sugestaoPorNome(t.nome);
    const criado = await prisma.tipoOs.create({
      data: { empresaId, nome: t.nome, cor: t.cor, exigeEquipamento: t.exigeEquipamento, ...perfil, materiaisAoConcluir: perfil.abaMateriais ? "OBRIGATORIO" : "NAO_USA", ...t.extra },
      select: { id: true },
    });
    tipos.set(t.nome, criado.id);
  }
  const tipoId = (nome: string) => {
    const id = tipos.get(nome) ?? [...tipos.entries()].find(([n]) => n.toLowerCase().startsWith(nome.toLowerCase()))?.[1];
    if (!id) throw new Error(`Tipo de OS ${nome} não encontrado`);
    return id;
  };
  for (const t of [carla, paulo, marcos]) await competencias(t.tecnicoId, [...tipos.values()]);

  /* ── o cliente do robô: 45 equipamentos em 3 blocos ── */
  const cliente = await prisma.cliente.create({
    data: {
      empresaId, nome: ROBO_CLIENTE_APP, nomeFantasia: ROBO_CLIENTE_APP, cpfCnpj: "00.000.000/0001-91", segmento: "EDUCACAO",
      // O técnico NUNCA vê telefone nem e-mail do cliente (regra do Edione): o robô procura estes no app
      email: "secretaria@robo-colegio.exemplo", telefone: "(62) 90000-0045", contato: "Diretora Teresa (robô)",
      endereco: "Rua do Robô", numero: "45", bairro: "Setor Teste", cidade: "Goiânia", estado: "GO", origem: "INDICACAO",
    },
  });
  const unidade = await prisma.unidade.create({
    data: {
      empresaId, clienteId: cliente.id, nome: "Principal", principal: true, logradouro: "Rua do Robô", numero: "45", bairro: "Setor Teste",
      cidade: "Goiânia", estado: "GO", latitude: -16.6869, longitude: -49.2648,
    },
  });
  const tipoSplit = await prisma.tipoEquipamentoCustom.findFirst({
    where: { empresaId, chaveEnum: "AR_CONDICIONADO_SPLIT" },
    select: { id: true, checklistItens: { orderBy: { ordem: "asc" }, select: { id: true, texto: true, tipoResposta: true, unidade: true } } },
  });
  if (!tipoSplit) throw new Error("A demonstração não tem o tipo de equipamento Split.");
  const itensSplit = tipoSplit.checklistItens;
  const ultimoQr = await prisma.qrcode.findMany({ where: { empresaId }, select: { codigo: true } });
  let qrSeq = Math.max(1500, ...ultimoQr.map((q) => Number(q.codigo.replace(/\D/g, "")) || 0)) + 1;
  const blocos: [string, number][] = [["Bloco A", 20], ["Bloco B", 15], ["Contêineres", 10]];
  const equipamentos: string[] = [];
  const marcas = ["Elgin", "TCL", "Gree", "Midea", "Philco"];
  for (const [bloco, n] of blocos) {
    for (let i = 1; i <= n; i++) {
      const sala = bloco === "Contêineres" ? `Contêiner ${String(i).padStart(2, "0")}` : `Sala ${bloco.slice(-1)}${String(i).padStart(2, "0")}`;
      const marca = marcas[(i + bloco.length) % marcas.length];
      const btu = [9000, 12000, 18000, 24000][i % 4];
      const eq = await prisma.equipamento.create({
        data: {
          empresaId, unidadeId: unidade.id, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: tipoSplit.id, nome: `Split ${sala}`, marca, modelo: `${marca.slice(0, 2).toUpperCase()}-${btu / 1000}K`,
          capacidade: `${btu.toLocaleString("pt-BR")} BTU/h`, setor: bloco, localizacao: sala, numeroSerie: `RB${bloco.length}${String(1000 + i)}`, fluido: "R-410A", tensao: "220 V",
        },
      });
      await prisma.qrcode.create({ data: { empresaId, codigo: `QR-${qrSeq++}`, equipamentoId: eq.id } });
      equipamentos.push(eq.id);
    }
  }

  /* ── fotos geradas (nada de foto real) ── */
  const fotos = { antes: await fotoEquipamento(0, true), depois: await fotoEquipamento(0, false) };

  /* ── as OS ── */
  let osSeq = (await maiorUsado(prisma, empresaId, "os")) + 1;
  type Estado = "AGENDADA" | "ATRASADA" | "EM_ANDAMENTO" | "PAUSADA" | "CONCLUIDA";
  interface NovaOs {
    tipo: string; titulo: string; equipamentos: number; estado: Estado; dias: number; hora: number;
    tecnico: typeof carla; ajudantes?: (typeof carla)[]; prioridade?: "NORMAL" | "ALTA" | "URGENTE"; feitos?: number; descricao?: string;
    /** Peças da OS (linhas PRODUTO): o "O que levar" do dia */
    pecas?: { produtoId: string; nome: string; quantidade: number }[]; minuto?: number;
  }
  const resumo: string[] = [];
  let inicioEq = 0;
  async function novaOs(o: NovaOs) {
    const eqs = o.equipamentos === 45 ? equipamentos : equipamentos.slice(inicioEq, inicioEq + o.equipamentos);
    if (o.equipamentos !== 45) inicioEq = (inicioEq + o.equipamentos) % 25; // as menores não pegam sempre os mesmos
    const inicio = quando(o.dias, o.hora, o.minuto ?? 0);
    const concluida = o.estado === "CONCLUIDA";
    const andamento = o.estado === "EM_ANDAMENTO" || o.estado === "PAUSADA";
    const fim = new Date(inicio.getTime() + 150 * 60_000);
    // Atrasada: o prazo do escritório já passou com a atividade aberta (lib/os/prazo-execucao)
    const prazo = o.estado === "ATRASADA" ? dia(o.dias) : dia(Math.max(o.dias, 0) + 1);
    const os = await prisma.ordemServico.create({
      data: {
        empresaId, numero: `OS-${osSeq++}`, clienteId: cliente.id, unidadeId: unidade.id, criadoPorId: gestoraId, responsavelId: gestoraId,
        descricao: o.descricao ?? o.titulo, prioridade: o.prioridade ?? "NORMAL", status: concluida ? "CONCLUIDA" : andamento ? "EM_ANDAMENTO" : "AGENDADA",
        equipamentoId: eqs.length === 1 ? eqs[0] : null, dataInicio: andamento || concluida ? inicio : null, dataConclusao: concluida ? fim : null,
        previsaoConclusao: prazo, prazoExecucao: prazo, criadoEm: quando(Math.min(o.dias, 0) - 3, 9), origem: "MANUAL",
      },
    });
    if (servico) {
      const qtd = Math.max(eqs.length, 1);
      await prisma.osItemOrcamento.create({
        data: { ordemServicoId: os.id, descricao: servico.nome, quantidade: dec(qtd), valorUnitario: dec(180), valorTotal: dec(180 * qtd), tipo: "SERVICO", servicoId: servico.id, ordem: 0 },
      });
    }
    for (const [i, pc] of (o.pecas ?? []).entries()) {
      await prisma.osItemOrcamento.create({
        data: { ordemServicoId: os.id, descricao: pc.nome, quantidade: dec(pc.quantidade), valorUnitario: dec(50), valorTotal: dec(50 * pc.quantidade), tipo: "PRODUTO", produtoId: pc.produtoId, ordem: i + 1 },
      });
    }
    const [membroUm] = o.ajudantes ?? [];
    const atividade = await prisma.atividadeOs.create({
      data: {
        empresaId, ordemServicoId: os.id, tipoOsId: tipoId(o.tipo), tecnicoId: o.tecnico.tecnicoId,
        equipeId: membroUm || o.tecnico === carla ? equipe.id : null, veiculoId: o.tecnico === marcos ? null : veiculo.id,
        titulo: o.titulo, status: concluida ? "CONCLUIDA" : andamento ? "EM_ANDAMENTO" : "AGENDADA", dataAgendada: inicio, prazo,
        iniciadaEm: andamento || concluida ? inicio : null, concluidaEm: concluida ? fim : null, duracaoMin: Math.max(60, eqs.length * 20),
        resumo: concluida ? `${eqs.length || "Nenhum"} equipamento${eqs.length === 1 ? "" : "s"} atendido${eqs.length === 1 ? "" : "s"}. Serviço executado conforme o checklist.` : null,
        tecnicosEquipe: { create: (o.ajudantes ?? []).map((a) => ({ tecnicoId: a.tecnicoId })) },
        equipamentos: { create: eqs.map((equipamentoId) => ({ equipamentoId })) },
        criadoEm: os.criadoEm,
      },
    });
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: gestoraId, acao: "CRIADA", detalhes: "OS aberta (robô)", criadoEm: os.criadoEm } });
    if (andamento || concluida) {
      for (const [evento, min] of [["A_CAMINHO", -35], ["CHEGOU", -5]] as const) {
        const em = new Date(inicio.getTime() + min * 60_000);
        await prisma.atividadeAviso.create({ data: { empresaId, atividadeId: atividade.id, evento, dia: dia(o.dias), registradoEm: em, usuarioId: o.tecnico.usuarioId, avisoStatus: "ENVIADO", avisoEm: em, avisoPara: "Diretora Teresa (robô)" } });
      }
      // Executados: os primeiros N (todos na concluída), com checklist OK e fotos antes e depois
      const feitos = concluida ? eqs : eqs.slice(0, o.feitos ?? 0);
      const momento = concluida ? fim : new Date(inicio.getTime() + 40 * 60_000);
      for (const equipamentoId of feitos) {
        await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: atividade.id, equipamentoId }, data: { feito: true, feitoEm: momento } });
        await prisma.checklistResposta.createMany({
          data: itensSplit.map((it) => ({
            empresaId, atividadeId: atividade.id, equipamentoId, itemId: it.id, textoItem: it.texto, respondidoEm: momento, respondidoPorId: o.tecnico.usuarioId,
            ...(it.tipoResposta === "MEDICAO" ? { valor: dec(12), unidade: it.unidade } : { status: "OK" }),
          })),
        });
        await prisma.fotoAtendimento.createMany({
          data: (["ANTES", "DEPOIS"] as const).map((m) => ({ empresaId, atividadeId: atividade.id, equipamentoId, momento: m, url: m === "ANTES" ? fotos.antes : fotos.depois, criadoPorId: o.tecnico.usuarioId, criadoEm: momento })),
        });
      }
    }
    if (o.estado === "PAUSADA") {
      await prisma.atividadePausa.create({
        data: { empresaId, atividadeId: atividade.id, motivo: "Chuva/condição do local", impedimento: true, inicio: quando(o.dias, o.hora + 2), pausadoPorId: o.tecnico.usuarioId, clientId: randomUUID() },
      });
    }
    resumo.push(`${os.numero} ${o.tipo} ${o.estado} ${eqs.length} eq (${o.tecnico.nome})`);
    return { os, atividade };
  }

  // Carla (com o Paulo nas de equipe): todos os tipos, tamanhos e estados
  const diaInteiro = process.env.ROBO_CENARIO === "dia";
  const pecas = await prisma.produto.findMany({ where: { id: { in: produtos.map((p) => p.id) } }, select: { id: true, nome: true } });
  const peca = (i: number, quantidade: number) => (pecas[i] ? [{ produtoId: pecas[i].id, nome: pecas[i].nome, quantidade }] : []);
  const hig45 = diaInteiro
    ? await novaOs({ tipo: "Higienização", titulo: "Higienização química", descricao: "Serviço de higienização química de todos os aparelhos de ar-condicionado da escola", equipamentos: 45, estado: "AGENDADA", dias: 0, hora: 7, tecnico: carla, ajudantes: [paulo] })
    : await novaOs({ tipo: "Higienização", titulo: "Higienização química", descricao: "Serviço de higienização química de todos os aparelhos de ar-condicionado da escola", equipamentos: 45, estado: "EM_ANDAMENTO", dias: 0, hora: 8, tecnico: carla, ajudantes: [paulo], feitos: 4 });
  if (diaInteiro) {
    await novaOs({ tipo: "Manutenção corretiva", titulo: "Equipamento não gela", descricao: "Split da secretaria não gela desde ontem", equipamentos: 1, estado: "AGENDADA", dias: 0, hora: 9, minuto: 30, tecnico: carla, prioridade: "URGENTE", pecas: peca(0, 1) });
    await novaOs({ tipo: "Manutenção preventiva", titulo: "Preventiva mensal", equipamentos: 20, estado: "AGENDADA", dias: 0, hora: 11, tecnico: carla, ajudantes: [paulo], pecas: [...peca(1, 2), ...peca(2, 4)] });
    await novaOs({ tipo: "PMOC", titulo: "PMOC mensal", equipamentos: 20, estado: "AGENDADA", dias: 0, hora: 13, tecnico: carla, ajudantes: [paulo] });
    await novaOs({ tipo: "Instalação", titulo: "Instalação de split 12.000 BTU/h", equipamentos: 1, estado: "AGENDADA", dias: 0, hora: 15, tecnico: carla, pecas: [...peca(0, 1), ...peca(3, 2)] });
    await novaOs({ tipo: "Cadastro de equipamentos", titulo: "Cadastro dos aparelhos do bloco novo", equipamentos: 0, estado: "AGENDADA", dias: 0, hora: 17, tecnico: carla, ajudantes: [paulo] });
  } else {
    await novaOs({ tipo: "Manutenção preventiva", titulo: "Preventiva mensal", equipamentos: 20, estado: "AGENDADA", dias: 0, hora: 13, tecnico: carla, ajudantes: [paulo] });
    await novaOs({ tipo: "Manutenção corretiva", titulo: "Equipamento não gela", descricao: "Split da secretaria não gela desde ontem", equipamentos: 1, estado: "AGENDADA", dias: 0, hora: 15, tecnico: carla, prioridade: "URGENTE" });
    await novaOs({ tipo: "Vistoria", titulo: "Vistoria do sistema", equipamentos: 0, estado: "AGENDADA", dias: 0, hora: 16, tecnico: carla });
    await novaOs({ tipo: "Cadastro de equipamentos", titulo: "Cadastro dos aparelhos do bloco novo", equipamentos: 0, estado: "AGENDADA", dias: 0, hora: 17, tecnico: carla, ajudantes: [paulo] });
  }
  await novaOs({ tipo: "PMOC", titulo: "PMOC mensal", equipamentos: 20, estado: "ATRASADA", dias: -3, hora: 8, tecnico: carla, ajudantes: [paulo] });
  await novaOs({ tipo: "Higienização", titulo: "Higienização química", equipamentos: 20, estado: "PAUSADA", dias: -2, hora: 8, tecnico: carla, ajudantes: [paulo], feitos: 6 });
  await novaOs({ tipo: "Manutenção preventiva", titulo: "Preventiva mensal", equipamentos: 1, estado: "CONCLUIDA", dias: -1, hora: 9, tecnico: carla });
  await novaOs({ tipo: "Instalação", titulo: "Instalação de split 12.000 BTU/h", equipamentos: 1, estado: "AGENDADA", dias: 1, hora: 9, tecnico: carla, ajudantes: [paulo] });
  await novaOs({ tipo: "PMOC", titulo: "PMOC mensal", equipamentos: 45, estado: "AGENDADA", dias: 3, hora: 8, tecnico: carla, ajudantes: [paulo] });
  await novaOs({ tipo: "Manutenção corretiva", titulo: "Vazamento de água na evaporadora", equipamentos: 0, estado: "AGENDADA", dias: 2, hora: 10, tecnico: carla });
  // Marcos (só visualizar): uma de cada estado principal
  await novaOs({ tipo: "Manutenção preventiva", titulo: "Preventiva mensal", equipamentos: 1, estado: "AGENDADA", dias: 0, hora: 10, tecnico: marcos });
  await novaOs({ tipo: "Higienização", titulo: "Higienização química", equipamentos: 20, estado: "EM_ANDAMENTO", dias: 0, hora: 8, tecnico: marcos, feitos: 3 });
  await novaOs({ tipo: "Manutenção corretiva", titulo: "Ruído na condensadora", equipamentos: 1, estado: "CONCLUIDA", dias: -1, hora: 14, tecnico: marcos });

  /* ── conversas: com OS (a de 45) e sem OS (direto com a Carla) ── */
  const mensagens: { os?: string; texto: string; minAtras: number; origem: "ESCRITORIO" | "APP"; de: string; nome: string; para?: string }[] = [
    { os: hig45.os.id, texto: "Bom dia. O acesso ao Bloco B é pela portaria lateral.", minAtras: 180, origem: "ESCRITORIO", de: gestoraId, nome: gestoraNome },
    { os: hig45.os.id, texto: "Entendido.", minAtras: 170, origem: "APP", de: carla.usuarioId, nome: carla.nome },
    { os: hig45.os.id, texto: "A diretora pediu para começar pelos contêineres.", minAtras: 30, origem: "ESCRITORIO", de: gestoraId, nome: gestoraNome },
    { texto: "Carla, amanhã passe no escritório para pegar o EPI novo.", minAtras: 60, origem: "ESCRITORIO", de: gestoraId, nome: gestoraNome, para: carla.usuarioId },
  ];
  for (const m of mensagens) {
    await prisma.osComentario.create({
      data: {
        empresaId, ordemServicoId: m.os ?? null, atividadeId: m.os ? hig45.atividade.id : null, usuarioId: m.de, autorNome: m.nome, origem: m.origem, texto: m.texto,
        paraUsuarioId: m.para ?? null, criadoEm: new Date(agora.getTime() - m.minAtras * 60_000), clientId: randomUUID(),
      },
    });
  }

  /* ── despesas da Carla: aguardando, aprovada e recusada ── */
  const despesas = [
    { categoria: "COMBUSTIVEL", valor: 180, status: "PENDENTE", pagamento: "PROPRIO", descricao: "Abastecimento da Fiorino" },
    { categoria: "ALIMENTACAO", valor: 42.5, status: "APROVADA", pagamento: "PROPRIO", descricao: "Almoço da equipe" },
    { categoria: "ESTACIONAMENTO", valor: 15, status: "RECUSADA", pagamento: "EMPRESA", descricao: "Estacionamento sem nota", motivoRecusa: "Falta o comprovante." },
  ];
  for (const [i, d] of despesas.entries()) {
    await prisma.despesaCampo.create({
      data: {
        empresaId, tecnicoId: carla.tecnicoId, usuarioId: carla.usuarioId, ordemServicoId: i === 0 ? hig45.os.id : null, atividadeId: i === 0 ? hig45.atividade.id : null,
        categoria: d.categoria, valor: dec(d.valor), data: dia(-i), descricao: d.descricao, pagamento: d.pagamento, status: d.status, motivoRecusa: d.motivoRecusa ?? null,
        decididoPorId: d.status === "PENDENTE" ? null : gestoraId, decididoEm: d.status === "PENDENTE" ? null : quando(-i, 17), lancadaEm: quando(-i, 12),
        clientId: randomBytes(12).toString("hex"),
      },
    });
  }

  console.log(`Robô (app do técnico): ${ROBO_TECNICO_COMPLETO.email} (completo), ${ROBO_TECNICO_PARCEIRO.email} (parceiro), ${ROBO_TECNICO_MINIMO.email} (mínimo).`);
  console.log(resumo.map((r) => `  ${r}`).join("\n"));
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
