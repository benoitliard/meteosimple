# Météo simple

La météo du Québec, sans détour : prévisions, avis officiels, radar, routes et cours d'eau pour plus de 1 100 municipalités.

Aucun compte, aucun témoin (*cookie*), aucune publicité, aucune commandite.

En ligne : **[meteosimple.org](https://meteosimple.org)**

## Ce que le site montre

- **Météo :** conditions actuelles, prochaines heures, prochains jours et avis d'Environnement Canada.
- **Tendance sur 14 jours :** maximum, minimum, probabilité et quantité de pluie ou de neige, en graphique. Le bulletin officiel d'abord, puis le modèle d'ensemble d'Environnement Canada, avec une fourchette juste 8 fois sur 10.
- **Accueil :** les mêmes sections que la page de la ville estimée.
- **Ciel ce soir :** planètes visibles à l'œil nu, nuages prévus, chances d'aurores boréales et noirceur du ciel, avec le coin sombre le plus proche.
- **Ski :** page `/ski` et section des lieux à moins de 120 km d'une montagne, de la mi-novembre à la fin d'avril. Neige à venir d'ici 3 et 7 jours, neige au sol mesurée à proximité, température et vent. Sur la carte, une boîte par montagne sépare la neige tombée en 24 h de la neige prévue. Pistes ouvertes de 26 des 66 montagnes, avec la neige tombée en 24 h et la couverture quand la station les donne, lues sur leur site une fois l'heure, de 5 h à 22 h. Ailleurs, le nom mène au site de la montagne.
- **Avalanches :** section des lieux à moins de 120 km des Chic-Chocs, de la mi-novembre à la fin de mai. Cotes de danger par altitude et type de danger, selon le bulletin d'Avalanche Québec. Un bulletin expiré ne montre plus de cote, et aucun danger n'est calculé ici.
- **Derniers jours :** ce qui est vraiment tombé depuis 24 et 48 heures (neige au sol, eau, rafale, température), puis le maximum, le minimum, l'eau tombée, la rafale et la neige au sol des sept derniers jours complets. Les mesures viennent des stations les plus proches, à moins de 40 km.
- **Pression :** flèche selon la tendance, et courbe des 48 dernières heures à la station la plus proche.
- **Pour les curieux :** records du jour, neige au sol et accord entre quatre modèles, pour la température et les précipitations.
- **Température ressentie :** celle d'Environnement Canada. Quand il ne la donne pas, le site la calcule avec le vent (jusqu'à 10 °C) ou l'humidité (à partir de 20 °C).
- **Carte à onglets :** radar avec la prochaine heure, satellite et foudre, neige à venir jusqu'à 10 jours, montagnes de ski en saison, température, nuages et vent prévus, chances d'aurores dans l'heure qui vient, ciel noir (pollution lumineuse), circulation (avec le prix de l'essence et les bornes de recharge, à cocher), pannes d'électricité, séismes, cours d'eau avec les courants du Saint-Laurent, feux et fumée, et oiseaux. Un bouton l'agrandit à toute la fenêtre. L'onglet « Feux et fumée » réunit la fumée prévue près du sol, les foyers vus par satellite et les interdictions du Québec.
- **Oiseaux :** où et quand dix-neuf espèces passent au Québec, par demi-mois. La liste suit la période et l'endroit choisis : elle retire les espèces presque jamais notées. C'est une moyenne de 2021 à 2025, pas un suivi en direct.
- **Langues autochtones, à l'essai :** `/atj` (atikamekw) et `/iu` (inuktitut) traduisent une trentaine de mots chacun, tirés de sources libres. Personne qui parle la langue ne les a encore relus : corrige-les dans `public/drafts.js` ou par une [issue](https://github.com/benoitliard/meteosimple/issues/new). Le cri et l'innu attendent des mots qu'on a le droit d'utiliser.
- **Motoneige :** du 1er décembre au 15 avril, un onglet de la carte montre les sentiers Trans-Québec, régionaux et locaux, avec leur numéro et leur club. Le site ne sait pas s'ils sont ouverts : un lien mène à la carte de la FCMQ.
- **Coulée des érables :** une section estime les jours de coulée d'ici 7 jours, selon le gel de la nuit et la chaleur du jour. C'est notre estimation, pas une mesure. Elle se cache si aucun jour du bulletin n'atteint 1 °C.
- **Patinoire :** de la mi-novembre à la fin de mars, une section donne les bons soirs pour arroser, les meilleures heures d'ici 24 heures et la tendance jusqu'à 14 jours. C'est notre estimation, pas une mesure.
- **Printemps :** du 15 mars au 30 juin, une section et un onglet de la carte disent quand treize fleurs et animaux paraissent près d'ici. C'est une moyenne de 2021 à 2026, par demi-mois et par case d'environ 55 km : aucun lieu précis.
- **Séismes :** onglet « Séismes » de la carte, 30 derniers jours au Québec et autour, selon Séismes Canada. Les dynamitages et les événements miniers y ont leur couleur. Le navigateur lit la liste directement à la source, seulement à l'ouverture de l'onglet.
- **Pannes d'électricité :** pannes en cours à moins de 15 km et onglet « Pannes » de la carte : clients touchés, début, retour prévu et cause, selon Hydro-Québec. Un avertissement paraît dans les villes qui ont leur propre réseau. Une liste de plus d'une heure n'est pas montrée.
- **Métro et REM :** autour de Montréal, état des quatre lignes de métro selon la STM, et interruptions du REM selon le REM. Sans lecture réussie depuis 15 minutes, la section dit qu'elle ne sait pas. Le métro demande une clé gratuite de la STM : `npx wrangler secret put STM_KEY`. Sans clé, un lien mène à la page de la STM.
- **Routes :** état des routes, fermetures, travaux et caméras de Québec 511.
- **Mesures :** humidité, pression, visibilité, plafond des nuages et extrêmes de la veille, si une station les mesure à moins de 25 km.
- **Eau :** niveau et débit des cours d'eau, météo maritime et marées estimées, là où elles ont du sens.
- **Fleuve :** page `/fleuve`. Carte des vagues, des courants, des glaces, de la température de l'eau, du vent et des profondeurs, bulletins maritimes d'amont en aval, marées par port et bouées de l'Observatoire global du Saint-Laurent. Le navigateur lit la liste des bouées directement à la source, car elle refuse notre serveur.
- **Lune :** phase, lever, coucher et prochaines nouvelle et pleine lunes.
- **Favoris :** la liste des lieux gardés passe en haut de l'accueil.
- **Quatre langues :** français, anglais (`/en`), espagnol (`/es`) et arabe (`/ar`, de droite à gauche).

## Brancher un assistant

Le site offre un serveur [MCP](https://modelcontextprotocol.io) à l'adresse `/mcp`, par exemple `http://localhost:8790/mcp` en local. Il est public, sans compte et en lecture seule. Il lit les mêmes copies que le site. Un visiteur a droit à environ 120 demandes par minute, un nombre réglé dans `wrangler.toml` ; au-delà, le serveur répond 429.

| Outil | Contenu |
| --- | --- |
| `meteo` | Mesures, 24 prochaines heures, prochains jours et qualité de l'air d'un lieu |
| `avis` | Avis officiels d'un lieu, interdictions liées aux feux de forêt et foyer le plus proche |
| `neige` | Centimètres de neige à venir, jusqu'à 10 jours |
| `essence` | Prix de l'essence du matin et bornes de recharge à moins de 30 km |
| `curiosites` | Records du jour, neige au sol, planètes visibles, aurores boréales et comparaison de quatre modèles |
| `historique` | Mesures passées de la station la plus proche : par jour jusqu'à un an, ou à l'heure jusqu'à 7 jours |
| `maree` | Prochaines pleines et basses mers estimées |
| `routes` | État, fermetures et travaux, près d'un lieu ou pour une route |
| `fleuve` | Bulletins maritimes, bouées et cours d'eau |

Pour l'essayer en local avec Claude Code : `claude mcp add --transport http meteosimple http://localhost:8790/mcp`.

## Principes

- **Dire ce qu'on ne sait pas.** Une source en panne ou un lieu hors de portée du radar s'affiche comme tel. Un état inconnu ne devient jamais « normal ».
- **Lisible tout de suite.** Le serveur envoie la météo dans la première réponse, même sans JavaScript. La carte se charge quand elle approche de l'écran.
- **Aucun avis traduit.** Les avis et bulletins officiels s'affichent en français ou en anglais, tels que publiés. En espagnol et en arabe, ils restent en anglais.
- **Vie privée.** La position exacte, la langue et les favoris restent sur l'appareil. Le serveur reçoit seulement le nom des lieux à lire. Au retour dans l'app, la page ouverte par « Ma position » passe au lieu où se trouve l'appareil, sans jamais redemander la permission. Cloudflare compte les pages vues, sans témoin et sans garder l'adresse IP.
- **Peu de dépendances.** Aucun cadriciel. La seule bibliothèque servie au navigateur est MapLibre GL JS. Le serveur calcule les planètes avec Astronomy Engine (MIT). Le serveur MCP utilise la trousse officielle et Zod.

## Démarrer

Il faut Node 22.19 ou plus récent. Le projet utilise la version 24.23.0, écrite dans `.nvmrc`.

```bash
npm ci
```

```bash
npm run dev
```

Le site répond sur <http://localhost:8790>. Aucune clé d'API n'est nécessaire.

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Lance le site en local |
| `npm run check` | Génère les types du Worker, puis vérifie TypeScript |
| `npm test` | Lance les tests, sans appel réseau |
| `npm run spring` | Refait la moyenne des signes du printemps, `public/printemps.json`, une fois par an |
| `python3 scripts/ciel.py lumieres.tif` | Refait la carte du ciel noir, `public/ciel.json` et `src/ciel-villes.json`, une fois par an |
| `node scripts/trails.js public/motoneige.json` | Refait les sentiers de motoneige, une fois par an, en novembre. Copier ensuite le fichier dans Météo BSP |
| `python3 scripts/depth.py` | Refait la carte des profondeurs du fleuve, `public/profondeur.json`, une fois par an |
| `npm run birds` | Refait la moyenne des oiseaux, `public/oiseaux.json`, une fois par an |
| `npm run places` | Refait la liste des lieux, `public/places.json` |
| `npm run deploy` | Publie sur Cloudflare |

## Architecture

Un Worker Cloudflare lit les sources, en garde une copie partagée et rend les pages en HTML.

| Endroit | Contenu |
| --- | --- |
| `src/index.ts` | Adresses du site et lecture des sources |
| `src/source.ts` | Copie partagée : une source est lue une fois, puis servie à tous |
| `src/pages.ts` | Pages HTML |
| `src/weather.ts`, `fortnight.ts`, `observed.ts`, `history.ts`, `curious.ts`, `radar.ts`, `wind.ts`, `sky.ts`, `snow.ts`, `roads.ts`, `energy.ts`, `outages.ts`, `water.ts`, `sea.ts`, `fire.ts`, `moon.ts`, `night.ts`, `ski.ts`, `runs.ts`, `avalanche.ts`, `rink.ts` | Un fichier par sujet |
| `src/chart.ts` | Graphiques en SVG |
| `src/mcp.ts` | Serveur MCP |
| `src/lang.ts`, `texts.ts`, `labels.ts` | Langues : heures et nombres, phrases, libellés du ciel et des routes |
| `public/app.js` | Recherche, position, favoris |
| `public/map.js`, `basemap.js` | Carte à onglets |
| `public/birds.js`, `quakes.js`, `buoys.js`, `trails.js` | Oiseaux, séismes, bouées et sentiers de motoneige, lus par le navigateur |
| `public/sap.js` | Seuils de la coulée des érables |
| `public/lang.js`, `texts.js`, `words.js` | Langues dans le navigateur |
| `test/` | Tests |

## Traduire

Le texte français sert de clé : `say('Vent')` côté serveur, `tr('Vent')` côté navigateur. Ajoute chaque nouveau texte à `src/texts.ts` ou à `public/texts.js`, avec ses trois traductions. Un test échoue s'il en manque une.

## Publier

Le site est à l'adresse [meteosimple.org](https://meteosimple.org). `npm run deploy` publie la version locale. Pour un autre domaine, change `routes` dans `wrangler.toml` et `HOME` dans `src/index.ts`. Le domaine doit être géré par Cloudflare : le cache des Workers ne garde rien sur `workers.dev`, et chaque visite relirait alors les sources.

L'historique, lu par le MCP et la section « Derniers jours », vit dans une base Cloudflare D1. Un relevé part chaque heure, à la minute 25, et reprend les heures manquées des 28 derniers jours. La première fois :

```bash
npx wrangler d1 create meteosimple
```

Copie le `database_id` rendu dans `wrangler.toml`, puis crée les tables :

```bash
npx wrangler d1 migrations apply meteosimple --remote
```

En local, remplace `--remote` par `--local`. Les mesures à l'heure restent un an ; les bilans par jour restent sans limite.

## Limites connues

- L'onde de tempête vient du modèle GDSPS d'Environnement Canada, toutes les 3 heures sur 3 jours. La page du fleuve et les lieux avec marée la montrent à partir de 40 cm. **Ce n'est pas un risque d'inondation.** L'indice officiel de submersion côtière n'est pas utilisé : du 28 novembre au 26 décembre 2026, aucun fichier n'y venait du bureau du Québec.
- L'espagnol et l'arabe attendent la relecture d'une personne qui parle la langue.
- Les heures de marée sont estimées à environ 30 minutes près, d'après un modèle d'Environnement Canada. **Elles ne servent pas à la navigation.**
- À Québec, à Neuville, à Portneuf et au Saguenay, le modèle s'arrête avant la ville. L'heure vient du point le plus proche, plus un retard mesuré sur 30 jours. En amont de Portneuf et au Nunavik, la marée n'est pas montrée. Aux Îles-de-la-Madeleine non plus : l'estimation se trompe jusqu'à une heure. La page y donne les vagues, l'eau, la glace et l'onde de tempête.
- Les profondeurs du fleuve sont approximatives : une case mesure environ 460 m sur 310 m. Elles commencent au port de Montréal, car la grille se trompe plus en amont. **Elles ne servent pas à la navigation.**
- La carte couvre le Nunavik, mais aucun radar ne voit au nord du 51e parallèle : elle s'ouvre là-bas sur le satellite. Aux Îles-de-la-Madeleine, le radar ne porte pas non plus : le site le dit.
- Les foyers viennent de satellites : les nuages en cachent, et un point chaud est parfois un brûlage agricole ou une usine. La liste officielle des feux est celle de la [SOPFEU](https://sopfeu.qc.ca/).
- Pour une décision de sécurité, consulte la source officielle : [meteo.gc.ca](https://meteo.gc.ca), [Québec 511](https://www.quebec511.info/fr/) ou les autorités locales.

## Sources et licences

| Données ou composant | Source | Licence |
| --- | --- | --- |
| Météo, avis, radar, vent, fumée, foyers, bulletins maritimes, modèles de mer | [Environnement et Changement climatique Canada](https://eccc-msc.github.io/open-data/fr/licence/) | Licence de la source |
| Bouées du Saint-Laurent, retirées l'hiver | [Pêches et Océans Canada](https://catalogue.ogsl.ca/fr/dataset/ca-cioos_06f7045a-51a5-474b-9c27-7670b737e4f1), par l'Observatoire global du Saint-Laurent | Licence du gouvernement ouvert – Canada |
| Noms de lieux | Ressources naturelles Canada | [Licence du gouvernement ouvert](https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada) |
| Routes, travaux, caméras | Ministère des Transports et de la Mobilité durable du Québec | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Cours d'eau | [Vigilance](https://www.donneesquebec.ca/recherche/dataset/station-et-bassin-debit-niveau-grand-public), ministère de la Sécurité publique du Québec | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Interdictions liées aux feux de forêt | [Mesures préventives](https://www.donneesquebec.ca/recherche/dataset/mesures_preventives_feux_foret), ministère de la Sécurité publique du Québec | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Pannes d'électricité | [Hydro-Québec](https://donnees.hydroquebec.com/explore/dataset/pannes-interruptions/) | CC BY-NC 4.0 : aucun usage commercial |
| État du métro | [STM](https://www.stm.info/a-propos/documents-donnees/donnees-ouvertes), API « État du service », données simplifiées | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| État du REM | [Réseau express métropolitain](https://rem.info), alertes GTFS-Realtime | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Séismes et dynamitages | [Séismes Canada](https://www.earthquakescanada.nrcan.gc.ca), Ressources naturelles Canada | [Licence du gouvernement ouvert](https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada) |
| Prix de l'essence | [Régie de l'énergie](https://www.donneesquebec.ca/recherche/dataset/reqc-prix) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Bornes de recharge | [Circuit électrique](https://www.donneesquebec.ca/recherche/dataset/liste-des-bornes-de-recharge) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Qualité de l'air, stations du Québec | [RSQAQ, indice horaire](https://www.donneesquebec.ca/recherche/dataset/rsqaq-indice-de-la-qualite-de-l-air), ministère de l'Environnement du Québec | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Position des montagnes de ski | [Wikidata](https://www.wikidata.org), Ressources naturelles Canada, © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright) | CC0, gouvernement ouvert, ODbL |
| Pistes ouvertes, neige en 24 h, couverture | Site de chaque station, liste dans `src/runs.ts`. Une station est retirée sur demande, ou si ses conditions réservent son contenu | Le compte, les centimètres et le mot de la couverture |
| Danger d'avalanche | [Avalanche Québec](https://avalanchequebec.ca), par l'API d'[Avalanche Canada](https://avalanche.ca) | [Usage de l'API](https://avalanche.ca/data-sharing-policy) avec mention des deux organismes ; les textes du bulletin ne sont pas repris |
| Indice Kp et carte des aurores | [NOAA](https://www.swpc.noaa.gov) | Domaine public |
| Ciel noir | Lumières : [Earth Observation Group](https://eogdata.mines.edu/products/vnl/), préparées par [T. Hengl](https://doi.org/10.5281/zenodo.17294744) ; modèle : [T. Hotham](https://doi.org/10.5281/zenodo.23757708) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr), code du modèle MIT |
| Profondeur du fleuve | [GEBCO Bathymetric Compilation Group 2026, grille GEBCO 2026](https://doi.org/10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa), données simplifiées | Domaine public |
| Signes du printemps | [iNaturalist Research-grade Observations](https://doi.org/10.15468/ab3s5x), par GBIF, données simplifiées | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.fr) |
| Observations d'oiseaux | [EOD – eBird Observation Dataset](https://doi.org/10.15468/aomfnb), Cornell Lab of Ornithology, par GBIF, données simplifiées | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Fond de carte | [Natural Earth](https://www.naturalearthdata.com) | Domaine public |
| Sentiers de motoneige | [AQréseau+](https://www.donneesquebec.ca/recherche/dataset/adresses-quebec), gouvernement du Québec, licence CC-BY 4.0, tracés simplifiés par `scripts/trails.js` |
| Patinoire | Seuils d'après [CAA-Québec](https://www.caaquebec.com/fr/a-la-maison/conseils/capsules-conseils/conseil/show/sujet/patinoire-residentielle-a-vous-de-jouer/) et la [Ville de Mirabel](https://mirabel.ca/uploads/3._Culture_loisirs/3.1_Sports_loisirs/3.1.4_Arenas_et_patinoires/2021/Savez-vous_que_patinoires_ext_Mirabel.pdf) |
| Coulée des érables | Seuils d'après Skinner, Chabot et DeGaetano, 2010 |
| Rivage du Québec | Adapté de Statistique Canada, [Limites des provinces, 2021](https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-fra.cfm?year=21), par `scripts/land.py`. Ce n'est pas une approbation de sa part | [Licence ouverte de Statistique Canada](https://www.statcan.gc.ca/fr/reference/licence) |
| Carte interactive | [MapLibre GL JS](https://maplibre.org) | [BSD-3-Clause](public/maplibre-LICENSE.txt) |
| Serveur MCP | [@modelcontextprotocol/server](https://github.com/modelcontextprotocol/typescript-sdk) et [Zod](https://zod.dev) | Apache-2.0 et MIT |
| Police Barlow | Barlow | [SIL OFL](public/barlow-OFL.txt) |
| Icônes | [Lucide](https://lucide.dev) | ISC |

Ce site n'est affilié à aucun de ces organismes.

Le code de ce dépôt est sous [licence MIT](LICENSE) : tu peux le reprendre et le modifier, même pour un usage commercial, si tu gardes l'avis de droit d'auteur. Les données, la police et la bibliothèque de carte gardent leurs propres licences, ci-dessus. Celles d'Hydro-Québec et d'iNaturalist interdisent l'usage commercial.
