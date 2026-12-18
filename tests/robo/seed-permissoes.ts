/**
 * ROBÔ DE PERMISSÕES — os usuários e a segunda empresa (tests/robo/README.md › Permissões).
 *
 * Roda DEPOIS de seed-demo.ts e seed-robo.ts, no mesmo banco local, e acrescenta:
 *  - para CADA permissão (módulo × ação do catálogo de lib/permissoes.ts), dois usuários OPERADOR:
 *      "só ela"        → perfil com só essa permissão (e o Painel, que é de todos);
 *      "tudo menos ela" → perfil com todas as permissões, menos essa;
 *    e um usuário sem permissão nenhuma;
 *  - a EMPRESA B ("Robô Empresa B"), com um registro de cada tipo (cliente, local, equipamento, OS, orçamento,
 *    contrato, contas a receber e a pagar, PMOC, medição, nota fiscal), para o teste de multiempresa: os
 *    usuários da demonstração (empresa A) tentam abrir cada um e têm que receber 404 ou 403;
 *  - no portal, um segundo local do mesmo cliente (o contato de local não pode vê-lo) e um contato BLOQUEADO.
 *
 * Os ids da empresa B vão para tests/robo/saida/empresa-b.json (o robô lê de lá). Senha: SENHA_DEMO, a da
 * demonstração. Pode rodar de novo: atualiza o que existe. Recusa qualquer banco que não seja local e de teste.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-permissoes.ts
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ACOES_LABEL, MODULOS, ehRestritiva, moduloDaRota, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { PERMISSOES_PORTAL } from "@/lib/utils";
import { MODULOS_CATALOGO, MODULOS_COM_GATE } from "@/lib/modulos/catalogo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA, SENHA_DEMO } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";
import { emailPermissao, EMAIL_SEM_NADA, EMAIL_DONO, EMPRESA_B, ROBO_PORTAL_BLOQUEADO } from "./permissoes-catalogo.mjs";

/** O catálogo testado: cada módulo × ação de lib/permissoes.ts, menos o Painel (de todos) e as marcas que restringem. */
const PERMISSOES_TESTADAS = MODULOS.filter((m) => m.id !== "dashboard").flatMap((m) =>
  m.acoes.filter((a) => !ehRestritiva(a)).map((acao) => ({ modulo: m.id, acao, rotulo: `${m.label} › ${ACOES_LABEL[acao]}` })));

const json = (p: Permissoes) => p as unknown as Prisma.InputJsonValue;

async function usuarioComPerfil(empresaId: string, senha: string, email: string, nome: string, permissoes: Permissoes) {
  const nomePerfil = `Robô: ${nome}`.slice(0, 80);
  const perfil =
    (await prisma.perfilAcesso.findFirst({ where: { empresaId, nome: nomePerfil }, select: { id: true } })) ??
    (await prisma.perfilAcesso.create({ data: { empresaId, nome: nomePerfil, tipo: "PERSONALIZADO", permissoes: json(permissoes), cor: "#64748b" }, select: { id: true } }));
  await prisma.perfilAcesso.update({ where: { id: perfil.id }, data: { permissoes: json(permissoes), ativo: true } });
  await prisma.usuario.upsert({
    where: { email_empresaId: { email, empresaId } },
    update: { senha, ativo: true, perfilAcessoId: perfil.id, role: "OPERADOR" },
    create: { empresaId, nome, email, senha, role: "OPERADOR", perfilAcessoId: perfil.id },
  });
}

async function empresaB(senha: string) {
  const empresa =
    (await prisma.empresa.findUnique({ where: { cnpj: EMPRESA_B.cnpj }, select: { id: true } })) ??
    (await prisma.empresa.create({ data: { nome: EMPRESA_B.nome, cnpj: EMPRESA_B.cnpj, email: EMPRESA_B.email, plano: "PROFISSIONAL" }, select: { id: true } }));
  const empresaId = empresa.id;
  if (!(await prisma.configuracao.findFirst({ where: { empresaId } }))) await prisma.configuracao.create({ data: { empresaId } });
  const admin = await prisma.usuario.upsert({
    where: { email_empresaId: { email: EMPRESA_B.admin, empresaId } },
    update: { senha, ativo: true, role: "ADMIN" },
    create: { empresaId, nome: "Administrador da Empresa B", email: EMPRESA_B.admin, senha, role: "ADMIN" },
    select: { id: true },
  });

  // Um registro de cada tipo; já existente é reaproveitado (o seed roda de novo sem duplicar)
  const achar = async <T,>(f: () => Promise<T | null>, criar: () => Promise<T>) => (await f()) ?? (await criar());
  const cliente = await achar(
    () => prisma.cliente.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.cliente.create({ data: { empresaId, nome: "Cliente da Empresa B", cpfCnpj: "11444777000161", portalAtivo: true }, select: { id: true } }),
  );
  const unidade = await achar(
    () => prisma.unidade.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.unidade.create({ data: { empresaId, clienteId: cliente.id, nome: "Sede da Empresa B" }, select: { id: true } }),
  );
  const equipamento = await achar(
    () => prisma.equipamento.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.equipamento.create({ data: { empresaId, unidadeId: unidade.id, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca B", modelo: "Modelo B" }, select: { id: true } }),
  );
  const os = await achar(
    () => prisma.ordemServico.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.ordemServico.create({ data: { empresaId, numero: "OS-B-1", clienteId: cliente.id, unidadeId: unidade.id, criadoPorId: admin.id, descricao: "OS da Empresa B" }, select: { id: true } }),
  );
  const orcamento = await achar(
    () => prisma.orcamento.findFirst({ where: { empresaId }, select: { id: true, tokenPublico: true } }),
    () => prisma.orcamento.create({ data: { empresaId, codigo: "ORC-B-1", nome: "Orçamento da Empresa B", clienteId: cliente.id, criadoPorId: admin.id, tokenPublico: randomUUID() }, select: { id: true, tokenPublico: true } }),
  );
  const contrato = await achar(
    () => prisma.contrato.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.contrato.create({ data: { empresaId, clienteId: cliente.id, numero: "CT-B-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date() }, select: { id: true } }),
  );
  const contaReceber = await achar(
    () => prisma.contaReceber.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.contaReceber.create({ data: { empresaId, clienteId: cliente.id, numero: "CR-B-1", descricao: "Conta a receber da Empresa B", valor: new Prisma.Decimal("1234.56"), dataVencimento: new Date() }, select: { id: true } }),
  );
  const contaPagar = await achar(
    () => prisma.contaPagar.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.contaPagar.create({ data: { empresaId, numero: "CP-B-1", fornecedor: "Fornecedor B", descricao: "Conta a pagar da Empresa B", valorTotal: new Prisma.Decimal("987.65"), saldoRestante: new Prisma.Decimal("987.65"), dataVencimento: new Date() }, select: { id: true } }),
  );
  const pmoc = await achar(
    () => prisma.pmoc.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.pmoc.create({ data: { empresaId, clienteId: cliente.id, unidadeId: unidade.id, nome: "PMOC da Empresa B", dataInicio: new Date(), dataExpiracao: new Date(Date.now() + 365 * 864e5) }, select: { id: true } }),
  );
  const medicao = await achar(
    () => prisma.medicao.findFirst({ where: { empresaId }, select: { id: true, tokenPublico: true } }),
    () => prisma.medicao.create({ data: { empresaId, clienteId: cliente.id, numero: "MED-B-1", tokenPublico: randomUUID() }, select: { id: true, tokenPublico: true } }),
  );
  const nota = await achar(
    () => prisma.notaFiscal.findFirst({ where: { empresaId }, select: { id: true } }),
    () => prisma.notaFiscal.create({ data: { empresaId, clienteId: cliente.id, origem: "AVULSA", ambiente: "HOMOLOGACAO", grupo: randomUUID(), valorServicos: new Prisma.Decimal("100.00"), discriminacao: "Nota da Empresa B", tomadorCpfCnpj: "11444777000161", tomadorNome: "Cliente da Empresa B" }, select: { id: true } }),
  );
  const anexo = await achar(
    () => prisma.osAnexo.findFirst({ where: { ordemServicoId: os.id }, select: { id: true } }),
    () => prisma.osAnexo.create({ data: { ordemServicoId: os.id, nome: "anexo-b.txt", tipo: "text/plain", tamanho: 4, conteudo: "data:text/plain;base64,Qi1CQg==" }, select: { id: true } }),
  );
  return {
    empresaId,
    ids: {
      cliente: cliente.id, unidade: unidade.id, equipamento: equipamento.id, os: os.id, orcamento: orcamento.id, contrato: contrato.id,
      contaReceber: contaReceber.id, contaPagar: contaPagar.id, pmoc: pmoc.id, medicao: medicao.id, nota: nota.id, anexoOs: anexo.id,
    },
    tokens: { orcamento: orcamento.tokenPublico, medicao: medicao.tokenPublico },
  };
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { empresaId: true } });
  if (!gestora?.empresaId) throw new Error(`A demonstração não está no banco (falta ${LOGIN_GESTORA.email}).`);
  const empresaId = gestora.empresaId;
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  // Os pares do catálogo: "só ela" e "tudo menos ela"
  for (const { modulo, acao } of PERMISSOES_TESTADAS) {
    const so = permissoesVazias();
    so[modulo] = { ...(so[modulo] ?? {}), [acao]: true };
    const menos = permissoesTotais();
    menos[modulo] = { ...(menos[modulo] ?? {}), [acao]: false };
    await usuarioComPerfil(empresaId, senha, emailPermissao("so", modulo, acao), `Só ${modulo}.${acao}`, so);
    await usuarioComPerfil(empresaId, senha, emailPermissao("menos", modulo, acao), `Tudo menos ${modulo}.${acao}`, menos);
  }
  await usuarioComPerfil(empresaId, senha, EMAIL_SEM_NADA, "Sem permissão nenhuma", permissoesVazias());
  // O dono do Frivo (cria empresas em /admin/empresas): a suíte da empresa nova começa por ele
  await prisma.usuario.upsert({
    where: { email_empresaId: { email: EMAIL_DONO, empresaId } },
    update: { senha, ativo: true, role: "SUPER_ADMIN" },
    create: { empresaId, nome: "Dono do Frivo (robô)", email: EMAIL_DONO, senha, role: "SUPER_ADMIN" },
  });

  // Portal: um segundo local no cliente do portal (o contato de local não pode vê-lo) e um contato bloqueado
  const contatoLocal = await prisma.contatoCliente.findFirst({ where: { empresaId, papelPortal: "LOCAL", email: { contains: ".robo@" } }, select: { id: true, clienteId: true } });
  if (!contatoLocal) throw new Error("Falta o contato de local do portal: rode antes tests/robo/seed-robo.ts.");
  const dele = await prisma.contatoClienteLocal.findMany({ where: { contatoId: contatoLocal.id }, select: { unidadeId: true } });
  const outroLocal = await prisma.unidade.findFirst({ where: { empresaId, clienteId: contatoLocal.clienteId, id: { notIn: dele.map((l) => l.unidadeId) } }, select: { id: true } })
    ?? await prisma.unidade.create({ data: { empresaId, clienteId: contatoLocal.clienteId, nome: "Local do robô (fora do contato)" }, select: { id: true } });
  const todas = Object.fromEntries(PERMISSOES_PORTAL.map((p) => [p.chave, true]));
  const dadosBloqueado = {
    nome: ROBO_PORTAL_BLOQUEADO.nome, email: ROBO_PORTAL_BLOQUEADO.email, senha, ativo: true, trocarSenha: false, papelPortal: "ADMINISTRADOR",
    permissoes: todas as Prisma.InputJsonValue, acessoConcedidoEm: new Date(), acessoBloqueadoEm: null,
  };
  const bloqueado = await prisma.contatoCliente.findFirst({ where: { empresaId, email: ROBO_PORTAL_BLOQUEADO.email }, select: { id: true } });
  const contatoBloqueado = bloqueado
    ? await prisma.contatoCliente.update({ where: { id: bloqueado.id }, data: { ...dadosBloqueado, clienteId: contatoLocal.clienteId }, select: { id: true } })
    : await prisma.contatoCliente.create({ data: { ...dadosBloqueado, empresaId, clienteId: contatoLocal.clienteId }, select: { id: true } });

  // Empresa A (a demonstração): o primeiro registro de cada tipo, para os usuários "só"/"menos" baterem em registro
  // de verdade (com id falso, a rota que busca antes de conferir devolve 404 e esconde o portão)
  const primeiro = async (f: () => Promise<{ id: string } | null>) => (await f())?.id ?? null;
  const w = { where: { empresaId }, select: { id: true }, orderBy: { criadoEm: "asc" as const } };
  const contatoPortal = await prisma.contatoCliente.findFirst({ where: { empresaId, email: { contains: ".robo@" } }, select: { clienteId: true } });
  const idsA = {
    cliente: contatoPortal?.clienteId ?? null,
    unidade: await primeiro(() => prisma.unidade.findFirst(w)),
    equipamento: await primeiro(() => prisma.equipamento.findFirst(w)),
    os: await primeiro(() => prisma.ordemServico.findFirst(w)),
    orcamento: await primeiro(() => prisma.orcamento.findFirst(w)),
    contrato: await primeiro(() => prisma.contrato.findFirst(w)),
    contaReceber: await primeiro(() => prisma.contaReceber.findFirst(w)),
    contaPagar: await primeiro(() => prisma.contaPagar.findFirst(w)),
    pmoc: await primeiro(() => prisma.pmoc.findFirst(w)),
    medicao: await primeiro(() => prisma.medicao.findFirst(w)),
    nota: await primeiro(() => prisma.notaFiscal.findFirst(w)),
    projeto: await primeiro(() => prisma.projeto.findFirst(w)),
    tecnico: await primeiro(() => prisma.tecnico.findFirst(w)),
    veiculo: await primeiro(() => prisma.veiculo.findFirst(w)),
    usuario: await primeiro(() => prisma.usuario.findFirst({ where: { empresaId, email: LOGIN_GESTORA.email }, select: { id: true } })),
    contaBancaria: await primeiro(() => prisma.contaBancaria.findFirst({ ...w, where: { empresaId, ativo: true } })),
    tecnicoRafael: await primeiro(() => prisma.tecnico.findFirst({ where: { empresaId, email: "rafael@polarclima.exemplo" }, select: { id: true } })),
    // um local do cliente do portal (o fluxo de PMOC cria o equipamento dele ali)
    unidadeDoCliente: await primeiro(() => prisma.unidade.findFirst({ where: { empresaId, clienteId: contatoPortal?.clienteId ?? "" }, select: { id: true }, orderBy: { criadoEm: "asc" } })),
  };
  // Outro cliente da demonstração (o administrador do portal não pode alcançá-lo) e uma atividade que não é do
  // técnico do app (Rafael, o primeiro técnico de campo do seed)
  const outroCliente = await prisma.cliente.findFirst({ where: { empresaId, id: { not: idsA.cliente ?? "" }, ordensServico: { some: {} } }, select: { id: true, nome: true } });
  const rafael = await prisma.tecnico.findFirst({ where: { empresaId, email: "rafael@polarclima.exemplo" }, select: { id: true } });
  const atividadeAlheia = rafael ? await prisma.atividadeOs.findFirst({
    where: { empresaId, tecnicoId: { not: rafael.id }, NOT: { tecnicosEquipe: { some: { tecnicoId: rafael.id } } } },
    select: { id: true, ordemServicoId: true },
  }).catch(() => null) : null;
  // Endereço → módulo (o portão do middleware), para o teste de menu e URL direta
  const pastas = fs.readdirSync(path.join(process.cwd(), "app/(dashboard)"), { withFileTypes: true }).filter((d) => d.isDirectory() && !/^[(@[]/.test(d.name)).map((d) => d.name);
  const rotas = Object.fromEntries(pastas.map((p) => [`/${p}`, moduloDaRota(`/${p}`)]).filter(([, m]) => m));

  const b = await empresaB(senha);
  const saida = path.join(process.cwd(), "tests/robo/saida");
  fs.mkdirSync(saida, { recursive: true });
  // Um documento de cada tipo, para a suíte de PDFs (tests/robo/pdfs.mjs): o que o seed não tiver fica como pulado
  const pmocComLink = await prisma.pmoc.findFirst({ where: { empresaId, tokenPublico: { not: null } }, select: { id: true, tokenPublico: true } });
  const pmocQualquer = await prisma.pmoc.findFirst({ where: { empresaId }, select: { id: true, dataInicio: true }, orderBy: { dataInicio: "asc" } });
  const documentos = {
    atividade: await prisma.atividadeOs.findFirst({ where: { empresaId, status: "CONCLUIDA" }, select: { id: true, tokenRelatorio: true, ordemServicoId: true }, orderBy: { criadoEm: "asc" } }),
    pmoc: pmocQualquer ? { id: pmocQualquer.id, mes: pmocQualquer.dataInicio.toISOString().slice(0, 7) } : null,
    pmocLink: pmocComLink?.tokenPublico ?? null,
    documentoEmitido: await primeiro(() => prisma.documentoEmitido.findFirst(w)),
    admissao: await primeiro(() => prisma.admissao.findFirst(w)),
    // a demonstração guarda só "<nfe/>": sem a NF-e inteira não há DANFE (a tela já avisa); pula
    notaCompra: (await prisma.notaCompra.findMany({ where: { empresaId }, select: { id: true, xml: true }, take: 50 })).find((n) => n.xml.includes("<infNFe"))?.id ?? null,
    contaRecebida: await primeiro(() => prisma.contaReceber.findFirst({ ...w, where: { empresaId, status: "RECEBIDO" } })),
  };
  fs.writeFileSync(path.join(saida, "empresa-b.json"), JSON.stringify({ ...b, outroLocalDoPortal: outroLocal.id, bloqueado: { clienteId: contatoLocal.clienteId, contatoId: contatoBloqueado.id }, empresaA: { empresaId, ids: idsA, outroCliente, atividadeAlheia, documentos } }, null, 2) + "\n");
  fs.writeFileSync(path.join(saida, "catalogo-permissoes.json"), JSON.stringify({ permissoes: PERMISSOES_TESTADAS, rotas, modulos: MODULOS_CATALOGO.filter((m) => MODULOS_COM_GATE.includes(m.id)).map((m) => ({ id: m.id, nome: m.nome, rotas: m.rotas ?? [], dependeDe: m.dependeDe ?? [], padraoDesligado: !!m.padraoDesligado })) }, null, 2) + "\n");
  console.log(`Robô de permissões: ${PERMISSOES_TESTADAS.length} permissões × 2 usuários, 1 sem nada; empresa B com ${Object.keys(b.ids).length} registros.`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
