# AI Nyhedsoverblik – Cloudflare Worker + PWA

En mobiltilpasset og installérbar PWA, der automatisk henter og prioriterer aktuelle AI-nyheder. De fem vigtigste fra det seneste døgn hentes først. Hver gang brugeren trykker på knappen, hentes og AI-behandles højst fem yderligere relevante historier fra de seneste syv dage. Danske kilder prioriteres, og alle kort linker direkte til originalartiklen.

Cloudflare Workers AI skriver resuméerne på dansk ud fra overskrift og RSS-beskrivelse. Hvert kort markeres med `AI-resumé`. Hvis AI-tjenesten eller den daglige kvote ikke er tilgængelig, fortsætter siden automatisk med et regelbaseret `RSS-resumé`.

## Sådan virker den

- `worker/index.js` henter RSS-feeds på serveren, filtrerer AI-historier og prioriterer aktualitet og betydning.
- Resultatet caches i én time, så siden er hurtig og holder sig inden for Cloudflares gratis kvote.
- `public/` indeholder selve PWA'en: design, manifest, app-ikoner, installationsknap og offline-funktion.
- Når PWA'en åbnes igen efter at have været i baggrunden, henter den automatisk de fem øverste historier på ny.
- På mobil kan brugeren trække ned fra toppen og slippe for at opdatere manuelt.
- Der kræves ingen API-nøgle eller database.

## Udgiv fra GitHub via Cloudflare

1. Upload alle filer og mapper i denne pakke til roden af GitHub-repositoriet `casperaagaardwork/ai-nyhedsoverblik`.
2. Log ind på Cloudflare Dashboard.
3. Åbn **Workers & Pages** og vælg **Create application**.
4. Vælg **Import a repository** eller **Connect to Git**.
5. Forbind GitHub og vælg repositoriet `ai-nyhedsoverblik`.
6. Behold produktionsgrenen som `main`.
7. Brug build-kommandoen `npm run deploy` hvis Cloudflare spørger. Normalt finder Workers Builds selv `wrangler.jsonc` og bruger `npx wrangler deploy`.
8. Gem og start første deployment.

Når deployment er færdig, får du en adresse i stil med `ai-nyhedsoverblik.<dit-navn>.workers.dev`. Nye commits til `main` udgives automatisk.

## Lokal test (valgfrit)

```bash
npm install
npm run dev
```

Åbn den lokale adresse, som Wrangler viser.

## Kilder

Kildelisten ligger øverst i `worker/index.js`. Feeds, der midlertidigt ikke svarer, springes automatisk over. Du kan tilføje eller fjerne kilder ved at redigere `FEEDS`.
