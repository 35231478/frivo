/**
 * O que, RECUSADO, não trava o resto da atividade — a mesma regra no aparelho (a fila) e no servidor (o lote): a
 * leitura de QR (C13: equipamento de outro cliente) e a MENSAGEM do chat (ex.: a OS não é mais do técnico). Recusadas,
 * elas não podem segurar o checklist, as fotos e a conclusão do serviço, nem as outras mensagens. Também a correção e a
 * exclusão da despesa (D7, recusadas quando o escritório já decidiu): a despesa não é o serviço.
 */
// Varredura do chat: também a correção do equipamento da FOTO DO CHAT (ex.: o escritório tirou o equipamento da OS) —
// recusada, ela não pode segurar o serviço (hotfix-chat-2 §3)
/**
 * Varredura do chat — e o que NÃO ESPERA a atividade travada: a mensagem do chat. Uma recusa do serviço (ex.: concluir
 * sem o resumo) segurava a mensagem com OS escrita depois, para sempre em "Enviando…" (com sinal), sem dizer por quê; a
 * mensagem não depende do serviço. A mesma regra no aparelho e no servidor.
 */
export const NAO_ESPERAM: ReadonlySet<string> = new Set(["comentario"]);
// B5 (auditoria 05/12): o LANÇAMENTO da despesa também — recusado (ex.: o escritório desligou despesas ou passou a exigir
// a foto enquanto o técnico estava sem sinal), ele segurava o "Concluir" da OS e, fora de OS, as despesas seguintes
export const NAO_TRAVAM: ReadonlySet<string> = new Set(["scan", "comentario", "fotoChatEquipamento", "despesa", "despesaEditar", "despesaExcluir"]);

/**
 * Decisão D3 (varredura do chat) — o que NÃO marca o início de uma atividade agendada: "A caminho" e "Cheguei" (como
 * antes) e o chat (a mensagem e o equipamento da foto do chat). Avisar "chego às 14h" não é começar o serviço: antes, o
 * horário de início ficava errado.
 */
export const NAO_INICIAM: ReadonlySet<string> = new Set(["avisoCliente", "comentario", "fotoChatEquipamento"]);
export const iniciaAtividade = (ops: readonly { tipo: string }[]) => ops.some((o) => !NAO_INICIAM.has(o.tipo));
