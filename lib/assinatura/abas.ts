/** As abas de Configurações › Plano e faturamento (a aba fica na URL: ?aba=historico). */
export const ABAS_PLANO = [
  { id: "resumo", label: "Resumo do plano" },
  { id: "historico", label: "Histórico de pagamento" },
  { id: "faturamento", label: "Dados de faturamento" },
  { id: "backup", label: "Backup da conta" },
] as const;

export type AbaPlano = (typeof ABAS_PLANO)[number]["id"];

export const abaDoPlano = (v: unknown): AbaPlano => ABAS_PLANO.find((a) => a.id === (Array.isArray(v) ? v[0] : v))?.id ?? "resumo";
