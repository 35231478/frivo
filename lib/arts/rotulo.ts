/** O número da ART sem o "ART" que muita gente digita junto: "ART-1020039" → "1020039" (senão sai "ART ART-1020039") */
export const numeroArt = (numero: string) => numero.trim().replace(/^art\b[\s\-–:.]*(?:n[º°o.]*\s*)?/i, "") || numero.trim();
