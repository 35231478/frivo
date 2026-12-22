// globalSetup do vitest: gera UMA vez por rodada o SQL do schema que os testes com Postgres aplicam
// (tests/unit/helpers/schema-rapido.ts). Sem ele (ou se falhar), cada teste segue com o `prisma db push` de verdade.
import { gerarSqlDoSchema } from "./schema-rapido";

export default function setup() {
  if (process.env.FRIVO_SCHEMA_RAPIDO === "0") return;
  const sql = gerarSqlDoSchema();
  if (!sql) console.warn("[schema rápido] não gerei o SQL do schema: os testes usam o prisma db push de verdade");
}
