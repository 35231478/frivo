import { EncerrarConta } from "@/components/financeiro/encerrar-conta";
import { TransferirSaldo } from "@/components/financeiro/transferir-saldo";

/** Na lista e na página de cada conta: a gaveta que transfere o saldo (D-15) e a janela de excluir a conta em uso */
export default function ContasFinanceirasLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <TransferirSaldo />
      <EncerrarConta />
    </>
  );
}
