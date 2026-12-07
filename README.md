# Meu Treino

App de academia simples e focado (PWA para Android):

- **Treinos prontos**: Objetivo (adaptação, hipertrofia, força, emagrecimento, resistência) → Divisão
  (A, AB, ABC, ABCD, ABCDE) → Nível (iniciante, intermediário, avançado, avançado 2), com tempo de
  academia recomendado por nível. Regras em `src/programs.ts`, baseadas nas diretrizes do ACSM (2009 e 2026).
- **Dias de treino**: iniciar um treino marca o dia; calendário mensal e semanas seguidas no Histórico.
- **Montar treinos**: exercícios com séries, repetições, descanso e observações.
- **Registrar cargas** durante o treino, com sugestão baseada no último treino e timer de descanso (vibra e apita).
- **Histórico de carga** por exercício: recorde, 1RM estimado e gráfico de evolução.
- **Execução do exercício**: fotos de início e fim do movimento, link do YouTube ou foto/vídeo próprio.

Os dados ficam só no celular (IndexedDB). Há exportação/importação de backup em **Mais**.

## Stack

React 19 + TypeScript + Vite · Dexie (IndexedDB) · React Router (HashRouter) · vite-plugin-pwa (offline e instalação).

## Rodando

```bash
npm install
npm run dev        # http://localhost:5173 (também exposto na rede local)
npm run build      # gera dist/
npm run preview    # serve o build com o service worker
```

> Para **instalar** no Android, o app precisa estar em HTTPS. Pela rede local (http://IP:5173) ele abre,
> mas não instala nem funciona offline. Use o GitHub Pages (abaixo).

## Publicando no GitHub Pages

1. Crie o repositório no GitHub e faça push para a branch `main`.
2. Em **Settings → Pages → Build and deployment**, escolha **Source: GitHub Actions**.
3. O workflow `.github/workflows/deploy.yml` publica a cada push.
4. No Android, abra o link no Chrome → menu ⋮ → **Instalar app**.

## Estrutura

```
src/
  db.ts            modelo de dados e banco (Dexie)
  seed.ts          56 exercícios iniciais em português
  muscles.ts       grupos musculares
  pages/           telas (Treinos, Sessão, Exercícios, Histórico, Mais…)
  components/      mídia do exercício, seletor, gráfico…
```

## Créditos

Fotos e base de exercícios: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense / domínio público).
