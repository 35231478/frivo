/**
 * Atrasa no banco a primeira, a terceira… reserva do Confirmar (ia_uso, modelo "confirmacao"): é o clique duplo em que a
 * segunda confirmação passa na frente da gravação da primeira. Sem isto, a falha só aparece de vez em quando.
 */
export async function atrasarPrimeiraReserva(prisma: any, schema: string) {
  for (const sql of [
    `CREATE SEQUENCE IF NOT EXISTS "${schema}".reserva_lenta`,
    `ALTER SEQUENCE "${schema}".reserva_lenta RESTART`,
    `CREATE OR REPLACE FUNCTION "${schema}".reserva_lenta() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF nextval('"${schema}".reserva_lenta') % 2 = 1 THEN PERFORM pg_sleep(0.15); END IF; RETURN NEW; END $$`,
    `CREATE OR REPLACE TRIGGER reserva_lenta BEFORE INSERT ON "${schema}".ia_uso FOR EACH ROW WHEN (NEW.modelo = 'confirmacao') EXECUTE FUNCTION "${schema}".reserva_lenta()`,
  ]) await prisma.$executeRawUnsafe(sql);
}
