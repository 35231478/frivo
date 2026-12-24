import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { listarContagens, pessoasQueContam } from "@/lib/estoque/contagem-server";
import { ABAS_INVENTARIO, daAbaInventario, ehAbaInventario, type AbaInventario } from "@/lib/estoque/contagem";
import { ListaInventarios } from "@/components/estoque/contagem/lista-inventarios";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Inventários" };
export const dynamic = "force-dynamic";

/**
 * Estoque › Inventários (padrão Conta Azul): quem aprova contagem vê todos e cria; quem conta vê só os dele e entra para
 * contar. Rota de quem tem "Estoque › Contar" ou "Aprovar contagem" (sem exigir Visualizar: o middleware deixa passar e a
 * página confere). Também abre no app do técnico (lib/tecnico/modo › LIBERADAS).
 */
export default async function InventariosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  const ator = { empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes as Permissoes };
  const gestor = pode(u.permissoes, "estoque", "aprovarContagem", u.role);
  if (!gestor && !pode(u.permissoes, "estoque", "contar", u.role)) redirect("/sem-permissao");
  const sp = await searchParams;
  // O endereço de antes do botão Novo inventário
  if (sp.nova === "1" && gestor) redirect("/estoque/contagens/nova");
  const periodo = lerPeriodo(sp, new Date(), { permitirTodos: true, padrao: "todos" });
  const aba = ehAbaInventario(sp.aba) ? sp.aba : "todos", q = (sp.q ?? "").trim().slice(0, 100);
  const [todos, pessoas] = await Promise.all([listarContagens(ator, { q, criadoEm: { gte: periodo.gte, lt: periodo.lt } }), gestor ? pessoasQueContam(u.empresaId) : []]);
  const contagem = Object.fromEntries(ABAS_INVENTARIO.map((a) => [a.id, todos.filter((c) => daAbaInventario(a.id, c.situacao)).length])) as Record<AbaInventario, number>;
  const daAba = todos.filter((c) => daAbaInventario(aba, c.situacao));
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, daAba.length);
  const voltar = emModoTecnico(u) ? "/tecnico?ver=perfil" : null;
  return (
    <ListaInventarios
      linhas={daAba.slice((pagina - 1) * porPagina, pagina * porPagina).map((c) => ({ ...c, concluidoEm: c.aprovadaEm }))}
      contagem={contagem} aba={aba} total={daAba.length} pagina={pagina} porPagina={porPagina} periodo={periodoTela(periodo)} q={q} gestor={gestor} pessoas={pessoas}
      voltar={voltar && <Link href={voltar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar</Link>}
    />
  );
}
