/** O erro da assinatura do Frivo que vira resposta (mensagem para a pessoa + status HTTP). */
export class ErroAssinatura extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
