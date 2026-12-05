# R5: "Ao concluir, pedir orçamento" nos tipos de OS que já existem

O SQL do R5 (`prisma/sql/2027-04-17_orcamento_pendencia.sql`) só cria a coluna `tipos_os.pedir_orcamento`, vazia em
todos os tipos. Vazio vale o padrão: pede orçamento o tipo que **não exige equipamento**. Nenhum tipo existente é
alterado.

Na empresa nova, os tipos do modelo inicial já nascem com a escolha (Visita Técnica e Orçamento/Vistoria pedem; os
demais não).

Nas empresas que já existem, o padrão pode não bater com o pedido (Vistoria e Visita técnica ligadas): uma Vistoria
que exige equipamento fica sem pedir, e uma Corretiva ou Instalação sem equipamento passa a pedir. A escolha se faz
na tela, em Configurações › Tipos de OS, campo "Ao concluir, pedir orçamento". Para fazer direto no banco, abaixo a
prévia e a alteração. **Nada disto roda sozinho**: rodar só depois de conferir a prévia.

## 1. Prévia (só leitura)

```sql
SELECT e.nome AS empresa, t.id, t.nome AS tipo_os, t.exige_equipamento, t.pedir_orcamento,
       CASE WHEN t.pedir_orcamento IS NOT NULL THEN t.pedir_orcamento ELSE NOT t.exige_equipamento END AS pede_hoje
  FROM tipos_os t
  JOIN empresas e ON e.id = t.empresa_id
 WHERE t.ativo
 ORDER BY e.nome, t.nome;
```

## 2. Alteração (opcional, depois da prévia)

Trocar os ids pelos escolhidos na prévia. Só toca a coluna nova e só onde ela ainda está vazia.

```sql
BEGIN;
-- Tipos que pedem orçamento ao concluir (ex.: Vistoria, Visita técnica)
UPDATE tipos_os SET pedir_orcamento = true  WHERE id IN ('<id>', '<id>') AND pedir_orcamento IS NULL;
-- Tipos que não pedem, mesmo sem exigir equipamento (ex.: Corretiva, Instalação)
UPDATE tipos_os SET pedir_orcamento = false WHERE id IN ('<id>', '<id>') AND pedir_orcamento IS NULL;
COMMIT;
```
