/** O erro da assinatura do Frivo que vira resposta (mensagem para a pessoa + status HTTP). */
export class ErroAssinatura extends Error {
  /** `campo`: o campo do formulário em que o erro mora (ERRO NO CAMPO). */
  constructor(message: string, public status = 400, public campo?: string) { super(message); }
}
