import { Suspense } from "react";
import EquipamentosPage from "../../page";
import { ehIdDeEquipamento } from "@/lib/equipamento/painel";

/**
 * Equipamento aberto por um link (o QR Code, por exemplo): a ficha vem num painel (children) e, por baixo dele, a lista
 * de equipamentos sem filtros, que carrega depois da ficha e não recebe clique nem foco. O X do painel leva à lista.
 */
export default async function ListaSobEquipamento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehIdDeEquipamento(id)) return null;
  return (
    <div inert aria-hidden data-lista-sob-equipamento>
      <Suspense fallback={null}>
        <EquipamentosPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
