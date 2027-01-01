# STODOLA

Koncept webu pop-rockové kapely STODOLA z Pardubic. Jedna stránka bez frameworku a bez buildu.

Živá ukázka: https://maksymsurkov.github.io/stodola/

Koncerty, vstupenky, merch a kontakty jsou ukázkový obsah, tlačítka pro nákup a odkazy na sítě nikam nevedou.

## Soubory

```
index.html      obsah, meta tagy, strukturovaná data
stodola.css     styly (BEM)
stodola.js      preloader, kurzor, parallax, marquee, přehrávače, menu
assets/fonts    Oswald a Roboto (variabilní woff2, latin + latin-ext)
assets/photos   fotografie ve WebP
```

## Spuštění

```bash
python3 -m http.server 8080
```

a otevřít http://localhost:8080.

## Poznámky

- Preloader ukazuje skutečný průběh načítání. Fotky níže na stránce se načítají až při scrollování.
- Při zapnutém omezení pohybu v systému (`prefers-reduced-motion`) se animace vypnou.
- Na dotykových zařízeních jsou fotky barevné rovnou, bez hover efektů.
