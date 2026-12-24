import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { carregarAtividadesDoDia } from "@/lib/atividades/dia-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { hojeBR } from "@/lib/periodo";
import { AtividadesDoDiaClient } from "@/components/atividades/atividades-do-dia-client";

export const metadata: Metadata = { title: "Atividades do dia" };

type SP = Record<string, string | string[] | undefined>;

/**
 * Operações › Atividades do dia, como no Field: as visitas de um dia, uma embaixo da outra, com os filtros, a seleção e
 * a OS por cima da lista. OS › Visualizar, com o "Ver só os próprios".
 */
export default async function AtividadesDoDiaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const hoje = hojeBR();
  const dia = lerDia(typeof sp.dia === "string" ? sp.dia : null) ?? hoje;
  const [d, agenda] = await Promise.all([carregarAtividadesDoDia(u.empresaId, sp, dia, new Date(), u), temModulo(u.empresaId, "calendario")]);
  return <AtividadesDoDiaClient {...d} dia={dia} hoje={hoje} verAgenda={agenda && pode(u.permissoes, "calendario", "visualizar", u.role)} />;
}
