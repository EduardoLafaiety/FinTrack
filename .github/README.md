# FinTrack

**Seu dinheiro, sob controle.** O FinTrack reúne contas, movimentações e orçamentos em um painel de finanças pessoais. Você registra os valores em reais sem conectar sua conta bancária.

**[Explorar a demonstração 3D](https://eduardolafaiety.github.io/FinTrack/)** · [Ir direto ao painel](https://eduardolafaiety.github.io/FinTrack/#/app) · [Guia de instalação](../FinTrack/README.md) · [API REST](../FinTrack/docs/api.md) · [Diagrama do banco de dados](../FinTrack/docs/banco-de-dados.md)

**Frontend** · React 19, TypeScript, Vite e Three.js<br>
**Backend** · Python 3.12, FastAPI, Pydantic, SQLAlchemy e PostgreSQL<br>
**Entrega e testes** · Docker, GitHub Actions, Pytest e Playwright

![Painel do FinTrack com saldo, evolução e movimentações de exemplo](../FinTrack/docs/screenshots/desktop/painel.png)

## O que experimentar

- Selecione um ponto no gráfico de saldo para abrir o extrato daquele dia. Filtre as movimentações e exporte o resultado em CSV.
- Altere o valor de uma transferência entre contas próprias e veja como os saldos individuais mudam sem alterar o total.
- Defina um orçamento por categoria, acompanhe os alertas de gastos e confirme despesas recorrentes no vencimento.

## Arquitetura

A **demonstração estática** no GitHub Pages usa o perfil fictício de Ana Lima. As alterações ficam na sessão da aba. Use apenas dados fictícios.

A **aplicação completa** oferece cadastro, autenticação por sessão e persistência em PostgreSQL. A API valida os lançamentos e trabalha com valores inteiros em centavos.

```mermaid
flowchart TD
    UI["React + TypeScript"] -->|Aplicação completa| API["API REST em Python + FastAPI"]
    API -->|SQLAlchemy| DB[("PostgreSQL")]
    UI -->|GitHub Pages| DEMO["Simulação no navegador"]
    DEMO --> TAB["sessionStorage da aba"]
```

Para executar a aplicação completa, clone o repositório, entre na pasta com `cd FinTrack` e siga o [guia de instalação](../FinTrack/README.md#iniciar-a-demonstração). Para hospedar uma cópia, consulte o [guia de publicação com Docker, Render e Neon](../FinTrack/docs/publicacao.md).

## Testes e integração contínua

[![Integração contínua do FinTrack](https://github.com/EduardoLafaiety/FinTrack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EduardoLafaiety/FinTrack/actions/workflows/ci.yml)

A cada push e pull request, o [GitHub Actions](workflows/ci.yml) verifica a tipagem, executa os [testes](../FinTrack/tests/) e compila as duas versões. O Pytest cobre as regras financeiras e a integração com PostgreSQL. Os testes em TypeScript verificam os cálculos da demonstração, e o Playwright valida os fluxos no computador e no celular.
