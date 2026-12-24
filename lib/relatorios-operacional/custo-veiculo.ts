/** RELATÓRIOS DO OPERACIONAL › VEÍCULOS: os grupos do custo por veículo (a tela, a planilha e ./veiculos-custo-server) */
export const GRUPOS_CUSTO_VEICULO = ["combustivel", "pedagio", "manutencao", "documentos"] as const;
export type GrupoCustoVeiculo = (typeof GRUPOS_CUSTO_VEICULO)[number];
export const ROTULO_CUSTO_VEICULO: Record<GrupoCustoVeiculo, string> = { combustivel: "Combustível", pedagio: "Pedágio e estacionamento", manutencao: "Manutenção", documentos: "Documentos e multas" };
/** O recorte e o nome das despesas que não têm veículo */
export const SEM_VEICULO = "sem";
export const ROTULO_SEM_VEICULO = "Sem veículo";
