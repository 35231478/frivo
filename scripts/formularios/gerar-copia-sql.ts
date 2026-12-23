/**
 * Gera prisma/sql/2027-07-01_formularios_copia/2-copia.sql a partir de lib/formularios/copia-sql.ts (o mesmo SQL que o
 * código usa para espelhar as gravações). Mantém o cabeçalho do arquivo; troca só o corpo BEGIN ... COMMIT.
 *   npx tsx scripts/formularios/gerar-copia-sql.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { copiaCompleta } from "../../lib/formularios/copia-sql";

const arquivo = path.join(__dirname, "../../prisma/sql/2027-07-01_formularios_copia/2-copia.sql");
const atual = readFileSync(arquivo, "utf8");
writeFileSync(arquivo, atual.slice(0, atual.indexOf("BEGIN;")) + copiaCompleta() + "\n");
console.log("ok:", arquivo);
