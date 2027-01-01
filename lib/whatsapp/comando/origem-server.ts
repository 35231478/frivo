/** A confirmação em andamento veio do link que o WhatsApp mandou (o histórico do registro diz por onde o pedido entrou) */
import { AsyncLocalStorage } from "node:async_hooks";

const link = new AsyncLocalStorage<true>();
export const confirmandoPorLink = (): boolean => link.getStore() === true;
export const porLink = <T>(fn: () => Promise<T>): Promise<T> => link.run(true, fn);
