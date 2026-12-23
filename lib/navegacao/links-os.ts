/**
 * Links para a lista de OS que abrem o mesmo recorte do número ao lado (varredura 16/12, IN-03 e IN-04).
 * O nº de OS do cliente e o "OS abertas" do Painel contam desde sempre, então o link leva `periodo=todos` (sem ele,
 * a lista abre só com as criadas nos últimos 3 meses, lib/listas/filtros › periodoOrdens). "Em aberto" são os status
 * que ainda pedem algo (OS_EM_ABERTO): os mesmos que o Painel conta (tudo menos concluída e cancelada).
 */
import { OS_EM_ABERTO } from "@/lib/whatsapp/cliente";

const STATUS_EM_ABERTO = OS_EM_ABERTO.join(",");

/** "OS abertas" do Painel: todos os status em aberto, de qualquer data */
export const HREF_OS_ABERTAS = `/ordens?status=${STATUS_EM_ABERTO}&periodo=todos`;

/** As OS do cliente, de qualquer data; `abertas`: só as em aberto (o "OS em aberto" da visualização rápida) */
export function hrefOsDoCliente(clienteId: string, { abertas = false }: { abertas?: boolean } = {}) {
  return `/ordens?clienteId=${encodeURIComponent(clienteId)}${abertas ? `&status=${STATUS_EM_ABERTO}` : ""}&periodo=todos`;
}
