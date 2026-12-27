// Bouées du Saint-Laurent : Pêches et Océans Canada, par l'Observatoire global du Saint-Laurent. Sans DOM.
// La source refuse notre serveur, mais permet la lecture par un navigateur. Le serveur met ensuite la liste en forme, sans la garder.
export const COLUMNS = ['station_id', 'time', 'longitude', 'latitude', 'WSPD_01', 'GSPD_01', 'WDIR_01', 'DRYT_01', 'TE90_01', 'VTDH_01', 'VMXL_01'];
/** Dernière mesure de chaque bouée depuis un an : elles sont retirées chaque hiver. */
export const buoysUrl = (now) => `https://erddap.ogsl.ca/erddap/tabledap/mpoPmzaVikingBuoysTimeseries.json?${COLUMNS.join()}&time%3E=${new Date(Math.floor(now / 86400 - 365) * 86400_000).toISOString().replace('.000', '')}&orderByMax(%22station_id,time%22)`;
