import { TransferirSaldo } from "@/components/financeiro/transferir-saldo";

/** D-15: a gaveta que transfere o saldo antes de inativar, na lista e na página de cada conta */
export default function ContasFinanceirasLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <TransferirSaldo />
    </>
  );
}
