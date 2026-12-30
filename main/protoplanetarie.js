'use strict';
/**
 * Nebulose protoplanetarie famose e voci del catalogo delle galassie che galassie non sono.
 *
 * PROTO: posizione J2000 (gradi), raggio apparente (secondi d'arco), testi per il report.
 *   distance: distanza con una misura; disputed: intervallo (parsec) quando gli studi non concordano.
 * NOT_GALAXIES: voci di PGC, UGC, MCG, ESO e Zwicky che coincidono con una nebulosa o un ammasso di stelle
 *   confermati (confronto di dicembre 2026 con i cataloghi inclusi). Restano tra le galassie i casi dubbi e
 *   PGC 187663, una galassia vera dietro la planetaria Abell 70.
 */

const PROTO = [
  {
    name: 'PK 80-6.1', commonName: 'Nebulosa Uovo', aliases: ['CRL 2688', 'V1610 Cyg'], raDeg: 315.5781, decDeg: 36.6938, radiusArcsec: 15,
    looks: 'Nelle foto può sembrare una coppia di oggetti: sono i due lobi, separati da una fascia di polvere densa che nasconde la stella. Fritz Zwicky la catalogò proprio come due galassie vicine.',
    star: 'La stella al centro è di tipo F5, circa 900 gradi più calda del Sole: non basta per ionizzare il gas. Non la vediamo direttamente, perché la polvere la nasconde. La sua luce esce dai due poli e illumina i lobi.',
    age: 'I lobi si espandono da circa 350 anni (Ueta et al. 2006).',
    disputed: { lo: 420, hi: 1000, how: 'lo spostamento dei lobi in cinque anni e mezzo dà la distanza minore; quella maggiore è la stima tradizionale' },
    sources: ['Ueta et al. 2006, ApJ 641, 1113 (distanza ed età)', 'Crampton et al. 1975, ApJ 198, L135 (tipo della stella)']
  },
  {
    name: 'ESO 172-7', commonName: 'Nebulosa Boomerang', aliases: ['PGC 3074547'], raDeg: 191.1894, decDeg: -54.5198, radiusArcsec: 43,
    looks: 'Ha la forma di una clessidra. È il luogo naturale più freddo che si conosca: circa 1 kelvin, meno dello spazio vuoto. Il gas si raffredda perché si espande molto in fretta, come quello che esce da una bomboletta.',
    star: 'La stella al centro ha circa 6.000 gradi, più o meno come il Sole: non basta per ionizzare il gas.',
    disputed: { lo: 370, hi: 1500, how: 'quasi tutti gli studi usano il valore maggiore; quello minore viene da Gaia, che però misura male una stella immersa nella polvere' },
    sources: ['Sahai e Nyman 1997, ApJ 487, L155 (temperatura)', 'Sahai et al. 2017, ApJ 841, 110', 'Wegner e Glass 1979, MNRAS 188, 327 (stella)']
  },
  {
    name: 'HD 44179', commonName: 'Rettangolo Rosso', aliases: ['V777 Mon'], raDeg: 94.9926, decDeg: -10.6374, radiusArcsec: 20,
    looks: 'Nelle immagini più nitide ha la forma di una X: è il bordo di due coni di gas e polvere visti di lato.',
    star: 'Al centro ci sono due stelle che si girano attorno in 318 giorni, circondate da un disco di polvere. La più luminosa ha circa 7.750 gradi: non basta per ionizzare il gas.',
    light: 'Il rosso non è quello dell\'idrogeno: è la polvere stessa, che assorbe la luce ultravioletta e la riemette in rosso.',
    distance: { pc: 710, lo: 640, hi: 780, source: 'confronto tra le osservazioni e un modello del disco di polvere (Men\'shchikov et al. 2002); prima si usava un valore di circa la metà' },
    sources: ['Men\'shchikov et al. 2002, A&A 393, 867 (distanza e stella)', 'Witt et al. 2009, ApJ 693, 1946 (stella doppia e luce rossa)']
  },
  {
    name: 'OH 231.8+4.2', commonName: 'Nebulosa Calabash', aliases: ['QX Pup'], raDeg: 115.57, decDeg: -14.7144, radiusArcsec: 28,
    looks: 'Si chiama anche Uovo Marcio, perché contiene molte molecole di zolfo. Ha due lobi di gas che corre a centinaia di chilometri al secondo.',
    star: 'Al centro c\'è una gigante rossa pulsante, di tipo M9, con una compagna di tipo A0. È un caso insolito: in questa fase la stella principale di solito è già più calda.',
    distance: { pc: 1540, lo: 1490, hi: 1590, source: 'parallasse radio (Brunthaler et al. 2025). È la stessa distanza dell\'ammasso M46, che le sta accanto in cielo' },
    sources: ['Brunthaler et al. 2025, A&A (distanza)', 'Sánchez Contreras et al. 2004, ApJ 616, 519 (stelle)']
  },
  {
    name: 'Minkowski 1-92', commonName: 'Impronta di Minkowski', aliases: ['M 1-92'], raDeg: 294.0787, decDeg: 29.5472, radiusArcsec: 8,
    looks: 'È molto piccola: due lobi vicini, che ricordano l\'impronta di una scarpa.',
    star: 'La stella al centro è già a circa 20.000 gradi: ha appena cominciato a ionizzare il gas più vicino.',
    distance: { pc: 2500, lo: null, hi: null, rough: true, source: 'luminosità che ci si aspetta da una stella in questa fase (Cohen e Kuhi 1977)' },
    sources: ['Alcolea et al. 2007, A&A 465, L41', 'Alcolea et al. 2022, Galaxies 10, 47 (stella e distanza)']
  }
];

const NOT_GALAXIES = new Set([
  // nebulose planetarie confermate da HASH
  'PGC 166072', 'PGC 2807121', 'MCG -03-21-004', 'MCG -07-18-002', 'ESO 165-006', 'ESO 092-010', 'PGC 2792455', 'PGC 2792457', 'PGC 2792916', 'PGC 49877',
  'ESO 224-001', 'PGC 3077497', 'ESO 184-018', 'PGC 3099097', 'MCG -04-46-001', 'PGC 2807151', 'PGC 2783080',
  // oggetti di Herbig-Haro e nebulose a riflessione
  'PGC 166087', 'PGC 1595946', 'PGC 1035508', 'MCG +11-04-002', 'MCG +01-14-037', 'UGC 3327', 'PGC 2801154', 'PGC 101327', 'ESO 494-001',
  // ammassi globulari lontani (AM 1, Eridanus, Palomar 15, 3 e 2) e ammassi delle Nubi di Magellano
  'ESO 201-010', 'PGC 15053', 'UGC 10642', 'Zwicky 100300+00190', 'MCG +05-12-001', 'PGC 270136', 'PGC 244560', 'PGC 243991', 'PGC 313021',
  // nebulose protoplanetarie: Boomerang e Uovo
  'ESO 172-007', 'Zwicky 210024+36300'
]);

const list = () => PROTO.map((p) => ({ ...p, proto: { looks: p.looks, star: p.star, light: p.light || '', age: p.age || '', sources: p.sources }, majorArcmin: p.radiusArcsec / 30, sizeArcmin: p.radiusArcsec / 30, catalog: 'protoplanetaria' }));

module.exports = { list, NOT_GALAXIES };
