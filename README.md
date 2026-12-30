# a.l. arcana lucis

**Scopri cosa c'è davvero nelle tue foto del cielo.**

a.l. arcana lucis è un programma gratuito per Windows, dedicato a chi fotografa il cielo profondo, anche con uno smart telescope. Apri una tua foto: l'app capisce quale zona di cielo hai ripreso, riconosce nebulose, galassie, ammassi e stelle, e ti racconta che cosa sta succedendo lì dentro.

![Il report di M13: a sinistra la foto con i contorni, a destra il testo](docs/analisi.webp)

## Che cosa fa

- **Riconosce la foto da sola.** Un sistema proprio di *plate solving* confronta le stelle della foto con un catalogo incluso nell'app.
- **Spiega quello che si vede.** Nomi, distanze, struttura, stelle che accendono il gas, polvere: ogni fenomeno si accende sulla foto e si legge accanto.
- **Dice da dove vengono i dati.** Le distanze e le misure sono prese da studi pubblicati, citati nel report. Quando un dato manca o è incerto, c'è scritto.
- **Approfondisce.** Scala delle distanze, foto in 3D, tipi di stelle, spettroscopia e il Nerd Lab, dove le stelle della tua foto diventano un grafico da esplorare.
- **Si condivide.** Immagini per i social, PDF e pagine interattive che si aprono anche sul telefono.

**L'analisi non usa l'intelligenza artificiale:** si basa su calcoli e cataloghi astronomici. Le foto restano sul tuo computer e per analizzarle non serve internet.

| Nerd Lab | La foto in 3D |
| --- | --- |
| ![Nerd Lab con le stelle di M13](docs/nerd-lab.webp) | ![Le stelle di M13 disposte in profondità](docs/foto-3d.webp) |

## Installazione

Serve un computer con Windows 10 o 11 a 64 bit.

1. Apri la pagina dell'[ultima versione](../../releases/latest) e scarica il file `arcana-lucis-installa-….exe` (circa 240 MB).
2. Aprilo: l'installazione parte da sola e crea un'icona sul desktop.
3. Se compare **"PC protetto da Windows"**, premi **Ulteriori informazioni** e poi **Esegui comunque**. Windows mostra questo avviso con i programmi che non hanno una firma digitale a pagamento. Fallo solo se hai scaricato il file da questa pagina.

Quando esce una versione nuova l'app te lo dice all'avvio, e la installa solo se accetti.

Al primo avvio un breve tutorial ti accompagna nella prima analisi, con una foto di esempio.

ASTAP non è necessario: è un aiuto in più per le foto difficili, e il manuale spiega come aggiungerlo.

## Manuale

È dentro l'app, in **Menu › Manuale**, e in [PDF](docs/manuale-arcana-lucis.pdf).

## È ancora in sviluppo

Può contenere errori, e il tuo aiuto è fondamentale per migliorarla. Se qualcosa non torna, scrivi a [astrodashboardpro@gmail.com](mailto:astrodashboardpro@gmail.com?subject=a.l.%20arcana%20lucis) oppure apri una segnalazione in [Issues](../../issues). Il manuale, al capitolo 12, spiega che cosa allegare.

## Per chi programma

L'app è scritta in JavaScript con [Electron](https://www.electronjs.org), senza altri framework. Con [Node.js](https://nodejs.org) 22 o successivo:

```
npm install
npm start
```

| Cartella | Contenuto |
| --- | --- |
| `main/` | Processo principale: file, cataloghi, album, riserve per il plate solving |
| `src/` | Interfaccia, riconoscimento della foto, modelli degli oggetti, report |
| `data/` | Cataloghi inclusi |
| `strumenti/` | Script che preparano alcuni dei cataloghi |

Il catalogo delle stelle più deboli (`stelle-14.pack`) è troppo grande per stare qui: è già nell'installatore, e si trova tra i file dell'[ultima versione](../../releases/latest). Va copiato in `data/`. Senza, l'app funziona lo stesso, ma riconosce meno bene i campi stretti.

## Licenza

© 2026 Enrico Salis. Il codice è software libero, con licenza [GPL 3 o successiva](LICENSE). I dati astronomici mantengono le condizioni delle loro fonti: quelli dell'ESA (Gaia e Hipparcos) sono solo per uso non commerciale. Nome, logo, foto di M13 e la mascotte Lucia non sono coperti dalla GPL. L'elenco completo è in [LICENZE.md](LICENZE.md).

Il programma è stato scritto con l'aiuto dell'intelligenza artificiale.

---

**In English.** a.l. arcana lucis is a free Windows app that recognises the field of your deep-sky photos, identifies the objects using built-in catalogues and explains what is going on in them, with cited sources. The interface is in Italian for now; an English version is planned.
