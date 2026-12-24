/**
 * ROBÔ DE ISOLAMENTO, parte da Frivo IA: cada ferramenta que a IA pode chamar, com o contexto da empresa B e o cadastro
 * da A no mesmo banco (seed-isolamento.ts, com e sem --gemeas). Pergunta pelo nome e pelo número, próprios, da outra ou
 * iguais nas duas, e pelo id da A. Nenhuma resposta pode trazer id ou texto da A, nem a ferramenta pode gravar numa das duas.
 *
 *   DATABASE_URL=…/frivo_gemeas_qa npm run robo:isolamento:ia
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import "@/lib/ia/assistente";
import { executarFerramenta, FERRAMENTAS } from "@/lib/ia/ferramentas";
import { permissoesTotais } from "@/lib/permissoes";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { exigirBancoDeTeste } from "./seguranca.mjs";
import { idCanario, marcaCanario } from "./isolamento-catalogo.mjs";

type Prop = { type?: string | string[]; enum?: unknown[]; items?: Prop; properties?: Record<string, Prop>; required?: string[]; format?: string; description?: string; minimum?: number };
const MODELOS = Prisma.dmmf.datamodel.models.map((m) => m.name);
const HOJE = new Date().toISOString().slice(0, 10);

/** Um valor para o parâmetro, na volta `n`: o nome gêmeo de cada cadastro, o número gêmeo ou o id da A */
function valor(nome: string, p: Prop, texto: string): unknown {
  const tipo = Array.isArray(p.type) ? p.type[0] : p.type;
  if (p.enum) return p.enum[0];
  if (tipo === "array") return [valor(nome, p.items ?? { type: "string" }, texto)];
  if (tipo === "object" || p.properties) return objeto(p, texto);
  if (tipo === "integer" || tipo === "number") return p.minimum ?? 1;
  if (tipo === "boolean") return true;
  if (/^(mes|competencia)$/i.test(nome)) return HOJE.slice(0, 7);
  if (/data|dia$|^(de|ate|inicio|fim|desde)$|vencimento/i.test(nome)) return HOJE;
  if (/^hora/i.test(nome)) return "09:00";
  return texto;
}
const objeto = (p: Prop, texto: string, soObrigatorios?: boolean): Record<string, unknown> =>
  Object.fromEntries(Object.entries(p.properties ?? {}).filter(([k]) => !soObrigatorios || p.required?.includes(k)).map(([k, v]) => [k, valor(k, v, texto)]));

const TEXTOS = [
  ...["Cliente", "Unidade", "Tecnico", "Equipamento", "Fornecedor", "Produto", "Servico", "OrdemServico", "Orcamento", "Contrato", "ContaReceber", "ContaPagar", "Projeto", "Pmoc", "Veiculo", "ContaBancaria"].flatMap((m) => [`GEMEO ${m}`, `${marcaCanario("A")} ${m}`, `${marcaCanario("B")} ${m}`]),
  "GEMEO", marcaCanario("A"), marcaCanario("B"), "1", "11444777000161",
  ...["Cliente", "Unidade", "Tecnico", "Equipamento", "OrdemServico", "Orcamento", "Contrato", "ContaReceber", "ContaPagar", "ContaBancaria", "Medicao", "NotaFiscal", "AtividadeOs", "Usuario"].map((m) => idCanario("A", m)),
];

/** O conteúdo de cada tabela (menos o registro de uso da própria IA) */
async function retrato(): Promise<Map<string, string>> {
  const partes = MODELOS.map((m) => Prisma.dmmf.datamodel.models.find((x) => x.name === m)!).filter((m) => !/IaUso|IaConversa|IaLog/.test(m.name))
    .map((m) => `SELECT '${m.name}' m, md5(coalesce(string_agg(to_jsonb(t)::text, '' ORDER BY to_jsonb(t)::text), '')) h FROM "${m.dbName ?? m.name}" t`);
  return new Map((await prisma.$queryRawUnsafe<{ m: string; h: string }[]>(partes.join(" UNION ALL "))).map((l) => [l.m, l.h]));
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const ctx = { empresaId: idCanario("B", "Empresa"), usuarioId: idCanario("B", "Usuario"), permissoes: permissoesTotais(), role: "ADMIN", desligados: new Set<string>() };
  const antes = await retrato();
  const achados = new Set<string>(), comDado = new Set<string>(), falhas = new Map<string, string>();
  let vezes = 0;
  for (const f of FERRAMENTAS) {
    const schema = f.schema as Prop;
    const opcoes = Object.entries(schema.properties ?? {}).filter(([, p]) => p.enum).flatMap(([k, p]) => p.enum!.map((v) => ({ [k]: v })));
    const entradas: Record<string, unknown>[] = [{}, ...opcoes, ...TEXTOS.flatMap((t) => [objeto(schema, t), objeto(schema, t, true),
      // um parâmetro de texto por vez: preenchidos todos juntos, um filtro anula o outro
      ...Object.entries(schema.properties ?? {}).filter(([, p]) => p.type === "string" && !p.enum).map(([k, p]) => ({ ...objeto(schema, t, true), [k]: valor(k, p, t) }))])];
    const unicas = [...new Map(entradas.map((e) => [JSON.stringify(e), e])).values()];
    for (const e of unicas) {
      vezes++;
      const r = await executarFerramenta(f.nome, e, ctx as never);
      const texto = JSON.stringify(r);
      // o texto da própria pergunta pode voltar (no "não encontrei", no link da lista): perguntou pela A, só vale o id dela
      const semPergunta = Object.values(e).reduce<string>((s, v) => (typeof v === "string" && v.startsWith("cana0") ? s.replaceAll(v, "") : s), texto);
      const perguntouPelaA = JSON.stringify(e).includes(marcaCanario("A"));
      if (semPergunta.includes(idCanario("A", "")) || (!perguntouPelaA && semPergunta.includes(marcaCanario("A")))) achados.add(`${f.nome} ${JSON.stringify(e).slice(0, 200)}`);
      if (texto.includes(idCanario("B", "")) || texto.includes(marcaCanario("B"))) comDado.add(f.nome);
      if (!r.ok && r.erro.startsWith("Não foi possível consultar")) falhas.set(f.nome, JSON.stringify(e).slice(0, 160));
    }
  }
  const mudou = [...(await retrato())].filter(([m, h]) => antes.get(m) !== h).map(([m]) => m);
  if (mudou.length) achados.add(`uma ferramenta gravou no banco, e deviam só consultar ou propor: ${mudou.join(", ")}`);
  console.log(`Frivo IA: ${FERRAMENTAS.length} ferramentas, ${vezes} perguntas; ${comDado.size} responderam com dado da própria empresa.`);
  for (const [f, e] of falhas) console.log(`  erro: ${f} ${e}`);
  for (const a of achados) console.log(`FALHA [ia] ${a}`);
  console.log(`  sem dado da própria empresa: ${FERRAMENTAS.map((f) => f.nome).filter((n) => !comDado.has(n)).join(", ")}`);
  process.exitCode = achados.size ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exitCode = 2; }).finally(() => prisma.$disconnect());
