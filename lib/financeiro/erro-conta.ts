/** Recusa de regra com o status HTTP certo (409 = estado da conta; 400 = dado enviado) */
export class ErroConta extends Error {
  /** `extra`: o que a tela precisa além da mensagem (ex.: `codigo: "CONCILIADO"` e as linhas do banco ligadas) */
  constructor(public status: number, mensagem: string, public extra?: Record<string, unknown>) { super(mensagem); }
}

/** O corpo JSON de um ErroConta nas rotas: `{ erro, ...extra }` */
export const corpoErroConta = (e: ErroConta) => ({ erro: e.message, ...(e.extra ?? {}) });
