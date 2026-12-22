/**
 * ROBÔ DO APP DO GESTOR — volume realista na empresa de demonstração (docs/varredura/app-gestor-mapa.md).
 *
 * Roda DEPOIS do seed da demonstração e do robo:seed, no mesmo banco local, e acrescenta 200 registros por lista,
 * copiados de um registro que a demonstração já tem (assim valem as mesmas regras de preenchimento):
 *  - clientes, fornecedores, equipamentos, OS, orçamentos, contas a receber e contas a pagar;
 *  - nomes longos (com acentos), valores altos (até R$ 9.876.543,21) e metade das contas vencida.
 *
 * Tudo leva o marcador "Volume QA" no nome ou na descrição. Rodar de novo apaga o volume anterior e grava outro.
 * Fica fora do robo:seed: a varredura do PR mede tempo e quantidade com a demonstração enxuta.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:volume
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const QTD = 200;
const MARCA = "Volume QA";
const NOMES = [
  "Condomínio Residencial Jardim das Acácias e Ipês Floridos — Torre Norte",
  "Hospital Regional São João Batista de Atendimento Integrado à Saúde",
  "Associação Beneficente dos Funcionários Públicos Estaduais de Goiás",
  "Supermercados Irmãos Gonçalves & Filhos Comércio de Alimentos Ltda",
  "Escola Técnica Estadual Professor Antônio Conceição de Araújo",
];
const DIA = 86_400_000;

type Modelo = { name: string; fields: { name: string; kind: string; type: string; isId: boolean; isUpdatedAt?: boolean; isList: boolean }[] };
const modelos = Prisma.dmmf.datamodel.models as unknown as Modelo[];

/** Copia só as colunas do registro modelo, sem id e sem as colunas Json nulas (createMany não aceita null nelas). */
function copiar(nomeModelo: string, base: Record<string, unknown>, tirar: string[]) {
  const m = modelos.find((x) => x.name === nomeModelo)!;
  const out: Record<string, unknown> = {};
  for (const f of m.fields) {
    if (f.kind === "object" || f.isId || f.isUpdatedAt || tirar.includes(f.name)) continue;
    const v = base[f.name];
    if (v === undefined) continue;
    if (v === null && f.type === "Json") continue;
    out[f.name] = v;
  }
  return out;
}

/** CNPJ válido (dígitos conferidos) e único por rodada: raiz 9 + sufixo da rodada + índice. */
function cnpj(raiz: number, i: number) {
  const n = (String(raiz).padStart(4, "0") + String(i).padStart(4, "0") + "0001").split("").map(Number);
  const dv = (b: number[]) => { const p = b.length === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; const r = b.reduce((s, d, k) => s + d * p[k], 0) % 11; return r < 2 ? 0 : 11 - r; };
  n.push(dv(n)); n.push(dv(n));
  const d = n.join("");
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}
/** createMany com as colunas copiadas do modelo (o tipo de cada coluna vem do próprio registro copiado). */
const comoLista = <T,>(xs: Record<string, unknown>[]) => xs as unknown as T[];
function nome(i: number) { return `${NOMES[i % NOMES.length]} ${String(i + 1).padStart(3, "0")} (${MARCA})`; }
function valor(i: number) { return new Prisma.Decimal(i % 10 === 0 ? 9_876_543.21 : 1_234.56 * ((i % 37) + 1)); }
function vencimento(i: number) { return new Date(Date.now() + (i % 2 === 0 ? -1 : 1) * ((i % 90) + 1) * DIA); }

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const g = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!g?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const empresaId = g.empresaId;
  const marca = { contains: MARCA };

  // apaga o volume anterior (só o que tem o marcador)
  await prisma.despesaCampo.deleteMany({ where: { empresaId, descricao: marca } });
  await prisma.contaReceber.deleteMany({ where: { empresaId, descricao: marca } });
  await prisma.contaPagar.deleteMany({ where: { empresaId, descricao: marca } });
  await prisma.orcamento.deleteMany({ where: { empresaId, nome: marca } });
  await prisma.ordemServico.deleteMany({ where: { empresaId, descricao: marca } });
  await prisma.equipamento.deleteMany({ where: { empresaId, nome: marca } });
  await prisma.fornecedor.deleteMany({ where: { empresaId, nome: marca } });
  await prisma.cliente.deleteMany({ where: { empresaId, nome: marca } });

  const sufixo = Date.now().toString(36).slice(-4).toUpperCase();
  const raiz = 9000 + (Date.now() % 1000);
  const cli = await prisma.cliente.findFirstOrThrow({ where: { empresaId, ativo: true }, orderBy: { criadoEm: "asc" } });
  await prisma.cliente.createMany({
    data: comoLista<Prisma.ClienteCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({ ...copiar("Cliente", cli, ["cpfCnpj", "email"]), nome: nome(i), cpfCnpj: cnpj(raiz, i) }))),
  });
  const clientes = await prisma.cliente.findMany({ where: { empresaId, nome: marca }, select: { id: true }, orderBy: { nome: "asc" } });

  // a demonstração não tem fornecedor: só o obrigatório
  await prisma.fornecedor.createMany({
    data: Array.from({ length: QTD }, (_, i) => ({ empresaId, nome: nome(i), documento: cnpj(raiz + 1, i) })),
  });

  const eq = await prisma.equipamento.findFirst({ where: { empresaId } });
  if (eq) {
    await prisma.equipamento.createMany({
      data: comoLista<Prisma.EquipamentoCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({ ...copiar("Equipamento", eq, []), nome: `Split Hi-Wall 24.000 BTU/h Sala ${i + 1} — bloco administrativo (${MARCA})` }))),
    }).catch((e) => console.warn("Equipamentos ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  const os = await prisma.ordemServico.findFirst({ where: { empresaId, orcamentoOrigemId: null } });
  if (os) {
    await prisma.ordemServico.createMany({
      data: comoLista<Prisma.OrdemServicoCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({
        ...copiar("OrdemServico", os, ["orcamentoOrigemId", "contratoId", "pmocId"]),
        numero: `VQA-${sufixo}-${String(i + 1).padStart(3, "0")}`,
        descricao: `Manutenção corretiva com troca de capacitor e limpeza completa de evaporadora e condensadora (${MARCA})`,
        clienteId: clientes[i % clientes.length].id, unidadeId: null,
      }))),
    }).catch((e) => console.warn("OS ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  const orc = await prisma.orcamento.findFirst({ where: { empresaId } });
  if (orc) {
    await prisma.orcamento.createMany({
      data: comoLista<Prisma.OrcamentoCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({
        ...copiar("Orcamento", orc, ["tokenPublico", "ordemServicoId", "contratoId"]),
        codigo: `VQA-${sufixo}-${String(i + 1).padStart(3, "0")}`,
        tokenPublico: `volume-qa-${sufixo}-${i}`,
        nome: `Instalação de 4 splits 24.000 BTU/h com infraestrutura elétrica e dreno — ${nome(i)}`,
        clienteId: clientes[i % clientes.length].id, unidadeId: null,
        // os 10 primeiros ficam Enviados e no prazo (para o "Cliente aprovou" no celular); o resto, como o modelo
        ...(i < 10 && { status: "ENVIADO" as const, enviadoEm: new Date(Date.now() - (i + 1) * DIA), validadeEm: new Date(Date.now() + 30 * DIA) }),
      }))),
    }).catch((e) => console.warn("Orçamentos ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  const cr = await prisma.contaReceber.findFirst({ where: { empresaId, contratoId: null, recorrenciaId: null } });
  if (cr) {
    await prisma.contaReceber.createMany({
      data: comoLista<Prisma.ContaReceberCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({
        ...copiar("ContaReceber", cr, ["contratoId", "recorrenciaId", "refAno", "refMes", "recorrenciaNumero", "faturaId", "ordemServicoId", "orcamentoId"]),
        numero: `VQA-${sufixo}-R${i + 1}`,
        descricao: `Parcela ${(i % 12) + 1}/12 — ${nome(i)}`,
        clienteId: clientes[i % clientes.length].id,
        // nada recebido ainda (o modelo pode ter uma baixa parcial: não vem junto)
        valor: valor(i), valorRecebido: 0, dataRecebimento: null, dataVencimento: vencimento(i), status: "A_RECEBER",
      }))),
    }).catch((e) => console.warn("Contas a receber ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  const cp = await prisma.contaPagar.findFirst({ where: { empresaId, recorrenciaId: null } });
  if (cp) {
    await prisma.contaPagar.createMany({
      data: comoLista<Prisma.ContaPagarCreateManyInput>(Array.from({ length: QTD }, (_, i) => ({
        ...copiar("ContaPagar", cp, ["recorrenciaId", "refAno", "refMes", "recorrenciaNumero"]),
        numero: cp.numero == null ? null : `VQA-${sufixo}-${i + 1}`,
        descricao: `Compra de materiais e peças de reposição — ${nome(i)}`,
        valorTotal: valor(i), valorPago: new Prisma.Decimal(0), saldoRestante: valor(i), dataVencimento: vencimento(i), status: "PENDENTE",
      }))),
    }).catch((e) => console.warn("Contas a pagar ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  // despesas de campo PENDENTES (aprovar e recusar no celular): do primeiro colaborador ativo, numa OS agendada
  // (lançadas pela gestora, como o escritório lança pelo colaborador)
  const tec = await prisma.tecnico.findFirst({ where: { empresaId, ativo: true }, select: { id: true }, orderBy: { nome: "asc" } });
  const osAg = await prisma.ordemServico.findFirst({ where: { empresaId, status: "AGENDADA" }, select: { id: true } });
  if (tec) {
    const cats = ["COMBUSTIVEL", "PEDAGIO", "ALIMENTACAO", "ESTACIONAMENTO", "MATERIAL"];
    await prisma.despesaCampo.createMany({
      data: Array.from({ length: 6 }, (_, i) => ({
        empresaId, tecnicoId: tec.id, usuarioId: g.id, ordemServicoId: osAg?.id ?? null,
        categoria: cats[i % cats.length], valor: new Prisma.Decimal(i === 0 ? 4875.9 : 38 + i * 17.35),
        data: new Date(Date.now() - i * DIA), descricao: `Gasto no atendimento — ${MARCA} ${i + 1}`,
        pagamento: i % 2 ? "EMPRESA" : "PROPRIO", pagamentoMeio: i % 2 ? "CARTAO" : null,
        status: "PENDENTE", lancadaEm: new Date(Date.now() - i * DIA), clientId: `vqa-${sufixo}-${i}`,
      })),
    }).catch((e) => console.warn("Despesas de campo ficaram de fora:", (e as Error).message.split("\n").pop()));
  }

  const contar = async () => ({
    clientes: await prisma.cliente.count({ where: { empresaId, nome: marca } }),
    fornecedores: await prisma.fornecedor.count({ where: { empresaId, nome: marca } }),
    equipamentos: await prisma.equipamento.count({ where: { empresaId, nome: marca } }),
    os: await prisma.ordemServico.count({ where: { empresaId, descricao: marca } }),
    orcamentos: await prisma.orcamento.count({ where: { empresaId, nome: marca } }),
    receber: await prisma.contaReceber.count({ where: { empresaId, descricao: marca } }),
    pagar: await prisma.contaPagar.count({ where: { empresaId, descricao: marca } }),
    despesas: await prisma.despesaCampo.count({ where: { empresaId, descricao: marca } }),
  });
  console.log("Volume QA:", JSON.stringify(await contar()));
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
