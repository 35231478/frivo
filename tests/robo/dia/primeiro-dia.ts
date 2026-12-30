/**
 * ROBÔ — O PRIMEIRO DIA (docs/app-tecnico/primeiro-dia-do-convite.md): um técnico que nunca viu o Frivo, com uma visita
 * hoje, e o CONVITE de verdade (o link de uso único que o escritório copia). Uma pessoa nova por rodada. Só na base local.
 *
 *   ROBO_BASE_URL=http://localhost:3398 DATABASE_URL=… npx vite-node --config vitest.config.ts tests/robo/dia/primeiro-dia.ts Nome saida.json
 */
import { writeFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SELECT_LOGIN_CONVITE, convidarLogin } from "@/lib/acesso/convite-acesso";
import { senhaInicialAleatoria } from "@/lib/usuarios/convite";
import { registrarCarregado } from "@/lib/estoque/veiculo";
import { maiorUsado } from "@/lib/numeracao-server";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "../seguranca.mjs";

const LOCAL = { latitude: -16.6869, longitude: -49.2648 };

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const base = process.env.ROBO_BASE_URL ?? "http://localhost:3398";
  exigirEnderecoDeTeste(base);
  const [nome, arquivo] = process.argv.slice(-2);
  const marca = `${nome.toLowerCase()}.${Date.now().toString(36)}`;
  const gestora = await prisma.usuario.findFirstOrThrow({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  const { empresaId } = gestora;
  const agora = new Date();
  await prisma.configuracao.update({ where: { empresaId }, data: { appPrimeiroAcesso: Prisma.DbNull } }); // o guia como nasce numa empresa nova

  const perfil = await prisma.perfilAcesso.findFirstOrThrow({ where: { empresaId, tipo: "TECNICO", padraoSistema: true }, select: { id: true } });
  const email = `${marca}@robo-dia.exemplo`;
  const tecnico = await prisma.tecnico.create({ data: { empresaId, nome: `Robô Dia ${nome}`, email, cpf: `000.000.${String(Date.now()).slice(-6, -3)}-${String(Date.now()).slice(-2)}`, telefone: "(62) 90000-0000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" }, select: { id: true } });
  const usuario = await prisma.usuario.create({
    data: { empresaId, nome: `Robô Dia ${nome}`, email, role: "TECNICO", perfilAcessoId: perfil.id, ativo: true, senha: await senhaInicialAleatoria(), trocarSenha: false }, select: SELECT_LOGIN_CONVITE,
  });
  const equipe = await prisma.equipe.create({ data: { empresaId, nome: `Robô Dia ${marca}`, cor: "#0E7490", liderId: tecnico.id, membros: { connect: [{ id: tecnico.id }] } } });
  const placa = `RP${String.fromCharCode(65 + (Date.now() % 26))}${String(Date.now() % 10000).padStart(4, "0")}`;
  const veiculo = await prisma.veiculo.create({ data: { empresaId, placa, modelo: "Furgão", marca: "Fiat", tipo: "CARRO", ano: "2024", equipeId: equipe.id, responsavelId: tecnico.id, quilometragemAtual: 10_000 } });
  const produto = await prisma.produto.findFirst({ where: { empresaId, nome: { startsWith: "Filtro secador" } }, select: { id: true } });
  if (produto) await registrarCarregado(empresaId, usuario.id, { veiculoId: veiculo.id, produtoId: produto.id, quantidade: 5 });

  const cliente = await prisma.cliente.create({ data: { empresaId, nome: "Padaria Pão Fictício", nomeFantasia: "Padaria Pão Fictício", cpfCnpj: `00.${marca.slice(-3)}.000/0001-00`, segmento: "COMERCIO", email: `cliente.${marca}@robo-dia.exemplo`, telefone: "(62) 90000-0001", cidade: "Goiânia", estado: "GO" } });
  const unidade = await prisma.unidade.create({ data: { empresaId, clienteId: cliente.id, nome: "Principal", principal: true, logradouro: "Rua dos Serviços", numero: "10", bairro: "Setor Teste", cidade: "Goiânia", estado: "GO", ...LOCAL } });
  const tipoEq = await prisma.tipoEquipamentoCustom.findFirst({ where: { empresaId, chaveEnum: "AR_CONDICIONADO_SPLIT" }, select: { id: true } });
  const eq = await prisma.equipamento.create({ data: { empresaId, unidadeId: unidade.id, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: tipoEq?.id, nome: "Split Salão", marca: "LG", modelo: "S4-W12", capacidade: "12.000 BTU/h", localizacao: "Salão", numeroSerie: `PD${Date.now() % 1e6}`, fluido: "R-410A", tensao: "220 V" } });
  const maior = Math.max(1500, ...(await prisma.qrcode.findMany({ where: { empresaId }, select: { codigo: true } })).map((q) => Number(q.codigo.replace(/\D/g, "")) || 0));
  const qr = await prisma.qrcode.create({ data: { empresaId, codigo: `QR-${maior + 1}`, equipamentoId: eq.id }, select: { codigo: true, tokenPublico: true } });
  const tipoOs = await prisma.tipoOs.findFirstOrThrow({ where: { empresaId, nome: { equals: process.env.ROBO_TIPO ?? "Manutenção preventiva", mode: "insensitive" } }, select: { id: true } });
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const hoje = new Date(`${agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`);
  const os = await prisma.ordemServico.create({ data: { empresaId, clienteId: cliente.id, unidadeId: unidade.id, criadoPorId: gestora.id, responsavelId: gestora.id, origem: "MANUAL", numero: `OS-${(await maiorUsado(prisma, empresaId, "os")) + 1}`, descricao: "Preventiva do split do salão", prioridade: "NORMAL", status: "AGENDADA", equipamentoId: eq.id, previsaoConclusao: hoje, prazoExecucao: hoje } });
  await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Preventiva de split", quantidade: new Prisma.Decimal(1), valorUnitario: new Prisma.Decimal(250), valorTotal: new Prisma.Decimal(250), tipo: "SERVICO", servicoId: servico.id, ordem: 0 } });
  const a = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os.id, tipoOsId: tipoOs.id, tecnicoId: tecnico.id, equipeId: null, veiculoId: veiculo.id, titulo: "Preventiva do split do salão", status: "AGENDADA", dataAgendada: agora, prazo: hoje, duracaoMin: 60, equipamentos: { create: [{ equipamentoId: eq.id }] } } });

  const convite = await convidarLogin(usuario, { enviadoPorId: gestora.id, baseUrl: base, porEmail: false });
  if (!convite.ok) throw new Error(convite.erro);
  writeFileSync(arquivo, JSON.stringify({ nome, email, empresaId, tecnicoId: tecnico.id, usuarioId: usuario.id, veiculoId: veiculo.id, os: os.id, numero: os.numero, a: a.id, e: eq.id, qr, link: convite.link, local: [LOCAL.latitude, LOCAL.longitude] }, null, 1));
  console.log(`Robô (primeiro dia): ${nome} convidado, ${os.numero} hoje.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
