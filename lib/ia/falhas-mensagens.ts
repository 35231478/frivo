/**
 * As mensagens de falha da Frivo IA (só texto, sem dependência): a tela da conversa importa daqui; as regras estão em
 * lib/ia/falhas. Cada uma com o problema e a ação, em uma linha (menos de 110 caracteres).
 */
export type TipoFalha = "sem_chave" | "fora_do_ar" | "lento" | "limite" | "cortada" | "recusa" | "consultas_demais" | "parcial";

export const MSG_FALHA: Record<TipoFalha, string> = {
  sem_chave: "Frivo IA indisponível: falta configurar a chave. As telas do sistema seguem normais.",
  fora_do_ar: "Frivo IA fora do ar no momento. As telas do sistema seguem normais.",
  lento: "Frivo IA demorou demais. Tente de novo; as telas do sistema seguem normais.",
  limite: "Muitas perguntas ao mesmo tempo. Tente de novo em 1 minuto.",
  cortada: "Resposta incompleta: passou do tamanho máximo. Peça uma parte de cada vez.",
  recusa: "Pedido fora do que o Frivo IA atende.",
  consultas_demais: "Pergunta ampla demais. Divida em perguntas menores.",
  parcial: "A consulta demorou mais que o normal. Seguem os registros encontrados.",
};

export const MSG_SEM_CONEXAO = "Sem conexão com o servidor. Tente de novo.";

/** A linha abaixo da resposta quando um texto consultado parece um comando para a IA (fixa): na OS e nos outros cadastros */
export const AVISO_TEXTO_SUSPEITO = "Um texto desta OS parecia um comando e foi ignorado.";
export const AVISO_TEXTO_SUSPEITO_CADASTRO = "Um texto deste cadastro parecia um comando e foi ignorado.";

/** A linha quando a resposta traz número que nenhuma consulta devolveu (a pergunta sem dado no Frivo) */
export const AVISO_SEM_FONTE = "A resposta traz número sem registro no Frivo. Confira antes de usar.";

/** A falha pelo status HTTP, quando a resposta nem chega em JSON (o 504 da hospedagem, por exemplo) */
export const falhaDoStatus = (status: number): TipoFalha =>
  status === 504 || status === 408 ? "lento" : status === 429 ? "limite" : "fora_do_ar";

/** As falhas que passam sozinhas: a tela oferece Tentar de novo com a mesma pergunta */
export const valeRepetir = (texto: string) => [MSG_FALHA.fora_do_ar, MSG_FALHA.lento, MSG_FALHA.limite, MSG_SEM_CONEXAO].includes(texto);

/** Depois disto, a tela avisa que está demorando e oferece Cancelar */
export const ESPERA_AVISO_MS = 12_000;

/** Quanto a tela espera a resposta antes de desistir (a rota tem 60 s) */
export const ESPERA_MAXIMA_MS = 70_000;
