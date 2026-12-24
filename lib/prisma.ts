import { PrismaClient } from "@prisma/client";
import { comValoresExatos } from "@/lib/valores-exatos";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/** O cliente com os valores em reais exatos nas consultas (lib/valores-exatos). O tipo continua o do PrismaClient */
const criar = () => new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
}).$extends({
  name: "valores-exatos",
  query: { $allModels: { $allOperations: ({ model, args, query }) => query(comValoresExatos(model, args)) } },
}) as unknown as PrismaClient;

export const prisma = globalForPrisma.prisma ?? criar();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
