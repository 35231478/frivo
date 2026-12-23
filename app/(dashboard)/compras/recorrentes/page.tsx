import { redirect } from "next/navigation";

/** Os recorrentes ficam na lista de Compras, na faixa Pedido recorrente. O endereço antigo leva até lá */
export default function RecorrentesPage() {
  redirect("/compras/pedidos?mov=recorrente");
}
