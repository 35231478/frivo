/**
 * ROBÔ DE ISOLAMENTO: duas empresas fictícias ("Canário A" e "Canário B") com UM registro em CADA tabela do schema e um
 * usuário de cada perfil (tests/robo/README.md › Isolamento entre empresas).
 *
 * As linhas saem do próprio schema (Prisma.dmmf): tabela nova entra sozinha no teste. Todo id é "cana0<Modelo>" ou
 * "canb0<Modelo>" e todo texto livre leva o nome da empresa ("CANARIO_A"), então qualquer resposta que traga dado da
 * outra empresa se denuncia. As chaves estrangeiras apontam sempre para a linha da MESMA empresa.
 *
 * `--gemeas`: o cadastro das duas é igual ao da outra no que as pessoas digitam (nome, documento, número da OS, código,
 * telefone, e-mail). É o caso real de duas empresas que atendem o mesmo cliente: a busca e o "já existe" por nome ou número
 * não podem achar o da outra. Quem denuncia o vazamento é o id e o resto do texto, que continuam com a marca.
 *
 * Só banco local e de teste. Pode rodar de novo: apaga só as linhas dos canários e recria.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-isolamento.ts
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PRESETS, montarPermissoes, permissoesTotais, permissoesVazias, type Acao, type Permissoes } from "@/lib/permissoes";
import { PERMISSOES_PORTAL } from "@/lib/utils";
import { PRESET_ALMOXARIFE, PRESET_ATENDIMENTO, PRESET_VENDAS } from "@/lib/empresa/padroes";
import { MODULOS_CATALOGO } from "@/lib/modulos/catalogo";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { SENHA_DEMO } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";
import { CANARIOS, PERFIS_CANARIO, PERMISSOES_VENDEDOR, emailCanario, idCanario, marcaCanario } from "./isolamento-catalogo.mjs";

/** Os prontos que não estão em PRESETS (lib/empresa/padroes.ts) */
const PRONTOS: Record<string, Permissoes> = { VENDAS: PRESET_VENDAS, ATENDIMENTO: PRESET_ATENDIMENTO, ALMOXARIFE: PRESET_ALMOXARIFE };

type Campo = (typeof Prisma.dmmf.datamodel.models)[number]["fields"][number];
const MODELOS = Prisma.dmmf.datamodel.models;
const ENUMS = new Map(Prisma.dmmf.datamodel.enums.map((e) => [e.name, e.values.map((v) => v.name)]));
const POR_NOME = new Map(MODELOS.map((m) => [m.name, m]));
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** Id sem @relation: o alvo pelo nome do campo. O que não está aqui (id de serviço de fora, texto) fica vazio. */
function alvoDoNome(campo: string): string | null {
  if (campo === "empresaId") return "Empresa";
  if (/(PorId|^usuarioId|UsuarioId|^solicitanteId|^compradorId)$/.test(campo)) return "Usuario";
  const diretos: Record<string, string> = {
    unidadeId: "Unidade", tipoOsId: "TipoOs", tecnicoId: "Tecnico", colaboradorId: "Tecnico", veiculoId: "Veiculo", categoriaProdutoId: "CategoriaProduto",
    atividadeId: "AtividadeOs", produtoId: "Produto", servicoId: "Servico", ordemServicoId: "OrdemServico", contaPagarId: "ContaPagar", orcamentoId: "Orcamento",
    equipamentoId: "Equipamento", clienteId: "Cliente", setorId: "ConversaSetor", movimentacaoId: "MovimentacaoEstoque", despesaId: "DespesaCampo",
  };
  const m = diretos[campo];
  return m && POR_NOME.has(m) ? m : null;
}

const daqui = (dias: number) => new Date(Date.now() + dias * 864e5);

const GEMEAS = process.argv.includes("--gemeas");
/** Coluna única no Frivo inteiro (sozinha): não dá para ser igual nas duas */
const unicaNoFrivo = (modelo: string, c: Campo) => c.isUnique || POR_NOME.get(modelo)!.uniqueFields.some((u) => u.length === 1 && u[0] === c.name);
/** O que a pessoa digita e se repete de uma empresa para a outra */
const NATURAL = /^(nome|nomeFantasia|razaoSocial|numero|codigo|codigoBarras|sku|patrimonio|placa|cpf|cnpj|cpfCnpj|documento|email|telefone|whatsapp|chamadoNumero|numeroSerie)$/;
/** O login e a empresa continuam distintos: o e-mail de acesso é um só no Frivo */
const DISTINTOS = new Set(["Empresa", "Usuario", "PerfilAcesso", "ContatoCliente"]);

function valor(modelo: string, c: Campo, k: "A" | "B"): unknown {
  if (GEMEAS && c.type === "String" && !c.isList && NATURAL.test(c.name) && !DISTINTOS.has(modelo) && !unicaNoFrivo(modelo, c)) return valorDe(modelo, c, "A", "GEMEO");
  return valorDe(modelo, c, k, marcaCanario(k));
}

function valorDe(modelo: string, c: Campo, k: "A" | "B", marca: string): unknown {
  const n = c.name;
  if (c.kind === "enum") {
    const v = ENUMS.get(c.type)!;
    const padrao = typeof c.default === "string" ? c.default : v[0];
    return c.isList ? [] : padrao;
  }
  if (c.isList) return [];
  switch (c.type) {
    case "Boolean":
      return typeof c.default === "boolean" ? c.default : /^(ativo|ativa|visivel|compartilhad)/i.test(n);
    case "Int": return typeof c.default === "number" ? c.default : 1;
    case "BigInt": return BigInt(1);
    case "Float": return typeof c.default === "number" ? c.default : 1.5;
    case "Decimal": return new Prisma.Decimal(/percent|aliquota|juros|multa/i.test(n) ? "1" : "1234.56");
    case "Bytes": return Buffer.from("canario");
    // Data opcional diz "já aconteceu" (cancelado, inativado, conferido): vazia, para a linha aparecer nas telas
    case "DateTime": return c.isRequired ? (/venc|fim|expira|valid/i.test(n) ? daqui(20) : new Date()) : null;
    case "Json": return c.isRequired ? {} : null;
  }
  if (/^(conteudo|arquivo|dataUrl|imagem|foto|avatar|assinatura|logo|thumb|miniatura|capa)/i.test(n)) return PIXEL;
  // o arquivo fica no banco (conteudo, ou a url com a imagem dentro): sem chave do armazenamento, que aqui está desligado
  if (n === "url" && /Foto/.test(modelo)) return PIXEL;
  if (/pathname|blob|url$|storage|^chave(Arquivo|Miniatura|Capa)/i.test(n)) return null;
  if (/token|hash|segredo|secret|chave/i.test(n)) return `${idCanario(k, modelo)}${n}`.toLowerCase();
  if (/^(mime|tipoArquivo|arquivoTipo|contentType)$/i.test(n) || (n === "tipo" && /Anexo$|Foto$|Imagem$/.test(modelo) && modelo !== "OrcamentoAnexo")) return "image/png";
  if (/cpfCnpj|cnpj/i.test(n)) return k === "A" ? "11444777000161" : "11222333000181";
  if (/^cpf$/i.test(n)) return k === "A" ? "52998224725" : "11144477735";
  if (/email/i.test(n)) return `${modelo}.${k}@canario.exemplo`.toLowerCase();
  if (/^(mes|competencia|faturaMes)$/i.test(n)) return new Date().toISOString().slice(0, 7);
  if (/cor$/i.test(n)) return "#0f766e";
  if (/xml/i.test(n)) return `<x>${marca}</x>`;
  // o texto opcional que dá significado (motivo, erro) fica vazio; nome, descrição e número levam a marca
  if (!c.isRequired && !/nome|descri|titulo|numero|codigo|texto|observ|mensagem|marca|modelo|razao|endereco|contato|tag/i.test(n)) return null;
  return `${marca} ${modelo}`;
}

function linha(modelo: (typeof MODELOS)[number], k: "A" | "B") {
  const dados: Record<string, unknown> = {};
  const fk = new Map<string, string>();
  for (const f of modelo.fields) if (f.relationFromFields?.length) f.relationFromFields.forEach((de, i) => { if (f.relationToFields?.[i] === "id") fk.set(de, f.type); });
  for (const c of modelo.fields) {
    if (c.kind === "object") continue;
    if (c.isId) { dados[c.name] = c.type === "String" ? idCanario(k, modelo.name) : k === "A" ? 990001 : 990002; continue; }
    const alvo = fk.get(c.name) ?? (/Id$/.test(c.name) ? alvoDoNome(c.name) : null);
    if (alvo) {
      // Autorrelação (conta origem, categoria pai, substituída por): sem ela, senão a linha é pai de si mesma
      dados[c.name] = alvo === modelo.name ? null : c.isList ? [idCanario(k, alvo)] : idCanario(k, alvo);
      continue;
    }
    if (/Id$/.test(c.name)) { dados[c.name] = c.isRequired ? `${idCanario(k, modelo.name)}x` : null; continue; }
    dados[c.name] = valor(modelo.name, c, k);
  }
  return dados;
}

/** O que a linha genérica não acerta: o que precisa estar "de pé" para as telas e os links públicos abrirem. */
function ajustes(k: "A" | "B"): Record<string, Record<string, unknown>> {
  const id = (m: string) => idCanario(k, m);
  return {
    Empresa: { nome: `${marcaCanario(k)} Climatização`, cnpj: CANARIOS[k].cnpj, ativo: true },
    Usuario: { nome: `${marcaCanario(k)} Administrador`, email: emailCanario(k, "administrador"), role: "ADMIN", ativo: true, trocarSenha: false, tecnicoId: null, totpSegredo: null, perfilAcessoId: null, sessoesEncerradas: [], sessaoAtiva: null },
    PerfilAcesso: { tipo: "PERSONALIZADO", permissoes: permissoesVazias(), ativo: true },
    Cliente: { portalAtivo: true, ativo: true, tipoPessoa: "JURIDICA" },
    ContatoCliente: { email: `portal.${k.toLowerCase()}@canario.exemplo`, ativo: true, trocarSenha: false, papelPortal: "ADMINISTRADOR", permissoes: Object.fromEntries(PERMISSOES_PORTAL.map((p) => [p.chave, true])), acessoConcedidoEm: new Date(), convidadoPorContatoId: null },
    ContaPagar: { recorrenciaId: null, dataVencimento: daqui(5) },
    Orcamento: { iaArquivoId: null },
    MovimentacaoEstoque: { localId: null, refId: id("OrdemServico") },
    EmpresaModulo: { modulo: "estoque", ativo: true },
  };
}

/** O tamanho de cada coluna, do próprio banco: o texto e o número da linha genérica são cortados para caber. */
async function limites() {
  const cols = await prisma.$queryRaw<{ t: string; c: string; n: number | null; p: number | null; s: number | null }[]>`
    SELECT table_name t, column_name c, character_maximum_length::int n, numeric_precision::int p, numeric_scale::int s
    FROM information_schema.columns WHERE table_schema = current_schema()`;
  return new Map(cols.map((c) => [`${c.t}.${c.c}`, c]));
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const senha = await bcrypt.hash(SENHA_DEMO, 10);
  const falhas: string[] = [];
  const tamanho = await limites();
  const ok: Record<string, string[]> = { A: [], B: [] };

  await prisma.$transaction(async (tx) => {
    // Sem a ordem das chaves estrangeiras (há ciclos): elas são conferidas no fim, na contagem de órfãos do robô
    await tx.$executeRawUnsafe("SET LOCAL session_replication_role = replica");
    // Tudo dos canários sai: pelo id e pelo que o robô tenha criado dentro das duas empresas
    for (const m of MODELOS) {
      const tabela = m.dbName ?? m.name;
      const id = m.fields.find((f) => f.isId && f.type === "String");
      const emp = m.fields.find((f) => f.name === "empresaId");
      const col = (f: Campo) => (f as { dbName?: string }).dbName ?? f.name;
      if (id) await tx.$executeRawUnsafe(`DELETE FROM "${tabela}" WHERE "${col(id)}" LIKE 'cana0%' OR "${col(id)}" LIKE 'canb0%'`);
      // tabela de ligação, sem id próprio: sai pelas pontas
      if (!id) for (const f of m.fields) if (f.type === "String" && !f.isList && /Id$/.test(f.name)) await tx.$executeRawUnsafe(`DELETE FROM "${tabela}" WHERE "${col(f)}" LIKE 'cana0%' OR "${col(f)}" LIKE 'canb0%'`);
      if (emp) await tx.$executeRawUnsafe(`DELETE FROM "${tabela}" WHERE "${col(emp)}" IN ('${idCanario("A", "Empresa")}', '${idCanario("B", "Empresa")}')`);
    }
    for (const k of ["A", "B"] as const) {
      const mais = ajustes(k);
      for (const m of MODELOS) {
        const data = { ...linha(m, k), ...(mais[m.name] ?? {}) };
        if ("senha" in data) data.senha = senha;
        for (const c of m.fields) if (c.type === "Json" && data[c.name] === null) delete data[c.name];
        for (const c of m.fields) {
          const lim = tamanho.get(`${m.dbName ?? m.name}.${(c as { dbName?: string }).dbName ?? c.name}`);
          const v = data[c.name];
          if (lim?.n && typeof v === "string" && v.length > lim.n) data[c.name] = lim.n >= 11 ? v.replace("CANARIO_", "").slice(0, lim.n) : "1".repeat(Math.min(lim.n, 2));
          if (lim?.p && v instanceof Prisma.Decimal && lim.p - (lim.s ?? 0) < 4) data[c.name] = new Prisma.Decimal(1);
          if (v === null && c.isRequired) data[c.name] = "";
        }
        for (const c of Object.keys(data)) if (!m.fields.some((f) => f.name === c)) delete data[c];
        const d = (tx as unknown as Record<string, { createMany: (a: unknown) => Promise<unknown> }>)[m.name[0].toLowerCase() + m.name.slice(1)];
        await tx.$executeRawUnsafe("SAVEPOINT linha");
        try {
          await d.createMany({ data: [data] });
          ok[k].push(m.name);
        } catch (e) {
          await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT linha");
          falhas.push(`${k} ${m.name}: ${String((e as Error).message).split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200)}`);
        }
      }
      const empresaId = idCanario(k, "Empresa");
      // Todos os módulos ligados: o teste é de permissão e de empresa, não de módulo desligado
      await tx.empresaModulo.deleteMany({ where: { empresaId } });
      await tx.empresaModulo.createMany({ data: MODULOS_CATALOGO.map((m) => ({ empresaId, modulo: m.id, ativo: true })) });
      for (const p of PERFIS_CANARIO) {
        if (p.id === "administrador") continue;
        const permissoes: Permissoes = PRONTOS[p.preset] ?? (p.preset === "NADA" ? permissoesVazias() : p.preset === "TUDO" ? permissoesTotais() : p.preset === "VENDEDOR" ? montarPermissoes(PERMISSOES_VENDEDOR as Record<string, Acao[]>) : PRESETS[p.preset]);
        const perfilId = `can${k.toLowerCase()}0Perfil${p.id}`;
        await tx.perfilAcesso.create({ data: { id: perfilId, empresaId, nome: `${marcaCanario(k)} ${p.nome}`, tipo: (p.preset in PRESETS ? p.preset : "PERSONALIZADO") as "PERSONALIZADO", permissoes: permissoes as unknown as Prisma.InputJsonValue, cor: "#0f766e" } });
        await tx.usuario.create({ data: { id: `can${k.toLowerCase()}0Usuario${p.id}`, empresaId, nome: `${marcaCanario(k)} ${p.nome}`, email: emailCanario(k, p.id), senha, role: p.id === "tecnico" ? "TECNICO" : "OPERADOR", perfilAcessoId: perfilId } });
      }
      // O técnico do app é a ficha de colaborador da empresa
      await tx.tecnico.updateMany({ where: { id: idCanario(k, "Tecnico") }, data: { email: emailCanario(k, "tecnico") } });
    }
  }, { timeout: 120_000 });

  const saida = path.join(process.cwd(), "tests/robo/saida");
  fs.mkdirSync(saida, { recursive: true });
  fs.writeFileSync(path.join(saida, "canarios.json"), JSON.stringify({ modelos: ok, falhas }, null, 1));
  console.log(`${GEMEAS ? "Gêmeas (mesmos nomes e números). " : ""}Canários: ${ok.A.length} tabelas na A, ${ok.B.length} na B, de ${MODELOS.length}.`);
  for (const f of falhas) console.log("  sem linha:", f);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
