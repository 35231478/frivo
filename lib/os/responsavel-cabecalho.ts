/**
 * QA-45: quem aparece ao lado do ícone de pessoa no cabeçalho da OS.
 * - A OS tem responsável (Editar OS › Responsável): ele.
 * - Não tem: o técnico responsável das atividades (o mesmo "(resp.)" da aba Atividades), primeiro das que ainda
 *   estão abertas; sem atividade aberta, das concluídas. Atividade cancelada não conta.
 * - Nenhum dos dois: "Sem responsável".
 * Os nomes vêm uma vez cada, na ordem das atividades.
 */
type AtividadeDoCabecalho = { status?: string | null; tecnico?: { nome?: string | null } | null };

export type ResponsavelCabecalho =
  | { origem: "OS"; nomes: [string] }
  | { origem: "ATIVIDADE"; nomes: string[] }
  | { origem: "NENHUM"; nomes: [] };

export function responsavelDoCabecalho(os: {
  responsavel?: { nome?: string | null } | null;
  atividades?: AtividadeDoCabecalho[] | null;
}): ResponsavelCabecalho {
  const daOs = os.responsavel?.nome?.trim();
  if (daOs) return { origem: "OS", nomes: [daOs] };
  const validas = (os.atividades ?? []).filter((a) => a.status !== "CANCELADA" && a.tecnico?.nome?.trim());
  const abertas = validas.filter((a) => a.status !== "CONCLUIDA");
  const nomes = [...new Set((abertas.length ? abertas : validas).map((a) => a.tecnico!.nome!.trim()))];
  return nomes.length ? { origem: "ATIVIDADE", nomes } : { origem: "NENHUM", nomes: [] };
}
