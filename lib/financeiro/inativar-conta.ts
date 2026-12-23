import { formatarMoeda } from "@/lib/utils";

/**
 * D-15 (aprovada pelo Edione): a conta financeira com saldo não se inativa. Antes, o saldo sumia calado do "Saldo de
 * todas as contas", do painel, do fluxo e do extrato. Agora a confirmação mostra o saldo e pede a transferência antes
 * (no cartão, o pagamento da fatura). O servidor confere igual (lib/financeiro/inativar-conta-server.ts).
 */
export const temSaldo = (saldo: number) => Math.round(saldo * 100) !== 0;

export function msgSaldoAoInativar(saldo: number, tipo?: string | null): string {
  return tipo === "CARTAO_CREDITO"
    ? `O cartão tem saldo de ${formatarMoeda(saldo)}. Pague a fatura antes de inativar.`
    : `A conta tem saldo de ${formatarMoeda(saldo)}. Transfira o saldo para outra conta antes de inativar.`;
}

export const msgInativarSemSaldo = (nome: string) =>
  `Saldo atual: ${formatarMoeda(0)}. “${nome}” sai das listas e dos saldos. A conta pode ser reativada depois.`;

/** O pedido da tela para abrir a transferência do saldo (components/financeiro/transferir-saldo.tsx) */
export const EVENTO_TRANSFERIR_SALDO = "frivo:transferir-saldo";
export interface PedidoTransferirSaldo { contaId: string; nome: string; saldo: number }
export function pedirTransferenciaDoSaldo(p: PedidoTransferirSaldo) {
  window.dispatchEvent(new CustomEvent<PedidoTransferirSaldo>(EVENTO_TRANSFERIR_SALDO, { detail: p }));
}

/** A transferência que zera o saldo: positivo sai desta conta; negativo entra nela */
export function transferenciaQueZera(p: PedidoTransferirSaldo) {
  const descricao = `Saldo de ${p.nome} antes de inativar`.slice(0, 200);
  return p.saldo > 0
    ? { contaOrigemId: p.contaId, contaDestinoId: "", valor: Math.round(p.saldo * 100) / 100, descricao }
    : { contaOrigemId: "", contaDestinoId: p.contaId, valor: Math.round(-p.saldo * 100) / 100, descricao };
}
