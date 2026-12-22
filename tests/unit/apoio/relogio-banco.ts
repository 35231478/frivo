/**
 * O relógio simulado também no banco de teste: criado_em, atualizado_em e enviado_em são preenchidos pelo Prisma e pelo
 * PostgreSQL com a hora de verdade, mesmo com `vi.setSystemTime`. Depois de instalado, `relogio(iso)` muda os dois.
 */
import { vi } from "vitest";

export async function instalarRelogio(prisma: any, schema: string): Promise<(iso: string) => Promise<void>> {
  await prisma.$executeRawUnsafe(`CREATE TABLE relogio (agora timestamp)`);
  await prisma.$executeRawUnsafe(`INSERT INTO relogio VALUES (now())`);
  await prisma.$executeRawUnsafe(`CREATE FUNCTION no_relogio() RETURNS trigger AS $f$
    DECLARE h timestamp := (SELECT agora FROM "${schema}".relogio); j jsonb := '{}';
    BEGIN
      IF TG_OP = 'INSERT' AND to_jsonb(NEW) ? 'criado_em' THEN j := j || jsonb_build_object('criado_em', h); END IF;
      IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'email_logs' THEN j := j || jsonb_build_object('enviado_em', h); END IF;
      IF to_jsonb(NEW) ? 'atualizado_em' THEN j := j || jsonb_build_object('atualizado_em', h); END IF;
      RETURN jsonb_populate_record(NEW, j);
    END $f$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe(`DO $d$ DECLARE t text; BEGIN
    FOR t IN SELECT DISTINCT c.table_name FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema, table_name)
      WHERE c.table_schema = '${schema}' AND b.table_type = 'BASE TABLE' AND c.column_name IN ('criado_em', 'atualizado_em', 'enviado_em')
    LOOP EXECUTE format('CREATE TRIGGER relogio_teste BEFORE INSERT OR UPDATE ON "${schema}".%I FOR EACH ROW EXECUTE FUNCTION "${schema}".no_relogio()', t); END LOOP; END $d$`);
  vi.useFakeTimers({ toFake: ["Date"] });
  return async (iso) => {
    vi.setSystemTime(new Date(iso));
    await prisma.$executeRawUnsafe(`UPDATE relogio SET agora = '${new Date(iso).toISOString().replace("Z", "")}'::timestamp`);
  };
}
