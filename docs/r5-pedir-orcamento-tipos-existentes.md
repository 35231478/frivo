# R5: "Ao concluir, pedir orçamento" nos tipos de OS que já existem

O SQL do R5 (`prisma/sql/2027-04-17_orcamento_pendencia.sql`) só cria a coluna `tipos_os.pedir_orcamento`, vazia em
todos os tipos. **Vazio vale Não**: só o tipo marcado **Sim** pede orçamento ao concluir. Nenhum tipo existente é
alterado, e nenhuma OS concluída de uma empresa que já existe passa a gerar "Orçamento a fazer" sem alguém ligar.

O campo no cadastro do tipo é um Sim/Não simples (padrão Não). Não existe a terceira opção "Padrão": o "não exige
equipamento" como palpite faria a Instalação de Ar Condicionado (que não exige equipamento) gerar pendência, sino e
e-mail a cada conclusão.

Na empresa nova, os tipos do modelo inicial já nascem com a escolha: Visita Técnica e Orçamento/Vistoria em Sim; os
demais em Não (`lib/empresa/padroes.ts`).

O técnico continua podendo pedir orçamento em qualquer OS, pelo "Precisa de orçamento" no app, seja qual for o tipo.

## Como ligar numa empresa que já existe

Pela tela: Configurações › Tipos de OS › Editar o tipo (ex.: Vistoria) › marcar "Ao concluir, pedir orçamento" ›
Salvar. A coluna "Pede orçamento" da lista mostra Pede ou Não pede. Vale para as próximas conclusões; as OS já
concluídas não mudam.

## Prévia (só leitura, opcional)

Para conferir como ficou cada tipo, sem alterar nada:

```sql
SELECT e.nome AS empresa, t.id, t.nome AS tipo_os, t.exige_equipamento, t.pedir_orcamento,
       COALESCE(t.pedir_orcamento, false) AS pede_hoje
  FROM tipos_os t
  JOIN empresas e ON e.id = t.empresa_id
 WHERE t.ativo
 ORDER BY e.nome, t.nome;
```

Nenhuma alteração de dado acompanha este PR: a escolha é feita pela tela, por quem gerencia as configurações.
