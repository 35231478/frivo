-- Menos toques (decisão do Edione, 22/12): "Avisar equipamentos não atendidos" no Tipo de OS.
-- Vazio = o padrão (avisa quando o tipo exige equipamento): nenhum dado existente muda.
-- Só aditivo e idempotente.
ALTER TABLE tipos_os ADD COLUMN IF NOT EXISTS avisar_nao_atendidos BOOLEAN;
