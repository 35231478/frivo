/**
 * ROBÔ DE VARREDURA — os documentos em situação difícil (depois de seed-documentos.ts, no mesmo banco local).
 *
 *  - orçamento de 80 itens; proposta de contrato longa; OS concluída com 60 fotos e sem assinatura;
 *  - PMOC com 200 equipamentos, 200 ambientes e o ano inteiro de cronograma;
 *  - cliente com nome, local e endereço enormes, acento decomposto e símbolos que a fonte do PDF não tem.
 * Pode rodar de novo: apaga e recria só o que ele mesmo criou (códigos DIF-…). Recusa banco que não seja local.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-dificeis.ts
 */
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const SIMBOLOS = "CO₂ ≤ 1.000 ppm, 24 °C ± 2, Δt ≥ 8 K, 9.000 BTU/h → 12.000, Ø ⅜\", 5 µF, 220 V ~ 60 Hz, “aspas”, 50 % – ok ✅ & <b>negrito</b>";
/** "ç" e "ã" como letra + acento separados, do jeito que o Mac e o iPhone colam */
const DECOMPOSTO = "Manutenção e higienização da evaporadora".normalize("NFD");
const NOME = "Sociedade Brasileira de Beneficência, Assistência Médica, Odontológica e Social Nossa Senhora da Conceição Aparecida do Alto Araguaia & Filhos — Filial Centro-Oeste Nº 12 (em recuperação judicial) Ltda.";
const CLAUSULA = "A CONTRATADA executará os serviços com equipe própria, uniformizada e identificada, em horário combinado com a administração, respeitando as normas de segurança e de acesso ao local. ";
const SEM_ESPACO = "https://exemplo.test/arquivos/" + "abcdefghij0123456789".repeat(9);

/** Foto de celular: 4000 x 3000 com ruído, para pesar como a de verdade; uma em cada quatro em pé */
async function foto(i: number): Promise<string> {
  const [w, h] = i % 4 === 1 ? [1500, 2000] : [2000, 1500];
  const fundo = sharp({ create: { width: w, height: h, channels: 3, background: { r: (i * 40) % 255, g: 120, b: 160 }, noise: { type: "gaussian", mean: 128, sigma: 14 } } });
  const marca = Buffer.from(`<svg width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="white"/><text x="50%" y="55%" font-size="300" text-anchor="middle">${i + 1}</text></svg>`);
  return `data:image/jpeg;base64,${(await fundo.composite([{ input: marca }]).jpeg({ quality: 70 }).toBuffer()).toString("base64")}`;
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const u = await prisma.usuario.findFirstOrThrow({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  const empresaId = u.empresaId!;
  await prisma.orcamento.deleteMany({ where: { empresaId, codigo: { startsWith: "DIF-" } } });
  await prisma.pmoc.deleteMany({ where: { empresaId, nome: { startsWith: "DIF " } } });
  await prisma.ordemServico.deleteMany({ where: { empresaId, numero: { startsWith: "DIF-" } } });
  await prisma.equipamento.deleteMany({ where: { empresaId, patrimonio: { startsWith: "DIF-" } } });

  const cliente = (await prisma.cliente.findFirst({ where: { empresaId, nome: NOME } })) ?? (await prisma.cliente.create({ data: {
    empresaId, nome: NOME, nomeFantasia: `${NOME} — Complexo Hospitalar`, cpfCnpj: "11444777000161", email: "setor.de.compras.e.manutencao.predial.corporativa@hospital-nossa-senhora-da-conceicao.exemplo", telefone: "6433330000",
    endereco: "Avenida Governador José Magalhães Pinto Coelho de Albuquerque Cavalcanti", numero: "12.450-A", complemento: "Bloco C, 3º subsolo, corredor técnico, sala de máquinas nº 14, ao lado da central de água gelada",
    bairro: "Residencial Jardim das Oliveiras da Conceição — Quadra 14", cidade: "São João Batista do Glória do Araguaia", estado: "GO", cep: "74000000" } }));
  const unidade = (await prisma.unidade.findFirst({ where: { clienteId: cliente.id } })) ?? (await prisma.unidade.create({ data: {
    empresaId, clienteId: cliente.id, nome: "Unidade de Terapia Intensiva Neonatal, Pediátrica e Adulta do Bloco Cirúrgico Professor Doutor João Araújo", logradouro: cliente.endereco, numero: cliente.numero, complemento: cliente.complemento, bairro: cliente.bairro, cidade: cliente.cidade, estado: "GO", cep: "74000000" } as never }));
  const futuro = new Date(Date.now() + 20 * 86400000);

  const itens = Array.from({ length: 80 }, (_, i) => {
    const qtd = (i % 4) + 1, un = 123456.78 / (i + 1);
    const descricao = i === 3 ? SIMBOLOS : i === 5 ? DECOMPOSTO : i === 7 ? SEM_ESPACO : i === 11 ? CLAUSULA.repeat(25) : `Serviço ${i + 1}: instalação de condicionador de ar de ${9 + i}.000 BTU/h`;
    return { descricao, quantidade: qtd, valorUnitario: Number(un.toFixed(2)), valorTotal: Number((qtd * Number(un.toFixed(2))).toFixed(2)), ordem: i };
  });
  const total = Number(itens.reduce((a, x) => a + x.valorTotal, 0).toFixed(2));
  const base = { empresaId, criadoPorId: u.id, status: "ENVIADO" as const, enviadoEm: new Date(), clienteId: cliente.id, validadeEm: futuro };
  await prisma.orcamento.create({ data: { ...base, codigo: "DIF-1", nome: `Climatização — ${SIMBOLOS}`, tokenPublico: "dif-orc-80", totalServicos: total, totalGeral: total, descricao: CLAUSULA, servicos: { create: itens } } });
  await prisma.orcamento.create({ data: { ...base, validadeEm: new Date(Date.now() - 5 * 86400000), codigo: "DIF-3", nome: "Validade passada", tokenPublico: "dif-orc-vencido", totalServicos: 100, totalGeral: 100, servicos: { create: [{ descricao: "Visita", valorUnitario: 100, valorTotal: 100 }] } } });
  await prisma.orcamento.create({ data: { ...base, codigo: "DIF-4", nome: "Link antigo", tokenPublico: "dif-orc-link-antigo", enviadoEm: new Date("2026-01-05"), criadoEm: new Date("2026-01-05"), totalServicos: 100, totalGeral: 100, servicos: { create: [{ descricao: "Visita", valorUnitario: 100, valorTotal: 100 }] } } });
  await prisma.orcamento.create({ data: { ...base, codigo: "DIF-2", nome: "Contrato de manutenção integral do complexo hospitalar", tipo: "PROPOSTA_CONTRATO", tokenPublico: "dif-prop-longa", valorMensal: 184250.9, frequenciaContrato: "MENSAL",
    dataInicioContrato: futuro, vigenciaMeses: 60, diaFaturamento: 31, condicaoPagamento: CLAUSULA, horarioAtendimento: "24 horas por dia, 7 dias por semana, inclusive sábados, domingos, feriados nacionais, estaduais e municipais",
    termoReferencia: Array.from({ length: 120 }, (_, i) => `${i % 8 ? "" : `CAPÍTULO ${i / 8 + 1}\n\n`}Cláusula ${i + 1}. ${CLAUSULA.repeat(3)}`).join("\n\n"), servicos: { create: itens.slice(0, 40) } } });

  // PMOC de 200 equipamentos em 25 setores, com ambientes, ocorrências e o cronograma de 12 meses
  const modelo = await prisma.pmoc.findFirstOrThrow({ where: { empresaId, status: "PUBLICADO" }, include: { cronograma: true } });
  const tipos = await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true, chaveEnum: true }, take: 4 });
  await prisma.equipamento.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ empresaId, unidadeId: unidade.id, tipo: "AR_CONDICIONADO_SPLIT" as const, tipoEquipamentoId: tipos[i % tipos.length]?.id ?? null, marca: i % 9 ? "Springer Carrier" : "Mitsubishi Heavy Industries Thermal Systems",
    modelo: `38CCL${String(i).padStart(3, "0")}515MC`, numeroSerie: `SN${100000 + i}`, patrimonio: `DIF-${String(i + 1).padStart(3, "0")}`, nome: i % 5 ? null : `Condicionador da sala ${i + 1} — ${DECOMPOSTO}`, capacidade: i % 6 ? `${(i % 8) + 9}.000 BTU/h` : null,
    setor: i % 7 ? `Setor ${(i % 25) + 1}` : null, localizacao: i % 4 ? `Sala ${i + 1}` : `Corredor técnico de acesso à sala de máquinas nº ${i + 1}, atrás do forro removível` })) });
  const eqs = await prisma.equipamento.findMany({ where: { empresaId, patrimonio: { startsWith: "DIF-" } }, select: { id: true }, orderBy: { patrimonio: "asc" } });
  const pmoc = await prisma.pmoc.create({ data: { empresaId, clienteId: cliente.id, unidadeId: unidade.id, nome: `DIF PMOC 2026/2027 — ${NOME}`, descricao: `${SIMBOLOS}\n\n${CLAUSULA.repeat(12)}`, dataInicio: new Date("2026-07-01"), dataExpiracao: new Date("2027-06-30"), status: "PUBLICADO", tokenPublico: "dif-pmoc-200xxxxxxxxxxxxxxxx",
    rtNome: "Eng. Mecânico Antônio Carlos da Conceição Araújo de Albuquerque", rtCrea: "GO-0000123/D", artNumero: "ART 1020260099887", equipamentos: { create: eqs.map((e) => ({ equipamentoId: e.id })) },
    ambientes: { create: eqs.map((_, i) => ({ empresaId, nome: `Sala ${i + 1}`, setor: `Setor ${(i % 25) + 1}`, areaM2: 20 + i, ocupantesFixos: i % 9, ocupantesFlutuantes: i % 30, atividade: i % 11 ? "Consultório" : "Unidade de terapia intensiva com pressão positiva" })) },
    ocorrencias: { create: Array.from({ length: 30 }, (_, i) => ({ empresaId, data: new Date("2026-11-10"), gravidade: "MEDIA", descricao: i % 6 ? `Dreno obstruído na sala ${i + 1}` : CLAUSULA.repeat(4), equipamentoId: eqs[i].id })) as never },
    cronograma: { create: modelo.cronograma.map((c) => ({ tipoOsId: c.tipoOsId, dataInicio: new Date("2026-07-01"), intervaloMeses: c.intervaloMeses, diaExecucao: c.diaExecucao, fimSemana: c.fimSemana })) } } });
  const cron = await prisma.pmocCronograma.findMany({ where: { pmocId: pmoc.id } });

  // OS com 60 fotos pesadas, 24 equipamentos, sem assinatura de ninguém
  const tec = await prisma.tecnico.findFirstOrThrow({ where: { empresaId }, select: { id: true } });
  const os = await prisma.ordemServico.create({ data: { empresaId, numero: "DIF-1", clienteId: cliente.id, unidadeId: unidade.id, tipoOsId: cron[0].tipoOsId, criadoPorId: u.id, descricao: `${SIMBOLOS}. ${CLAUSULA.repeat(6)}`, status: "CONCLUIDA" } });
  const atv = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os.id, tipoOsId: cron[0].tipoOsId, tecnicoId: tec.id, titulo: `Preventiva mensal — ${DECOMPOSTO}`, status: "CONCLUIDA", dataAgendada: new Date(Date.now() - 86400000), iniciadaEm: new Date(Date.now() - 9e7), concluidaEm: new Date(Date.now() - 8e7),
    relatorioConclusao: `${SIMBOLOS}\n\n${CLAUSULA.repeat(10)}`, relatorioProximoPasso: SEM_ESPACO, equipamentos: { create: eqs.slice(0, 24).map((e) => ({ equipamentoId: e.id, feito: true })) } } });
  for (let i = 0; i < 60; i++) {
    const f = await foto(i);
    if (i < 12) await prisma.osAnexo.create({ data: { ordemServicoId: os.id, atividadeId: atv.id, nome: `foto-${i + 1}.jpg`, tipo: "image/jpeg", tamanho: f.length, conteudo: f, noRelatorio: true, legenda: i % 5 ? null : SIMBOLOS } });
    else await prisma.fotoAtendimento.create({ data: { empresaId, atividadeId: atv.id, equipamentoId: eqs[i % 24].id, url: f, momento: i % 2 ? "DEPOIS" : "ANTES", legenda: i % 7 ? null : CLAUSULA } as never });
  }
  // As visitas passadas do plano, já feitas, para o cumprimento ter o que mostrar
  await prisma.pmocExecucao.createMany({ data: ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].flatMap((p) => eqs.map((e) => ({ pmocId: pmoc.id, cronogramaId: cron[0].id, equipamentoId: e.id, periodo: p, dataPrevista: new Date(`${p}-10`), ordemServicoId: os.id }))), skipDuplicates: true });
  console.log(JSON.stringify({ pmoc: pmoc.id, os: os.id, atividade: atv.id }));
}

main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
